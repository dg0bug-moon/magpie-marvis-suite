import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  fixedQimei36,
  pairOf,
  readAccountQimei36,
  writeAccountQimei36,
  writeSavedQimei36,
} from "../src/marvis/fingerprint.mjs"
import { llmHeaders } from "../src/marvis/protocol.mjs"

const BUS = "marvisAgentTag=main&marvisConversationID=conv_1&marvisResponseID=resp_2&marvisScene=agent_chat&model=deepseek-v4.1-flash-external&nonce=n&originOpenID=OID"

function withConfig(fn) {
  return async () => {
    const dir = mkdtempSync(join(tmpdir(), "marvis-qimei-test-"))
    const previous = process.env.MAGPIE_CONFIG
    process.env.MAGPIE_CONFIG = dir
    try {
      await fn(dir)
    } finally {
      if (previous === undefined) delete process.env.MAGPIE_CONFIG
      else process.env.MAGPIE_CONFIG = previous
      rmSync(dir, { recursive: true, force: true })
    }
  }
}

test("固定 qimei36 优先，且账号级覆盖全局", withConfig(async () => {
  const globalQimei = "a".repeat(36)
  const accountQimei = "b".repeat(36)
  writeSavedQimei36(globalQimei)
  writeAccountQimei36("OID", accountQimei)
  assert.equal(fixedQimei36("OID"), accountQimei)
  assert.equal(readAccountQimei36("OID"), accountQimei)
  const pair = await pairOf(BUS, "GUID")
  assert.equal(pair.qimei36, accountQimei)
  assert.equal(pair.uskey.length, 504)
}))

test("qimei_fresh=true 时忽略固定 qimei，避免复用旧指纹", withConfig(async () => {
  writeSavedQimei36("c".repeat(36))
  const pair = await pairOf(BUS, "GUID", { fresh: true })
  assert.equal(pair.qimei36, "", "测试环境关闭本地 qimei，fresh 路径应返回空而不复用固定值")
  const headers = await llmHeaders(
    { openid: "OID", accessToken: "TOK", guid: "GUID", loginType: "QC" },
    {
      scene: "agent_chat",
      agentTag: "main",
      conversationId: "conv_" + "1".repeat(32),
      responseId: "resp_" + "2".repeat(32),
      model: "deepseek-v4.1-flash-external",
      qimeiFresh: true,
    },
  )
  const ext = JSON.parse(headers["Ual-Access-MarvisExt"])
  assert.equal(ext.qimei36, undefined, "fresh 模式不能回退到固定 qimei")
}))
