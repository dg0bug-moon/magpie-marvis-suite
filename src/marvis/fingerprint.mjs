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

import { randomBytes } from "node:crypto"
import { fetchUskeySync, fetchQimeiSync, fetchPairSync } from "./uskey-service.mjs"
import { mintUskey } from "./local-uskey.mjs"
import { generateQimeiSync } from "./qimei-client.mjs"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { existsSync } from "node:fs"
import { dirname, join } from "node:path"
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
  // ① 有 bus_info 时优先问本机出票服务（这是唯一能过上游校验的路）
  if (busInfo) {
    const ticket = fetchUskeySync(busInfo, guid)
    if (ticket) return ticket
  }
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
  const b = tryBeacon()
  if (!b) {
    // 本机没有 Beacon SDK 时，问出票服务要同一个设备的 qimei36：
    // 上游要求 uskey 与 qimei36 必须来自同一台设备，两边同源才不会 4100404。
    return fetchQimeiSync()
  }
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
 * 一次取回「uskey + 同源 qimei36」。
 *
 * 优先问出票服务（v4 起会按 bus_info 的 originOpenID 分配设备），
 * 失败时退回到各自独立取，保证行为与旧版一致（不会因为新逻辑挂掉请求）。
 *
 * @param {string} busInfo 含 originOpenID 的 bus_info
 * @param {string} guid    设备 guid
 * @returns {{ uskey: string, qimei36: string }}
 */
export function pairOf(busInfo, guid = "") {
  const openid = openidOfBusInfo(busInfo)
  // ① 本地签：qimei36 每账号固定，缓存过就直接算，省掉一次 HTTP 往返
  if (busInfo && openid) {
    const cached = qimeiCache.get(openid)
    if (cached) {
      try {
        const uskey = mintUskey(cached, busInfo)
        if (uskey) return { uskey, qimei36: cached }
      } catch {
        // 签不出来（长度不对等）就作废缓存，落回服务端
        qimeiCache.delete(openid)
      }
    }
  }
  // ② 问本机出票桥，顺带把 qimei36 记下来
  if (busInfo) {
    const p = fetchPairSync(busInfo, guid)
    if (p.uskey) {
      if (openid && p.qimei36) qimeiCache.set(openid, p.qimei36)
      return p
    }
  }

  // ③ 出票桥不可用（没部署 / 没启动 / 超时）→ 本地向上游申请，完全自包含。
  //    同一个 openid 派生出固定 MAC，所以设备指纹跨请求稳定。
  if (busInfo && openid) {
    const cfg = qimeiConfig()
    if (cfg) {
      try {
        const { qimei36 } = generateQimeiSync(macForOpenid(openid), cfg)
        const uskey = mintUskey(qimei36, busInfo)
        if (uskey) {
          qimeiCache.set(openid, qimei36)
          return { uskey, qimei36 }
        }
      } catch (err) {
        // 只报一次：静默吞掉会让「算法不可用」这种问题完全看不出来
        // （bun 不支持 chacha20 时就是这样，表现为请求 30 秒后 503）
        if (!localQimeiFailLogged) {
          localQimeiFailLogged = true
          try {
            console.error("[qimei] 本地生成失败（后续不再重复）: " +
              (err && err.message ? err.message : String(err)))
          } catch { /* 没有 console 就放弃 */ }
        }
      }
    }
  }
  return { uskey: "", qimei36: "" }
}

/** qimei36 按 openid 缓存 —— 同一个账号的设备指纹不会变 */
const qimeiCache = new Map()

let localQimeiFailLogged = false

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

/** 从 bus_info 里取 originOpenID（出票桥也是按这个分配设备的） */
function openidOfBusInfo(busInfo) {
  const m = /(?:^|&)originOpenID=([^&\\s]+)/.exec(String(busInfo || ""))
  return m ? m[1] : ""
}
