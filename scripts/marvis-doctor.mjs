#!/usr/bin/env node
// 只读诊断，以及显式 --smoke 时才发起的逐账号单次验证。
//
// 默认不访问上游、不改配置；--smoke 每个启用账号最多发一次请求，
// 遇到 risk_blocked / risk_cooling 立即停止，避免继续消耗其它账号。

import { existsSync, readFileSync } from "node:fs"
import { lookup } from "node:dns/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { riskStateDir, riskSnapshot } from "../src/marvis/risk-guard.mjs"

const DEFAULT_GATEWAY = "http://127.0.0.1:3425"
const DEFAULT_MODEL = "marvis/deepseek-v4.1-flash-1017"
const MARVIS_HOST = "yybadaccess.3g.qq.com"

function configDir() {
  return process.env.MAGPIE_CONFIG
    || (process.env.XDG_CONFIG_HOME ? join(process.env.XDG_CONFIG_HOME, "magpie") : "")
    || join(process.env.HOME || "/root", ".config", "magpie")
}

function qimeiCacheFile() {
  return process.env.MARVIS_QIMEI_CACHE_FILE || join(configDir(), "marvis-qimei-cache.json")
}

function qimeiConfigFile() {
  return join(configDir(), "marvis-qimei36.json")
}

function normalizeGateway(value) {
  let text = String(value || "").trim().replace(/\/+$/, "")
  if (!/^https?:\/\//i.test(text)) text = `http://${text}`
  return text
}

export function isFakeIp(address) {
  const octets = String(address || "").split(".").map(Number)
  return octets.length === 4 && octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)
    && octets[0] === 198
    && (octets[1] === 18 || octets[1] === 19)
}

export function extractMarvisAccounts(body) {
  const found = []
  const seen = new Set()
  const visit = (node) => {
    if (!node || typeof node !== "object") return
    if (Array.isArray(node)) {
      for (const item of node) visit(item)
      return
    }
    if (node.provider === "marvis" && typeof node.pin === "string" && node.pin) {
      const key = `${node.pin}|${node.kind || ""}|${node.label || ""}`
      if (!seen.has(key)) {
        seen.add(key)
        found.push({
          id: String(node.id || ""),
          kind: String(node.kind || "account"),
          label: String(node.label || node.user || node.id || ""),
          pin: node.pin,
          on: node.on !== false,
        })
      }
    }
    for (const value of Object.values(node)) {
      if (value && typeof value === "object") visit(value)
    }
  }
  visit(body)
  return found
}

export function summarizeFingerprintCache(file = qimeiCacheFile()) {
  if (!existsSync(file)) {
    return { exists: false, total: 0, valid: 0, unique: 0, invalid: 0, parseError: "" }
  }
  try {
    const raw = JSON.parse(readFileSync(file, "utf8"))
    const entries = Array.isArray(raw)
      ? raw
      : raw && typeof raw === "object"
        ? Object.values(raw)
        : []
    const values = entries
      .map((entry) => {
        if (typeof entry === "string") return entry
        if (entry && typeof entry === "object") return entry.qimei36
        return undefined
      })
      .filter((value) => typeof value === "string")
    const valid = values.filter((value) => /^[0-9a-f]{36}$/i.test(value))
    return {
      exists: true,
      total: values.length,
      valid: valid.length,
      unique: new Set(valid.map((value) => value.toLowerCase())).size,
      invalid: values.length - valid.length,
      parseError: "",
    }
  } catch (err) {
    return {
      exists: true,
      total: 0,
      valid: 0,
      unique: 0,
      invalid: 0,
      parseError: String(err?.message ?? err),
    }
  }
}

export function summarizeQimeiConfig(file = qimeiConfigFile()) {
  if (!existsSync(file)) {
    return { exists: false, global: false, accounts: 0, invalid: 0, parseError: "" }
  }
  try {
    const raw = JSON.parse(readFileSync(file, "utf8"))
    const qimeiOk = (value) => typeof value === "string" && /^[0-9a-f]{36}$/i.test(value)
    const global = qimeiOk(raw?.qimei36)
    let accounts = 0
    let invalid = 0
    if (raw?.qimei36 !== undefined && raw?.qimei36 !== "" && !global) invalid += 1
    if (raw?.byOpenid && typeof raw.byOpenid === "object" && !Array.isArray(raw.byOpenid)) {
      for (const value of Object.values(raw.byOpenid)) {
        if (qimeiOk(value)) accounts += 1
        else if (value !== undefined && value !== "") invalid += 1
      }
    }
    return { exists: true, global, accounts, invalid, parseError: "" }
  } catch (err) {
    return { exists: true, global: false, accounts: 0, invalid: 0, parseError: String(err?.message ?? err) }
  }
}

