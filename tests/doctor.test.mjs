import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  extractMarvisAccounts,
  isFakeIp,
  summarizeFingerprintCache,
  summarizeQimeiConfig,
} from "../scripts/marvis-doctor.mjs"

test("isFakeIp 识别 Clash/TUN 的 198.18.0.0/15 假地址", () => {
  assert.equal(isFakeIp("198.18.1.2"), true)
  assert.equal(isFakeIp("198.19.255.254"), true)
  assert.equal(isFakeIp("198.17.10.132"), false)
  assert.equal(isFakeIp("203.0.113.10"), false)
  assert.equal(isFakeIp("not-an-ip"), false)
})

test("extractMarvisAccounts 从嵌套响应中提取 pin，并去重", () => {
  const body = {
    object: "list",
    data: [
      { id: "a", provider: "marvis", kind: "account", label: "账号A", pin: "marvis/aaa", on: true },
      {
        nested: [
          { id: "a-dup", provider: "marvis", kind: "account", label: "账号A", pin: "marvis/aaa", on: true },
          { id: "b", provider: "marvis", kind: "account", label: "账号B", pin: "marvis/bbb", on: false },
          { id: "x", provider: "other", kind: "account", label: "无关", pin: "other/xxx", on: true },
        ],
      },
    ],
  }
  const rows = extractMarvisAccounts(body)
  assert.equal(rows.length, 2)
  assert.deepEqual(rows.map((row) => row.label), ["账号A", "账号B"])
  assert.equal(rows[1].on, false)
})

test("summarizeFingerprintCache 校验 36 位 qimei36 并统计独立数量", () => {
  const dir = mkdtempSync(join(tmpdir(), "marvis-doctor-test-"))
  const file = join(dir, "qimei.json")
  try {
    writeFileSync(
      file,
      JSON.stringify({
        a: { qimei36: "a".repeat(36) },
        b: { qimei36: "b".repeat(36) },
        c: { qimei36: "b".repeat(36) },
        d: { qimei36: "short" },
      }),
      "utf8",
    )
    const summary = summarizeFingerprintCache(file)
    assert.equal(summary.exists, true)
    assert.equal(summary.total, 4)
    assert.equal(summary.valid, 3)
    assert.equal(summary.unique, 2)
    assert.equal(summary.invalid, 1)
    assert.equal(summary.parseError, "")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("summarizeQimeiConfig 只统计固定配置，不输出 qimei 值", () => {
  const dir = mkdtempSync(join(tmpdir(), "marvis-doctor-qimei-test-"))
  const file = join(dir, "marvis-qimei36.json")
  try {
    writeFileSync(
      file,
      JSON.stringify({
        qimei36: "a".repeat(36),
        byOpenid: { a: "b".repeat(36), b: "short" },
      }),
      "utf8",
    )
    const summary = summarizeQimeiConfig(file)
    assert.equal(summary.exists, true)
    assert.equal(summary.global, true)
    assert.equal(summary.accounts, 1)
    assert.equal(summary.invalid, 1)
    assert.equal(JSON.stringify(summary).includes("a".repeat(36)), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
