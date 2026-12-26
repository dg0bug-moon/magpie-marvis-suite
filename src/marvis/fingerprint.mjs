// 设备指纹 —— uskey / qimei36 的来源
//
// 这两个值都是 Marvis 客户端在本地生成的设备标识，随每个请求放进
// `Ual-Access-MarvisExt` 头里。本模块负责给出符合上游格式的值。
//
// 实现分两条路：
//   1. 装了 Marvis 客户端并保留 `native/` 目录时 —— 用客户端自带的 Beacon SDK 现签；
//   2. 否则 —— 按上游要求的格式本地生成。
//
// `native/` 目录是可选的：存在且能加载时优先使用，否则按同样的格式在本地生成。
// 那 4 个文件是与平台相关的二进制，不随本仓库分发。
//
// ⚠ `qimei36` 取不到真值时返回空串，由调用方整个不发该字段 ——
//   这个字段上游要求与设备一致，不适合用占位值冒充。

import { createHash, randomBytes } from "node:crypto"
import { fetchPair } from "./uskey-service.mjs"
import { mintUskey } from "./local-uskey.mjs"
import { generateQimei } from "./qimei-client.mjs"
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { existsSync } from "node:fs"
import { dirname, join } from "node:path"
import { homedir } from "node:os"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)

const HERE = dirname(fileURLToPath(import.meta.url))
/** 插件根目录下的 native/ —— 可选 */
export const NATIVE_DIR = join(HERE, "..", "..", "native")

/** 四个文件一起才工作（beacon_napi.node 靠同目录兄弟 DLL 动态加载） */
const REQUIRED = ["beacon_napi.node", "qimei.dll", "beacon_sdk.dll", "beacon_wrapper.dll"]

/** 上游 appKey —— 来自 Marvis 的 resources/.env 的 MARVIS_QIMEI_APPKEY */
const APP_KEY = "0WIN06Y06DKV1IUQ"
const APP_VERSION = "1.60.3300.408"

/** uskey 的字节长度 */
export const USKEY_BYTES = 376

/** 缓存键只保存 openid 的加盐 SHA-256，不把账号标识明文落盘 */
export function qimeiCacheKey(openid) {
  return "sha256:" + createHash("sha256").update("marvis-qimei-cache:" + String(openid)).digest("hex")
}

/** @type {{ getUskey: Function, getQimei: Function } | null} */
let beacon = null
let beaconTried = false

/**
 * 尝试加载**可选**的 Beacon SDK。失败不抛、不阻塞 —— 返回 null 即走本地生成。
 * @returns {{ getUskey: Function, getQimei: Function } | null}
 */
function tryBeacon() {
  if (beaconTried) return beacon
  beaconTried = true
  try {
    if (!REQUIRED.every((f) => existsSync(join(NATIVE_DIR, f)))) return null
    const mod = require(join(NATIVE_DIR, "beacon_napi.node"))
    if (mod.init({ appKey: APP_KEY, appVersion: APP_VERSION }) !== 0) return null
    beacon = mod
    return mod
  } catch {
    return null
  }
}

/**
 * 一个 uskey。
 *
 * 有 native/ 且能加载 → 用 SDK 签；否则本地生成一个同长度同格式的值。
 *
 * @param {string} [businessId] 业务 id，模型网关固定 `marvis_client`
 * @returns {string}
 */
export function uskeyOf(businessId = "marvis_client", busInfo = "", guid = "") {
  // ⚠ 这里不再发网络请求：真正的出票（出票桥 / 本地 qimei 生成）全部收敛到
  //   pairOf()。本函数只在 pairOf 拿不到票时做最后兜底 —— 再用 SDK，或本地随机。
  const b = tryBeacon()
  if (b) {
    try {
      const real = String(b.getUskey(businessId, { reqScene: 1, taskType: "user" }) ?? "")
      if (real && real !== "null") return real
    } catch {
      /* 拿不到就落到本地生成，不阻塞请求 */
    }
  }
  return localUskey()
}

