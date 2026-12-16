import test from "node:test"
import assert from "node:assert/strict"
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  createRiskGuard,
  RISK_COOLDOWN_INITIAL_MS,
  RISK_COOLDOWN_MAX_MS,
  riskSnapshot,
} from "../src/marvis/risk-guard.mjs"

async function withRiskGuard(options, run) {
  const dir = mkdtempSync(join(tmpdir(), "marvis-risk-test-"))
  try {
    await run({ dir, guard: createRiskGuard({ stateDir: dir, ...options }) })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test("按账号写独立冷却文件，不把其它账号一起冷却", async () => {
  await withRiskGuard({ now: () => 1_000_000 }, async ({ dir, guard }) => {
    assert.equal(guard.check("account-a").blocked, false)

    const first = guard.recordBlock("account-a", "4100404 风控拦截")
    assert.equal(first.blocked, true)
    assert.equal(first.cooldownMs, RISK_COOLDOWN_INITIAL_MS)
    assert.equal(first.remainingMs, RISK_COOLDOWN_INITIAL_MS)
    assert.equal(first.strikes, 1)
    assert.equal(guard.check("account-a").blocked, true)
    assert.equal(guard.check("account-b").blocked, false)

    const files = readdirSync(dir).filter((name) => name.endsWith(".json"))
    assert.equal(files.length, 1, "只给被风控的账号创建文件")
    assert.match(files[0], /^[0-9a-f]{24}\.json$/, "文件名必须是账号摘要")
    const text = readFileSync(join(dir, files[0]), "utf8")
    assert.match(text, /"blockedUntil"/)
    assert.doesNotMatch(text, /account-a/, "状态文件只保存账号摘要，不存明文 openid")
    assert.doesNotMatch(text, /account-b/)
  })
})

test("冷却期间重复收到风控不叠加；冷却后再次触发按 2 倍退避，最高 60 分钟", async () => {
  let clock = 2_000_000
  await withRiskGuard({ now: () => clock, initialCooldownMs: 100, maxCooldownMs: 350 }, async ({ guard }) => {
    const first = guard.recordBlock("account-a")
    assert.equal(first.cooldownMs, 100)
    const whileCooling = guard.recordBlock("account-a")
    assert.equal(whileCooling.cooldownMs, 100, "冷却中重复上报不应改变当前窗口")
    assert.equal(whileCooling.blockedUntil, first.blockedUntil)
    assert.equal(whileCooling.nextCooldownMs, 200, "下一次冷却应准备指数退避")
    assert.equal(whileCooling.strikes, 1)

    clock = first.blockedUntil + 1
    assert.equal(guard.check("account-a").blocked, false)
    const second = guard.recordBlock("account-a")
    assert.equal(second.cooldownMs, 200)
    assert.equal(second.strikes, 2)

    clock = second.blockedUntil + 1
    const third = guard.recordBlock("account-a")
    assert.equal(third.cooldownMs, 350, "退避必须封顶")
    clock = third.blockedUntil + 1
    const fourth = guard.recordBlock("account-a")
    assert.equal(fourth.cooldownMs, 350)
    assert.equal(fourth.strikes, 4)
    assert.equal(RISK_COOLDOWN_MAX_MS, 60 * 60 * 1000)
  })
})

test("冷却状态跨实例持久化，成功请求会删除该账号状态并重置退避", async () => {
  let clock = 3_000_000
  await withRiskGuard({ now: () => clock }, async ({ dir, guard }) => {
    const first = guard.recordBlock("account-a")
    const secondGuard = createRiskGuard({ stateDir: dir, now: () => clock })
    assert.equal(secondGuard.check("account-a").blocked, true)
    assert.equal(secondGuard.recordSuccess("account-a"), true)
    assert.equal(guard.check("account-a").blocked, false)
    assert.equal(guard.recordSuccess("account-a"), false, "无状态时成功不需要重写文件")

    clock = first.blockedUntil + 1
    const next = guard.recordBlock("account-a")
    assert.equal(next.cooldownMs, RISK_COOLDOWN_INITIAL_MS, "成功后应从初始冷却重新开始")
    assert.equal(next.strikes, 1)
  })
})

test("状态文件损坏时按空状态恢复，不阻塞正常请求", async () => {
  await withRiskGuard({ now: () => 4_000_000 }, async ({ dir, guard }) => {
    guard.recordBlock("account-a")
    const file = join(dir, readdirSync(dir).find((name) => name.endsWith(".json")))
    writeFileSync(file, "{broken", "utf8")
    assert.equal(guard.check("account-a").blocked, false)
    const rec = guard.recordBlock("account-a")
    assert.equal(rec.blocked, true)
    assert.equal(JSON.parse(readFileSync(file, "utf8")).version, 1)
  })
})

test("riskSnapshot 只统计当前仍被冷却的账号", async () => {
  let clock = 5_000_000
  await withRiskGuard({ now: () => clock }, async ({ dir, guard }) => {
    guard.recordBlock("account-a")
    guard.recordBlock("account-b")
    assert.equal(riskSnapshot({ stateDir: dir, now: () => clock }).blocked, 2)
    clock += RISK_COOLDOWN_INITIAL_MS + 1
    assert.equal(riskSnapshot({ stateDir: dir, now: () => clock }).blocked, 0)
  })
})

test("状态目录会按需创建", async () => {
  const dir = mkdtempSync(join(tmpdir(), "marvis-risk-create-"))
  const stateDir = join(dir, "nested", "marvis-risk")
  try {
    assert.equal(existsSync(stateDir), false)
    const guard = createRiskGuard({ stateDir })
    guard.recordBlock("account-a")
    assert.equal(existsSync(stateDir), true)
    assert.equal(readdirSync(stateDir).length, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
