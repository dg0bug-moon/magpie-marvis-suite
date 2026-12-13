// qimei-sign.mjs — QIMEI 请求签名（与 qimei_pkg/qimei_request.py 一致）
//
// 算法来自 MiraiHub（MIT, Copyright (c) 2026 HanHan666666）。

import { createCipheriv, createHash } from "node:crypto"

const DEFAULT_PREFIX = Buffer.from("B435B4069B69AD11ED309651F7DBFA2D", "hex")
const CHACHA_NONCE = Buffer.concat([Buffer.alloc(8), Buffer.from("a3a244ef7fe5a465", "hex")])
const HEADER = Buffer.from("4c438510", "hex")
const MASK_SUFFIX = Buffer.from("78563412", "hex")

function be32(value) {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(Number(value) >>> 0, 0)
  return b
}

function le32(value) {
  const b = Buffer.alloc(4)
  b.writeUInt32LE(Number(value) >>> 0, 0)
  return b
}

/**
 * 计算 68 字符（34 字节）的小写签名。
 *
 * @param {Buffer} material 待签材料
 * @param {bigint|number} ticks100ns 签名时钟（100ns 刻度）
 * @param {{version:number, seed8:Buffer, tail4:Buffer, enabled?:boolean}} config
 * @returns {string} 空串表示不签名
 */
export function computeSignature(material, ticks100ns, config) {
  if (!Buffer.isBuffer(material)) throw new Error("signing material 需要 Buffer")
  if (!config || typeof config.version !== "number") throw new Error("signing config 非法")
  const enabled = config.enabled !== false
  if (material.length === 0 || !enabled) return ""

  const first = createHash("md5").update(material).digest()

  const ticks = BigInt(ticks100ns)
  const fractionUs = Number((ticks % 10000000n) / 10n)

  const chachaKey = Buffer.concat([le32(fractionUs), Buffer.alloc(28)])
  const chacha = createCipheriv("chacha20", chachaKey, CHACHA_NONCE)
  const transformed = Buffer.concat([chacha.update(first), chacha.final()])

  const dynamicKey = Buffer.from([
    0x28, transformed[5], 0x47, 0x2b, first[4], 0x2c, 0x4c, 0x4b,
  ])

  const prefix = config.version ? config.seed8 : DEFAULT_PREFIX
  const second = createHash("md5").update(Buffer.concat([prefix, dynamicKey])).digest()

  const mask = Buffer.concat([
    first.subarray(0, 4),
    Buffer.from([(fractionUs >>> 24) & 0xff, 0, 0, 0]),
    transformed.subarray(1, 5),
    MASK_SUFFIX,
  ])

  const obfuscated = Buffer.alloc(16)
  for (let i = 0; i < 16; i += 1) {
    obfuscated[i] = second[i] ^ dynamicKey[i & 7] ^ mask[i]
  }

  const head = Buffer.concat([
    HEADER,
    first.subarray(4, 5),
    transformed.subarray(5, 6),
    be32(fractionUs),
    obfuscated,
  ])
  const suffix = Buffer.concat([be32(config.version), config.tail4])
  return Buffer.concat([head, suffix]).toString("hex")
}