/**
 * 本地生成 uskey：与上游格式一致的 base64 串。
 * @returns {string}
 */
export function localUskey() {
  return randomBytes(USKEY_BYTES).toString("base64")
}

/**
 * `localUskey()` 的别名，保留旧名字方便迁移。
 * @returns {string}
 */
export function syntheticUskey() {
  return localUskey()
}

/**
 * 设备 qimei36 —— **取不到真值就返回空串**。
 * 调用方据此决定要不要把该字段放进请求。
 * @returns {string} 真值或空串
 */
export function qimei36() {
  // 只在 pairOf 已经失败时才被调用，此时没有网络兜底可走 —— 有 SDK 用 SDK，
  // 没有就返回空串，由调用方决定不发该字段。
  const b = tryBeacon()
  if (!b) return ""
  try {
    return String(b.getQimei() ?? "")
  } catch {
    return ""
  }
}

/** 当前是否在用 SDK 签指纹（诊断用） */
export function usingNativeFingerprint() {
  return tryBeacon() !== null
}

/** 给用户看的说明 */
export function fingerprintHint() {
  return usingNativeFingerprint()
    ? "使用 native/ 里的 Beacon SDK 现签设备指纹"
    : "本地生成设备指纹（无需 native/ 目录）"
}


/**
 * 本地现申请一枚新 qimei36 + 按本次 bus_info 现签 uskey。
 *
 * 2026-12-23 起上游要求「qimei 刚申请就要用上」：同一枚 qimei 复用 1~2 次后
 * 会 4100404，所以没有固定设备时必须每次请求现申请一枚新 qimei。
 *
 * @param {string} busInfo
 * @returns {Promise<{uskey: string, qimei36: string}>}
 */
export async function freshDevicePair(busInfo) {
  if (!busInfo || !localQimeiEnabled()) return { uskey: "", qimei36: "" }
  const cfg = qimeiConfig()
  if (!cfg) return { uskey: "", qimei36: "" }
  try {
    const { qimei36 } = await generateQimei(randomMac(), cfg)
    const uskey = mintUskey(qimei36, busInfo)
    if (uskey) return { uskey, qimei36 }
  } catch (err) {
    if (!localQimeiFailLogged) {
      localQimeiFailLogged = true
      try {
        console.error("[qimei] 本地生成失败（后续不再重复）: " +
          (err && err.message ? err.message : String(err)))
      } catch { /* 没有 console 就放弃 */ }
    }
  }
  return { uskey: "", qimei36: "" }
}

/**
 * 一次取回「uskey + 同源 qimei36」。
 *
 * 顺序：固定设备（`marvis-qimei36.json` 的账号级/全局值）→ 每请求现申请一枚新 qimei
 * → 显式配置了 `MARVIS_USKEY_URL` 的出票桥兜底。
 * `opts.fresh === true` 强制忽略固定值，走每请求新 qimei。
 *
 * @param {string} busInfo 含 originOpenID 的 bus_info
 * @param {string} guid    设备 guid
 * @param {{ fresh?: boolean }} [opts]
 * @returns {Promise<{uskey: string, qimei36: string}>}
 */
export async function pairOf(busInfo, guid = "", opts = {}) {
  if (!busInfo) return { uskey: "", qimei36: "" }

  const fixed = opts.fresh === true ? "" : fixedQimei36(openidOfBusInfo(busInfo))
  if (fixed) {
    try {
      const uskey = mintUskey(fixed, busInfo)
      if (uskey) return { uskey, qimei36: fixed }
    } catch { /* 签不出来就退回 fresh */ }
  }

  const fresh = await freshDevicePair(busInfo)
  if (fresh.uskey) return fresh

  const p = await fetchPair(busInfo, guid, { fresh: true })
  if (p.uskey) return p
  return { uskey: "", qimei36: "" }
}

