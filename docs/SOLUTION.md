# 完整方案：Magpie 插件为主，辅助工具与文档为辅

> **学习用途声明：仅供学习、协议研究与个人技术验证，禁止商业使用、转售、共享账号或用于规避平台规则。**

> 状态日期：2026-12-16。非官方方案，不代表 Marvis 原厂或 Magpie 官方。
> 版权与许可见仓库根目录 [`NOTICE.md`](../NOTICE.md)、[`THIRD-PARTY.md`](../THIRD-PARTY.md)。
> 数据流、脱敏与本地缓存见 [`PRIVACY.md`](./PRIVACY.md)。

## 1. 解决的问题

本方案整合 2026-12-16 这次 Marvis 排障中确认的几类问题：

1. **多账号共用设备指纹**：4 个账号如果共用同一个 `qimei36`，上游容易把请求视为同一设备批量操作。
2. **uskey 需要按请求现签**：请求的 `bus_info`、`qimei36`、`uskey` 必须同源；
   每次请求都要用当前请求的上下文重新签名。
3. **4100404 被宿主放大**：上游返回 `403 {"code":4100404}` 时，如果插件把它包装成可重试的
   429/503，Magpie 会在同一账号上重试并尝试其它账号，短时间内把一次风控放大成大量请求。
4. **排查手段分散**：账号、模型、指纹缓存、冷却状态、出口/Clash 需要分开检查。

主实现集中在 Magpie 插件；辅助脚本和文档只负责诊断与操作建议，不修改 Clash 或系统配置。

## 2. Magpie 主插件

### 2.1 每账号独立设备指纹

- 以 `originOpenID` 作为账号隔离键；
- 由 `sha256("marvis-local-mac:" + originOpenID)` 派生固定单播 MAC，向 QIMEI 接口申请 `qimei36`
  并按账号写入磁盘缓存；
- 每次请求都生成新的 `bus_info` / `nonce`，在本地用当前账号的 `qimei36` 和这次 `bus_info`
  现场签 `uskey`；
- `bus_info.model` 与请求体 `model` 强制一致，避免因为模型名不一致触发 4100404。

默认不需要 Python、curl、DLL 或外部出票服务。相关缓存：

- `$MAGPIE_CONFIG/marvis-qimei-cache.json`（未设置时通常是 `~/.config/magpie/marvis-qimei-cache.json`）。
  缓存键使用 openid 的加盐 SHA-256 摘要，不保存明文 openid；旧缓存会自动迁移。

缓存按账号懒生成：某个账号第一次发请求时会向上游申请自己的 `qimei36`，之后命中缓存。

### 2.2 4100404 风控保护

`src/marvis/risk-guard.mjs` 实现了按账号状态机：

- 收到 `4100404` / `风控拦截` 时：
  - 将插件对宿主返回的 HTTP 状态设为 **400**，错误码 `risk_blocked`；
  - 只为当前账号写冷却状态，其它账号不受影响；
  - 冷却从 **5 分钟**起步，连续触发按 2 倍退避，最高 **60 分钟**。
- 冷却期内（同一账号再次收到请求）：
  - 本地直接返回 HTTP 400，错误码 `risk_cooling`；
  - 不向上游发请求，不再触发 Magpie 的重试/换号。
- 请求成功后清除该账号的冷却记录，下次重新从 5 分钟开始。
- 冷却状态按 `openid` 的 SHA-256 摘要，每个账号写自己的
  `$MAGPIE_CONFIG/marvis-risk/<account-hash>.json`（不存明文 openid）。

为什么是 400 而不是 429：

- 2026-12-16 查看 `yetone/magpie` 的 `internal/gateway/fallback.go`（快照
  `be19a35f0b14540c116bbaafa5278122fe064a53`）可见：429 会触发同一候选的原地重试
  （`rateRetries = 3`）并继续换账号；400 不按这个路径重试。
- 4100404 是来源/设备风控，不是瞬时网络抖动；继续自动重试只会延长风控窗口。

### 2.3 默认并发

- `src/auth.mjs` 和 `package.json` 的 `maxConcurrency` 都设为 `2`：**每个账号**最多同时
  处理 2 个请求；
- `provider at-once` 是**账号池**设置，不是插件默认值。`at-once=1` 会只使用第一个账号，
  其余账号进入 reserve 并表现为排队；
- 4 个账号建议显式设为 4（更多账号用 `default`/`off`）：

```bash
magpie provider at-once marvis 4
magpie provider account-concurrency marvis
```

## 3. 辅助工具

### 3.1 `scripts/marvis-doctor.mjs`

默认只读，不访问上游、不改配置：

```bash
node scripts/marvis-doctor.mjs
```

会检查：

- Magpie 网关上的 Marvis 账号数量与启用状态；
- 已暴露的 `marvis/*` 模型；
- `marvis-qimei-cache.json` 中合法、重复的 36 位 `qimei36` 数量（不打印指纹值）；
- `marvis-risk/` 中当前处于冷却的账号数量。

可选参数：

```bash
node scripts/marvis-doctor.mjs --network
node scripts/marvis-doctor.mjs --smoke
node scripts/marvis-doctor.mjs --json
```

- `--network`：只解析 `yybadaccess.3g.qq.com`，并识别 `198.18.0.0/15` fake-IP 范围；
- `--smoke`：通过 `X-Magpie-Account` 逐账号固定请求（每次只发一次、账号间间隔 2 秒、
  不重试）；遇到 `risk_blocked` / `risk_cooling` 立即停止后续账号；
- `--json`：输出机器可读 JSON。

### 3.2 网络与 Clash

- 插件本身不读写 Clash/Mihomo 配置；
- 具体观察与操作建议见 [`docs/CLASH.md`](./CLASH.md)。

