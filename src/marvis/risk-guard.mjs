// 按账号持久化的 4100404 风控冷却。
//
// 上游风控不是账号登录失效：把它映射成可重试状态会让宿主在多个账号间放大请求。
// 每个账号按 openid 的 SHA-256 摘要写独立文件，账号之间互不覆盖、互不连坐；
// 成功后清除该账号状态。文件名含账号摘要，不保存明文 openid。

import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

export const RISK_COOLDOWN_INITIAL_MS = 5 * 60 * 1000
export const RISK_COOLDOWN_MAX_MS = 60 * 60 * 1000

function magpieConfigDir() {
  return process.env.MAGPIE_CONFIG
    || (process.env.XDG_CONFIG_HOME ? join(process.env.XDG_CONFIG_HOME, "magpie") : "")
    || join(process.env.HOME || "/root", ".config", "magpie")
}

export function riskStateDir() {
  return process.env.MARVIS_RISK_STATE_DIR || join(magpieConfigDir(), "marvis-risk")
}

function positiveMs(value, fallback, max) {
  const numberValue = Number(value)
  if (!Number.isFinite(numberValue) || numberValue <= 0) return fallback
  return Math.min(numberValue, max)
}

function accountKey(accountId) {
  const id = String(accountId ?? "").trim()
  if (!id) return ""
  return createHash("sha256").update(`marvis-risk:${id}`).digest("hex").slice(0, 24)
}

function normalizeRecord(raw, initialMs, maxMs) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null
  const blockedUntil = Number(raw.blockedUntil)
  const nextCooldownMs = positiveMs(raw.nextCooldownMs, initialMs, maxMs)
  const strikes = Number.isFinite(Number(raw.strikes)) ? Math.max(0, Number(raw.strikes)) : 0
  return {
    blockedUntil: Number.isFinite(blockedUntil) && blockedUntil > 0 ? blockedUntil : 0,
    nextCooldownMs,
    strikes,
    lastBlockedAt: typeof raw.lastBlockedAt === "string" ? raw.lastBlockedAt : "",
    lastReason: typeof raw.lastReason === "string" ? raw.lastReason.slice(0, 120) : "",
  }
}

function loadRecord(file, initialMs, maxMs) {
  if (!existsSync(file)) return null
  try {
    const data = JSON.parse(readFileSync(file, "utf8"))
    const raw = data && typeof data === "object" && !Array.isArray(data) && data.account
      ? data.account
      : data
    return normalizeRecord(raw, initialMs, maxMs)
  } catch {
    return null
  }
}

function saveRecord(file, record) {
  try {
    mkdirSync(dirname(file), { recursive: true })
    const tmp = `${file}.tmp`
    writeFileSync(tmp, JSON.stringify({ version: 1, account: record }, null, 2), { mode: 0o600 })
    renameSync(tmp, file)
    return true
  } catch {
    return false
  }
}

function removeRecord(file) {
  if (!existsSync(file)) return false
  try {
    unlinkSync(file)
    return true
  } catch {
    return false
  }
}

function safeReason(reason) {
  return String(reason ?? "").replace(/\s+/g, " ").trim().slice(0, 120)
}

export function createRiskGuard({
  stateDir,
  now = () => Date.now(),
  initialCooldownMs = RISK_COOLDOWN_INITIAL_MS,
  maxCooldownMs = RISK_COOLDOWN_MAX_MS,
} = {}) {
  const initialMs = positiveMs(initialCooldownMs, RISK_COOLDOWN_INITIAL_MS, 24 * 60 * 60 * 1000)
  const maxMs = Math.max(initialMs, positiveMs(maxCooldownMs, RISK_COOLDOWN_MAX_MS, 30 * 24 * 60 * 60 * 1000))
  const dirOf = () => (typeof stateDir === "function" ? stateDir() : (stateDir || riskStateDir()))
  const fileOf = (key) => join(dirOf(), `${key}.json`)

  return {
    check(accountId) {
      const key = accountKey(accountId)
      const current = Number(now())
      if (!key) {
        return { blocked: false, remainingMs: 0, cooldownMs: initialMs, strikes: 0, blockedUntil: 0 }
      }
      const record = loadRecord(fileOf(key), initialMs, maxMs)
      if (!record || !(record.blockedUntil > current)) {
        return {
          blocked: false,
          remainingMs: 0,
          cooldownMs: record?.nextCooldownMs ?? initialMs,
          strikes: record?.strikes ?? 0,
          blockedUntil: record?.blockedUntil ?? 0,
        }
      }
      return {
        blocked: true,
        remainingMs: record.blockedUntil - current,
        cooldownMs: record.blockedUntil - current,
        nextCooldownMs: record.nextCooldownMs,
        strikes: record.strikes,
        blockedUntil: record.blockedUntil,
      }
    },

    recordBlock(accountId, reason = "") {
      const key = accountKey(accountId)
      const current = Number(now())
      if (!key) {
        return { blocked: false, remainingMs: 0, cooldownMs: initialMs, strikes: 0, blockedUntil: 0 }
      }
      const file = fileOf(key)
      const previous = loadRecord(file, initialMs, maxMs)
      if (previous && previous.blockedUntil > current) {
        const record = {
          ...previous,
          lastBlockedAt: new Date(current).toISOString(),
          lastReason: safeReason(reason),
        }
        saveRecord(file, record)
        return {
          blocked: true,
          remainingMs: record.blockedUntil - current,
          cooldownMs: record.blockedUntil - current,
          nextCooldownMs: record.nextCooldownMs,
          strikes: record.strikes,
          blockedUntil: record.blockedUntil,
        }
      }
      const cooldownMs = previous ? Math.min(Math.max(previous.nextCooldownMs, initialMs), maxMs) : initialMs
      const record = {
        blockedUntil: current + cooldownMs,
        nextCooldownMs: Math.min(cooldownMs * 2, maxMs),
        strikes: (previous?.strikes ?? 0) + 1,
        lastBlockedAt: new Date(current).toISOString(),
        lastReason: safeReason(reason),
      }
      saveRecord(file, record)
      return {
        blocked: true,
        remainingMs: cooldownMs,
        cooldownMs,
        nextCooldownMs: record.nextCooldownMs,
        strikes: record.strikes,
        blockedUntil: record.blockedUntil,
      }
    },

    recordSuccess(accountId) {
      const key = accountKey(accountId)
      if (!key) return false
      return removeRecord(fileOf(key))
    },

    snapshot() {
      const current = Number(now())
      const dir = dirOf()
      let total = 0
      let blocked = 0
      let remainingMs = 0
      try {
        for (const name of readdirSync(dir)) {
          if (!/^[0-9a-f]{24}\.json$/.test(name)) continue
          const record = loadRecord(join(dir, name), initialMs, maxMs)
          if (!record) continue
          total += 1
          if (record.blockedUntil > current) {
            blocked += 1
            remainingMs = Math.max(remainingMs, record.blockedUntil - current)
          }
        }
      } catch {
        /* 目录还没创建 = 没有冷却记录 */
      }
      return { total, blocked, remainingMs }
    },
  }
}

export const riskGuard = createRiskGuard()

export function riskSnapshot(options = {}) {
  return createRiskGuard(options).snapshot()
}