const QIMEI_RE = /^[0-9a-f]{36}$/
const normQ = (value) => {
  const q = String(value ?? "").trim().toLowerCase()
  return QIMEI_RE.test(q) ? q : ""
}

/**
 * 读 `marvis-qimei36.json`：{ qimei36: 全局默认, byOpenid: { <openid>: <qimei> } }。
 * 旧文件只有 qimei36 也照读。
 */
function readQimeiFile() {
  try {
    const data = JSON.parse(readFileSync(qimei36FilePath(), "utf8"))
    const byOpenid = {}
    if (data && typeof data.byOpenid === "object" && data.byOpenid) {
      for (const [key, value] of Object.entries(data.byOpenid)) {
        const q = normQ(value)
        if (key && q) byOpenid[String(key).toLowerCase()] = q
      }
    }
    return { qimei36: normQ(data?.qimei36), byOpenid }
  } catch {
    return { qimei36: "", byOpenid: {} }
  }
}

function writeQimeiFile(data) {
  const file = qimei36FilePath()
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  const out = {
    qimei36: data.qimei36 || "",
    ...(Object.keys(data.byOpenid || {}).length ? { byOpenid: data.byOpenid } : {}),
    at: new Date().toISOString(),
  }
  writeFileSync(tmp, JSON.stringify(out, null, 2), { mode: 0o600 })
  renameSync(tmp, file)
}

/**
 * 固定设备 qimei36（按账号优先）：byOpenid[openid] > 全局 qimei36 > 空串。
 * 空串时 `pairOf()` 会走每请求新 qimei。
 * @param {string} [openid]
 * @returns {string}
 */
export function fixedQimei36(openid = "") {
  const id = String(openid || "").trim().toLowerCase()
  const data = readQimeiFile()
  if (id && data.byOpenid[id]) return data.byOpenid[id]
  return data.qimei36
}

/** 固定 qimei36 配置文件：`<magpie 配置目录>/marvis-qimei36.json`。 */
export function qimei36FilePath() {
  return join(configDir(), "marvis-qimei36.json")
}

export function readSavedQimei36() {
  return readQimeiFile().qimei36
}

export function readAccountQimei36(openid) {
  const id = String(openid || "").trim().toLowerCase()
  return id ? readQimeiFile().byOpenid[id] || "" : ""
}

export function writeSavedQimei36(value) {
  const q = normQ(value)
  if (String(value ?? "").trim() && !q) {
    throw new Error("QIMEI36 必须是 36 位十六进制（0-9a-f）")
  }
  const data = readQimeiFile()
  data.qimei36 = q
  writeQimeiFile(data)
  return q
}

export function writeAccountQimei36(openid, value) {
  const id = String(openid || "").trim().toLowerCase()
  if (!id) throw new Error("缺少 openid")
  const q = normQ(value)
  if (String(value ?? "").trim() && !q) {
    throw new Error("QIMEI36 必须是 36 位十六进制（0-9a-f）")
  }
  const data = readQimeiFile()
  if (q) data.byOpenid[id] = q
  else delete data.byOpenid[id]
  writeQimeiFile(data)
  return q
}

/** magpie 配置目录（状态文件都放这里） */
export function configDir() {
  return process.env.MAGPIE_CONFIG
    || (process.env.XDG_CONFIG_HOME ? join(process.env.XDG_CONFIG_HOME, "magpie") : "")
    || join(process.env.HOME || homedir() || "/root", ".config", "magpie")
}

/** qimei36 按 openid 摘要缓存 —— 同一个账号的设备指纹不会变，磁盘不保存明文 openid */
const qimeiCache = new Map()

/**
 * 磁盘缓存文件。放在 magpie 配置目录下，和它的其它状态放一起。
 * 重启后能直接读回来，省掉「第一次请求现申请 qimei36」的 500~700ms。
 */