### 3.3 既有模型探测脚本

仓库保留从基线带来的 `scripts/probe-served-model.mjs` / `probe-vision.mjs` 等工具，
用于模型槽位与视觉能力排查。

## 4. 安装与迁移

### 4.1 从 GitHub 安装

```bash
# 1. 先确认是否已经启用了别的 marvis provider 插件
magpie plugin list

# 2. 若有旧插件（包名可能是 @jixing475/magpie-marvis、
#    github:try2223/magpie-marvis-2api 等），先停用，避免两个插件同时注册 marvis
magpie plugin off '<旧插件名>'

# 3. 安装本仓库（GitHub 直装，不依赖 npm）
magpie plugin add 'github:dg0bug-moon/magpie-marvis-suite'

# 4. 让 4 个账号参与并发，并暴露需要的两个模型
magpie provider at-once marvis 4
magpie provider models marvis +deepseek-v4.1-flash-1017 +deepseek-v4.1-flash-1017-antidowngrade

# 5. 登录/保留现有账号；同一 provider 的账号通常可继续使用
magpie plugin login marvis

# 6. 只读检查
node scripts/marvis-doctor.mjs
```

> 若 `scripts/marvis-doctor.mjs` 不在当前目录，可在仓库克隆目录执行，
> 或使用 `node <插件安装目录>/scripts/marvis-doctor.mjs`。
> 同一时间只保留一个注册 `marvis` provider 的插件。

### 4.2 账号与指纹

多账号之间不需要共享登录态：

```bash
magpie accounts add marvis
magpie accounts
```

插件会按 `originOpenID` 给每个账号生成自己的 `qimei36`。在当前实现下，
首次请求某个账号时才会生成该账号的缓存；在多账号初次验证前，缓存数量少于账号数量是正常现象。

## 5. 验证手段与退出码

### 5.1 定向验证

在一次真实请求前，可以先用单账号固定验证：

```bash
node scripts/marvis-doctor.mjs --smoke
```

它会依次固定到每个启用账号，最多请求一次；如果上游返回风控或插件处于本地冷却，
会立即停止，不会继续消耗其它账号。

### 5.2 手动请求示例

```bash
curl -sS --max-time 90 \
  -H 'Content-Type: application/json' \
  -H 'X-Magpie-Account: marvis/<account-id>' \
  -X POST 'http://127.0.0.1:3425/v1/chat/completions' \
  --data '{
    "model": "marvis/deepseek-v4.1-flash-1017",
    "messages": [{"role": "user", "content": "只回复 OK"}],
    "max_tokens": 128,
    "temperature": 0,
    "stream": false
  }'
```

`<account-id>` 可从 `curl -sS 'http://127.0.0.1:3425/v1/magpie/accounts?provider=marvis'` 的 `pin`
字段查看。注意 `max_tokens` 也计入思考 token，设得太小可能出现 `content: null`，
这不是请求失败。

## 6. 故障分流

| 现象 | 判断 | 动作 |
|---|---|---|
| 单个账号返回 `400 risk_blocked` | 当前账号刚触发 4100404，已写入本地 5 分钟冷却 | 停止该账号请求，等待冷却；其它独立账号不受冷却影响 |
| 单个账号返回 `400 risk_cooling` | 插件本地冷却拦截，**没有访问上游** | 看 `marvis-doctor` 的冷却剩余时间，等待 |
| 多个独立指纹账号同时 4100404 | 可能是出口 IP、网络来源或上游策略变化，不是单账号问题 | 立即停手，检查出口/Clash 与上游状态；不要继续换号重试 |
| `401 sign_in_expired` | 登录态过期 | `magpie plugin login marvis` 重新登录 |
| `403 content_filtered` | system 首行身份句被内容过滤 | 在插件选项里设置自定义首行，必要时开启首行替换 |
| `404 model_unavailable` | 模型槽位无权限或明确不可用 | 换模型；不要把模型问题当登录问题 |
| `502 context_overflow` | 上下文过大，宿主可尝试其它模型 | 缩短对话或改用大上下文模型 |

## 7. 已知边界与风险

- **上游协议随时可能变化**：4100404 既可能来自请求上下文/设备签名不匹配，也可能来自
  账号/出口/来源策略；本插件不能保证永久绕过上游风控。
- **独立指纹不是官方能力**：Magpie 官方在 `yetone/magpie#2137` 评论中明确表示不会提供
  “每账号伪造设备指纹”，并提示可能涉及服务条款风险。本仓库是独立的非官方插件；
  使用前请自行确认服务条款、当地法律和账号风险。
- **不保证恢复时间**：社区报告过“几小时自行恢复”“24 小时起步、再次触发更长”等不同经验，
  但没有官方 SLA；不要用于高频轰炸或无上限测试。
- **每个账号的独立指纹按需生成**：截至 2026-12-16 的实测，4 个账号分别生成 4 个不同的
  36 位 `qimei36`，并通过逐账号单次请求得到 HTTP 200；该次实测只覆盖
  `deepseek-v4.1-flash-1017`，其它模型（含 `-antidowngrade`）未全部逐个压测。
- **不要保存或分享凭据**：本仓库不包含任何 token、cookie、账号或本机缓存文件。

## 8. 可复现验证记录（截至 2026-12-16）

- 4 个 Marvis 账号逐个通过 `X-Magpie-Account` 固定请求；
- 每次请求只发一次，没有自动重试；4 个账号均返回 HTTP 200 和可见内容；
- `marvis-qimei-cache.json` 有 4 条记录，4 个不同的 36 位 `qimei36`；
- 单测与合规检查的结果以仓库根目录 `node --test`、`node scripts/check.mjs` 为准。