function gatewayHeaders() {
  const headers = { accept: "application/json" }
  if (process.env.MAGPIE_API_KEY) headers.authorization = `Bearer ${process.env.MAGPIE_API_KEY}`
  return headers
}

async function getJson(url) {
  const response = await fetch(url, {
    headers: gatewayHeaders(),
    signal: AbortSignal.timeout(10000),
  })
  const text = await response.text()
  let body
  try {
    body = JSON.parse(text)
  } catch {
    throw new Error(`${url} 返回非 JSON（HTTP ${response.status}）`)
  }
  if (!response.ok) {
    throw new Error(`${url} HTTP ${response.status}: ${String(body?.error?.message ?? text).slice(0, 200)}`)
  }
  return body
}

function marvisModelsOf(body) {
  const rows = Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : []
  return rows
    .filter((row) => row && typeof row.id === "string" && (row.id.startsWith("marvis/") || row.owned_by === "marvis"))
    .map((row) => row.id)
}

async function checkNetwork() {
  try {
    const rows = await lookup(MARVIS_HOST, { all: true })
    const addresses = [...new Set(rows.map((row) => row.address))]
    return {
      host: MARVIS_HOST,
      addresses,
      fakeIp: addresses.some(isFakeIp),
      error: "",
    }
  } catch (err) {
    return { host: MARVIS_HOST, addresses: [], fakeIp: false, error: String(err?.message ?? err) }
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function smokeAccounts(gateway, accounts, model) {
  const active = accounts.filter((account) => account.on)
  const results = []
  for (let index = 0; index < active.length; index += 1) {
    const account = active[index]
    const started = Date.now()
    let status = 0
    let content = null
    let errorCode = ""
    let detail = ""
    try {
      const response = await fetch(`${gateway}/v1/chat/completions`, {
        method: "POST",
        headers: {
          ...gatewayHeaders(),
          "content-type": "application/json",
          "x-magpie-account": account.pin,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: "只回复 OK" }],
          max_tokens: 128,
          temperature: 0,
          stream: false,
        }),
        signal: AbortSignal.timeout(90000),
      })
      status = response.status
      const text = await response.text()
      let body = null
      try {
        body = JSON.parse(text)
      } catch {
        /* 非 JSON 错误只展示截断后的原文 */
      }
      if (response.ok && body) {
        content = body?.choices?.[0]?.message?.content ?? null
      } else {
        errorCode = String(body?.error?.code || body?.error?.type || "")
        detail = String(body?.error?.message || text).slice(0, 240)
      }
    } catch (err) {
      detail = String(err?.message ?? err).slice(0, 240)
    }
    const row = {
      label: account.label,
      status,
      ok: status >= 200 && status < 300,
      durationMs: Date.now() - started,
      content,
      errorCode,
      detail,
    }
    results.push(row)
    if (!row.ok && /^(risk_blocked|risk_cooling)$/.test(errorCode)) break
    if (index < active.length - 1) await sleep(2000)
  }
  return {
    ok: active.length > 0 && results.length === active.length && results.every((row) => row.ok),
    results,
    aborted: results.length < active.length,
  }
}