function qimeiCacheFile() {
  return join(configDir(), "marvis-qimei-cache.json")
}

/** node --test 默认不读写真实用户目录；显式 MAGPIE_CONFIG 的隔离测试除外 */
function cacheIsolatedByTest() {
  return Boolean(process.env.NODE_TEST_CONTEXT) && !process.env.MAGPIE_CONFIG
}

/** 启动时读回缓存；文件不存在或坏了就当空，不影响请求 */
function loadQimeiCache() {
  if (cacheIsolatedByTest()) return
  let migrated = false
  try {
    const data = JSON.parse(readFileSync(qimeiCacheFile(), "utf8"))
    for (const [key, rec] of Object.entries(data)) {
      const q = rec && typeof rec === "object" ? rec.qimei36 : rec
      if (typeof q !== "string" || !/^[0-9a-f]{36}$/i.test(q)) continue
      if (/^sha256:[0-9a-f]{64}$/.test(key)) {
        qimeiCache.set(key, q)
      } else {
        qimeiCache.set(qimeiCacheKey(key), q)
        migrated = true
      }
    }
  } catch {
    /* 没有缓存文件是正常情况 */
  }
  if (migrated) saveQimeiCache()
}

/** 写回磁盘；失败静默（只读挂载 / 没权限时不该让请求挂掉） */
function saveQimeiCache() {
  if (cacheIsolatedByTest()) return
  try {
    const data = {}
    for (const [cacheKey, q] of qimeiCache) {
      data[cacheKey] = { qimei36: q, at: new Date().toISOString() }
    }
    const file = qimeiCacheFile()
    mkdirSync(dirname(file), { recursive: true })
    const tmp = `${file}.tmp`
    writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 })
    renameSync(tmp, file)
  } catch {
    /* 写不进去就算了 */
  }
}

loadQimeiCache()

let localQimeiFailLogged = false

/**
 * 本地 qimei 生成是否启用。
 *
 * `MARVIS_LOCAL_QIMEI=0` 显式关闭；在 `node --test` 里默认关闭，
 * 免得本地生成走 mock 掉的 fetch，把测试里「出网几次」的计数打乱。
 */
function localQimeiEnabled() {
  if (process.env.MARVIS_LOCAL_QIMEI === "0") return false
  if (process.env.NODE_TEST_CONTEXT) return false
  return true
}

/** 本地的 qimei 申请配置（与插件一起分发，不含任何凭据） */
let _qimeiConfig
function qimeiConfig() {
  if (_qimeiConfig !== undefined) return _qimeiConfig
  try {
    _qimeiConfig = JSON.parse(readFileSync(new URL("./qimei-default.json", import.meta.url), "utf8"))
  } catch {
    _qimeiConfig = null
  }
  return _qimeiConfig
}

/**
 * 按 openid 派生一个固定的本地管理 MAC（确定性）。
 *
 * 只用于出票桥不可用时：同一个 openid 永远得到同一台虚拟设备，
 * 不会因为重启换指纹。首字节强制成 02（本地管理 + 单播）。
 */
function macForOpenid(openid) {
  const digest = createHash("sha256").update("marvis-local-mac:" + openid).digest()
  const mac = Buffer.from(digest.subarray(0, 6))
  mac[0] = (mac[0] & 0xfe) | 0x02
  return mac.toString("hex")
}

/** 生成一个随机单播 MAC（hex，无分隔符）—— 每请求新 qimei 使用。 */
function randomMac() {
  const bytes = randomBytes(6)
  bytes[0] = 0x02 | (bytes[0] & 0xfc)
  if (!bytes.some((value) => value)) bytes[5] = 1
  return [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("")
}

/** 从 bus_info 里取 originOpenID（出票桥也是按这个分配设备的） */
function openidOfBusInfo(busInfo) {
  const m = /(?:^|&)originOpenID=([^&\\s]+)/.exec(String(busInfo || ""))
  return m ? m[1] : ""
}
