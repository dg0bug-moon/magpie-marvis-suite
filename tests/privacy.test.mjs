import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

test("qimei 缓存键是加盐 SHA-256，不含明文 openid", async () => {
  const dir = mkdtempSync(join(tmpdir(), "marvis-privacy-key-test-"))
  const previousConfig = process.env.MAGPIE_CONFIG
  try {
    process.env.MAGPIE_CONFIG = dir
    const fingerprint = await import(`../src/marvis/fingerprint.mjs?privacy-key-test=${Date.now()}`)
    const first = fingerprint.qimeiCacheKey("SYNTHETIC_OPENID_A")
    const second = fingerprint.qimeiCacheKey("SYNTHETIC_OPENID_B")
    assert.match(first, /^sha256:[0-9a-f]{64}$/)
    assert.notEqual(first, second)
    assert.doesNotMatch(first, /SYNTHETIC_OPENID_A/)
    assert.equal(first, fingerprint.qimeiCacheKey("SYNTHETIC_OPENID_A"))
  } finally {
    if (previousConfig === undefined) delete process.env.MAGPIE_CONFIG
    else process.env.MAGPIE_CONFIG = previousConfig
    rmSync(dir, { recursive: true, force: true })
  }
})

test("旧版 qimei 缓存加载时自动迁移为摘要键并去掉明文 openid", async () => {
  const dir = mkdtempSync(join(tmpdir(), "marvis-privacy-test-"))
  const previousConfig = process.env.MAGPIE_CONFIG
  const legacyOpenid = "SYNTHETIC_LEGACY_OPENID_FOR_MIGRATION"
  const syntheticQimei = "0123456789abcdef012345673000deadbeef"
  try {
    process.env.MAGPIE_CONFIG = dir
    writeFileSync(
      join(dir, "marvis-qimei-cache.json"),
      JSON.stringify({ [legacyOpenid]: { qimei36: syntheticQimei, at: "2026-12-16T00:00:00.000Z" } }),
      "utf8",
    )
    const fingerprint = await import(`../src/marvis/fingerprint.mjs?privacy-test=${Date.now()}`)
    const cached = JSON.parse(readFileSync(join(dir, "marvis-qimei-cache.json"), "utf8"))
    const keys = Object.keys(cached)
    assert.deepEqual(keys, [fingerprint.qimeiCacheKey(legacyOpenid)])
    assert.equal(cached[keys[0]].qimei36, syntheticQimei)
    assert.doesNotMatch(JSON.stringify(cached), new RegExp(legacyOpenid))
  } finally {
    if (previousConfig === undefined) delete process.env.MAGPIE_CONFIG
    else process.env.MAGPIE_CONFIG = previousConfig
    rmSync(dir, { recursive: true, force: true })
  }
})