function parseArgs(argv) {
  const argValue = (flag, fallback = "") => {
    const index = argv.indexOf(flag)
    return index >= 0 && argv[index + 1] && !argv[index + 1].startsWith("--") ? argv[index + 1] : fallback
  }
  return {
    gateway: normalizeGateway(argValue("--gateway", process.env.MAGPIE_GATEWAY_URL || process.env.MAGPIE_URL || DEFAULT_GATEWAY)),
    model: argValue("--model", DEFAULT_MODEL),
    smoke: argv.includes("--smoke"),
    network: argv.includes("--network"),
    json: argv.includes("--json"),
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const report = {
    gateway: args.gateway,
    accounts: [],
    models: [],
    qimei: summarizeQimeiConfig(),
    fingerprints: summarizeFingerprintCache(),
    risk: {
      dir: riskStateDir(),
      ...riskSnapshot(),
    },
    network: null,
    smoke: null,
  }
  let exitCode = 0

  try {
    const accountsBody = await getJson(`${args.gateway}/v1/magpie/accounts?provider=marvis`)
    report.accounts = extractMarvisAccounts(accountsBody)
  } catch (err) {
    report.error = `读取 Magpie 账号失败：${err?.message ?? err}`
    exitCode = 2
  }

  if (!exitCode) {
    try {
      report.models = marvisModelsOf(await getJson(`${args.gateway}/v1/models`))
    } catch (err) {
      report.error = `读取 Magpie 模型失败：${err?.message ?? err}`
      exitCode = 2
    }
  }

  if (args.network) report.network = await checkNetwork()

  if (!exitCode) {
    const activeAccounts = report.accounts.filter((account) => account.on && account.kind === "account")
    if (!activeAccounts.length) {
      report.error = "没有启用的 Marvis 账号，请先执行 magpie plugin login marvis"
      exitCode = 1
    } else if (!report.models.length) {
      report.error = "Marvis 没有暴露模型，请执行 magpie provider models marvis +deepseek-v4.1-flash-1017 +deepseek-v4.1-flash-1017-antidowngrade"
      exitCode = 1
    } else if (report.qimei.parseError) {
      report.error = `固定 qimei 配置无法解析：${report.qimei.parseError}`
      exitCode = 1
    } else if (report.qimei.invalid) {
      report.error = "固定 qimei 配置存在非法值，请检查 marvis-qimei36.json"
      exitCode = 1
    }
  }

  if (!exitCode && args.smoke) {
    report.smoke = await smokeAccounts(args.gateway, report.accounts, args.model)
    if (!report.smoke.ok) exitCode = 1
  }

  if (args.json) {
    console.log(JSON.stringify({ ok: exitCode === 0, ...report }, null, 2))
  } else {
    console.log(`Marvis 完整方案 · 环境检查（${args.gateway}）`)
    if (report.error) console.log(`✗ ${report.error}`)
    const active = report.accounts.filter((account) => account.on)
    console.log(`${active.length}/${report.accounts.length} 个账号启用${active.length ? `：${active.map((a) => a.label).join("、")}` : ""}`)
    console.log(`模型 ${report.models.length} 个：${report.models.join(", ") || "无"}`)
    const q = report.qimei
    if (!q.exists || (!q.global && !q.accounts)) {
      console.log("固定 qimei36：未配置（当前每请求新申请）")
    } else {
      console.log(
        `固定 qimei36：全局${q.global ? "已配置" : "未配置"}，账号级 ${q.accounts} 个`
          + (q.invalid ? `，非法 ${q.invalid}` : ""),
      )
    }
    const fp = report.fingerprints
    if (fp.exists) {
      console.log(`旧 qimei 缓存（仅迁移兼容）：${fp.unique} 个不同值，合法 ${fp.valid}/${fp.total}`)
    }
    console.log(`风控冷却：${report.risk.blocked}/${report.risk.total} 个账号处于冷却${report.risk.blocked ? `，最长剩余约 ${Math.ceil(report.risk.remainingMs / 60000)} 分钟` : ""}`)
    if (report.network) {
      console.log(
        `网络解析：${report.network.host} → ${report.network.addresses.join(", ") || report.network.error}`
          + (report.network.fakeIp ? "（fake-IP；这是 Clash/TUN 拦截结果，不是实际出口 IP）" : ""),
      )
    }
    if (report.smoke) {
      console.log("逐账号单次验证：")
      for (const row of report.smoke.results) {
        console.log(
          `  ${row.ok ? "✓" : "✗"} ${row.label}: HTTP ${row.status || "ERR"}`
            + (row.content ? ` · ${JSON.stringify(row.content)}` : "")
            + (!row.ok && row.errorCode ? ` · ${row.errorCode}` : "")
            + ` · ${row.durationMs}ms`,
        )
      }
      if (report.smoke.aborted) console.log("  已因风控错误停止，未继续测试后续账号。")
    }
  }
  process.exitCode = exitCode
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch((err) => {
    console.error(err?.stack || String(err))
    process.exitCode = 1
  })
}
