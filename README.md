# Marvis 完整方案 · Magpie 插件

> **学习用途声明：本项目仅供学习、协议研究与个人技术验证，禁止商业使用、转售、共享账号或用于规避平台规则。使用前请自行确认当地法律及适用条款，风险自负。**
>
> **隐私说明：本插件无遥测、不向作者或分析平台上传数据；仅进行你主动使用 Marvis 所必需的上游通信。详见 [docs/PRIVACY.md](./docs/PRIVACY.md)。**

> **维护状态：社区维护的非官方整合分支。** 上游若改协议，本仓库会按实际情况修正；
> 问题请提 issue，但无法保证上游风控策略不变。

> Marvis 与 Magpie 均为各自权利人的项目；本仓库与二者均无官方关系。
> 本仓库把社区可用的 Marvis 接入、每请求现签指纹、4100404 风控保护和诊断工具整合在一起。

> 代码基线：[try2223/magpie-marvis-2api](https://github.com/try2223/magpie-marvis-2api)
> `0.2.98`（MIT，提交 `04da5db`）；其上溯到
> [MYCF711/magpie-marvis](https://github.com/MYCF711/magpie-marvis)（MIT）。
> 完整引用、借鉴说明与许可证正文见 [NOTICE.md](./NOTICE.md)、[THIRD-PARTY.md](./THIRD-PARTY.md)
> 与 [LICENSES/](./LICENSES/README.md)。

> 2026-12-26 实测：上游新规下同一枚自行申请的 `qimei36` 复用 1~2 次就会 4100404；
> 插件改为默认每请求新申请，或读取用户配置的固定 qimei36。旧版“每账号缓存一枚”的结论已废止。
> 这只是当时环境的实测，不是永久保证。

把 **Marvis** 背后的模型接进 [magpie](https://usemagpie.ai) /
OpenCode —— 不用 API key，用你的 **QQ 或微信** 登录。



## 文档地图

**给使用者**

- [DEPLOY-WITH-AI.md](./DEPLOY-WITH-AI.md) — 把 zip 丢给 AI 就能装好（推荐）
- [docs/install.md](./docs/install.md) — 手动安装的完整步骤
- [docs/SOLUTION.md](./docs/SOLUTION.md) — 完整方案：指纹轮换、冷却、并发、诊断
- [docs/CLASH.md](./docs/CLASH.md) — Clash / 出口 / fake-IP 的辅助排查
- [docs/RESEARCH.md](./docs/RESEARCH.md) — 社区报告与证据索引
- [docs/PRIVACY.md](./docs/PRIVACY.md) — 数据流、脱敏与本地缓存说明
- [CHANGELOG.md](./CHANGELOG.md) — 每个版本改了什么

**给二次开发 / 维护者**

- [AGENTS.md](./AGENTS.md) — 从哪份文档开始读（按你当前在做什么分岔）
- [HOOKS.md](./HOOKS.md) — magpie 插件的钩子契约（改代码前必读）
- [GUIDE.md](./GUIDE.md) — 从零写一个 magpie 插件的顺序
- [CHECKLIST.md](./CHECKLIST.md) — 交付前 / 发版前两张表
- [docs/uskey-service.md](./docs/uskey-service.md) — 出票桥（可选，多机共用一个账号池时才需要）
- [THIRD-PARTY.md](./THIRD-PARTY.md) — 第三方代码声明
- [NOTICE.md](./NOTICE.md) — 完整来源、提交号与许可对照
- [LICENSES/](./LICENSES/README.md) — 第三方许可证正文

**只是想用的话，读完 DEPLOY-WITH-AI.md 就够了**，其它是给改代码的人看的。

## 快速开始

前提：**magpie 已经装好**。四步，完整版见 [docs/install.md](./docs/install.md)。

```bash
# ① 先看是否已经装了别的 marvis 插件；同一个 provider 不要同时启用两份
magpie plugin list

# ② 从 GitHub 安装本仓库
magpie plugin add 'github:dg0bug-moon/magpie-marvis-suite'

# ③ 出票：**默认不需要任何配置**
#    插件内建纯 JS 实现；默认每请求现申请新 qimei36 并现签 uskey。
#    如需固定设备，可把官方客户端那枚写入 ~/.config/magpie/marvis-qimei36.json。

# ④ 允许账号池并发（4 个账号用 4；账号更多时用 default/off）
magpie provider at-once marvis 4
magpie provider models marvis +deepseek-v4.1-flash-1017 +deepseek-v4.1-flash-1017-antidowngrade
magpie plugin login marvis

# ⑤ 只读检查（不请求上游）
node scripts/marvis-doctor.mjs
```

> ⚠ **别用 `.tgz` 装**：`magpie plugin add xxx.tgz` 会报
> `exports no OpenCode plugin function`（它把压缩包当 JS 模块读了）。

## 它能给你什么

| | |
|---|---|
| **模型** | DeepSeek V4.1 Flash（主路由 + 防降级路由，**两条都能识图**）、DeepSeek V4 Flash、hy4-flash、HY-Vision 2.0 instruct —— **共 5 个对外模型**（Claude/GPT 槽位在免费号上无权限，已在 0.2.70 屏蔽） |
| **额度** | 一个号每天 1000 万**计费** token（缓存免费 + 输入输出五折，实际能跑 2000 万～5000 万+） |
| **指纹策略** | 默认每请求现申请新 `qimei36` 并现签 `uskey`；支持账号级/全局固定 `qimei36`，风险冷却按账号隔离 |
| **风控保护** | `4100404` 映射为不可重试的 HTTP 400，并按账号进入 5→10→…→60 分钟本地冷却 |
| **并发默认** | 每账号默认 2 个并发请求；账号池同时使用几个账号由 `provider at-once` 控制 |
| **流式** | ✅ SSE 逐 token |
| **思考** | ✅ `reasoning_content` 可见 |
| **工具调用** | ✅ 完整 function calling |
| **系统提示词** | ✅ 完全可替换（`messages[0]`） |

> 如果 magpie 有全局「视觉模型」设置，建议指向 `marvis/HY-Vision-2.0-instruct`；
> DeepSeek 主路由也能识图，但 HY-Vision 更专注图片理解。

## 计费 / 额度

Marvis 免费账号 **一个号每天 1000 万计费 token**（`total_tokens`）。

**计费公式**：

```
计费 token = 缓存读取（cache_read）× 0
           + （输入 + 输出）× 0.5
```

- **缓存命中完全免费** —— `prompt_tokens_details.cached_tokens` 那部分 × 0，一个 token 都不扣
- **输入、输出都打五折** —— 实际跑 2 个 token，才扣 1 个计费 token
- 「输入」指**未命中缓存**的输入；命中缓存的部分已经乘 0，不会重复算

⚠ **1000 万是「计费 token」，不是「你能用的 token」** —— 实际可用量远不止这个数。
一次 10,000 token 的对话，按缓存命中算下来只扣 2,000：

| 一次对话 | 实际 token | 计费 token |
|---|---:|---:|
| 缓存命中 | 6,000 | 0 |
| 新输入 | 2,000 | 1,000 |
| 输出 | 2,000 | 1,000 |
| **合计** | **10,000** | **2,000** |

**实际 : 计费 = 5 : 1** —— 1000 万计费额度 **≈ 5000 万实际 token**；
缓存命中越多，实际能跑得越多（全无缓存也还有 2 : 1，即 2000 万）。

卡片上的数字来自 `POST /v3/marvis_get_wallet`，四个字段：

| 字段 | 含义 | 典型值 |
|---|---|---|
| `total_tokens` | 总额度（**计费** token） | `10,000,000` |
| `used_tokens` | 已用（**计费** token） | `6,432,691` |
| `avail_tokens` | 可用（上游直接给；拿不到时按 `total - used` 兜底） | `3,567,309` |
| `frozen_tokens` | 冻结中（并发请求预扣，结算后释放） | `0` |

⚠ **卡片刻度条上的百分比看的是 `used_tokens / total_tokens`**（magpie 的 `usage.used`
语义就是「用了多少」），所以数字越大表示**用得越多**。想核对真实剩余，看卡片文本里的
`X 可用 / 共 Y` 更准。

额度耗尽后上游回 **HTTP 402 + 业务码 3000001「用户名下token不足」** —— 不是封号。

**magpie 自己会换号**：它按 `usage` 钩子报的 `used / total` 选账号，某个账号额度用完
就直接跳过，用同一个 provider 里的下一个。插件不需要做任何事。

> 前提是额度数据已经读到。`quotas.json` 里还没有该账号记录时（刚加号、刚重启），
> magpie 可能仍会选中已耗尽的账号并回 402；等 usage 刷新后自动恢复。
> 额度**按号算、不共享**。

## 装

```bash
magpie plugin add 'github:dg0bug-moon/magpie-marvis-suite'
```

装完登录。命令行：

```bash
magpie plugin login marvis
```

如果你此前装过 `@jixing475/magpie-marvis`、`try2223/magpie-marvis-2api` 或其它
注册同一个 `marvis` provider 的插件，请先用 `magpie plugin off '<旧插件名>'` 停用旧插件，
再安装/启用本仓库；两份同时启用会争用同一个 provider id。详细迁移步骤见
[docs/SOLUTION.md](./docs/SOLUTION.md)。

或图形界面：magpie 设置里 **供应商 → 添加 → Marvis（学习用途）**。三种登录方式：

- **QQ 登录** / **微信登录**：自动打开一个隔离浏览器窗口，授权完窗口自己关掉，不用复制任何东西
- **从本机 Marvis 导入**：装了 Marvis 客户端并且登录过的话，一条命令读出来
- **QQ / 微信登录（粘贴回调地址）**：magpie 跑在**没有浏览器、没有显示**的地方（NAS 容器、Linux 服务器、
  Docker/WSL）时用这条——授权页在你自己的浏览器里打开，登录完把地址栏那条
  `…marvis_oauth?login_type=…&code=…&state=…` 整条粘贴回 magpie 的输入框即可

## 设备指纹（2026-12-23 新规）

请求头 `Ual-Access-MarvisExt` 里要带 **uskey**（设备指纹）和 **qimei36** 两个值。
上游会校验它们必须按「本次请求」的上下文现算（bus_info：`marvisAgentTag` /
`marvisConversationID` / `marvisResponseID` / `marvisScene` / `model` / `nonce` /
`originOpenID`），且 `bus_info.model` 必须与请求体 `model` 一字不差。

2026-12-23 起上游还要求「qimei 刚申请就要用上」：同一枚自行申请的 `qimei36`
复用 1~2 次后就会返回 `4100404`。因此当前实现是：

1. **固定设备优先**：如果 `<magpie 配置目录>/marvis-qimei36.json` 配了 qimei36，
   每个请求都用它，`uskey` 仍按本次 bus_info 现签；
2. **否则每请求新申请**：随机单播 MAC → QIMEI 接口申请新 `qimei36` → 本地签 504 字符 `uskey`；
3. 显式配置 `MARVIS_USKEY_URL` 时，才把外部出票桥作为兜底。

固定配置示例（`~/.config/magpie/marvis-qimei36.json`，权限 0600）：

```json
{
  "qimei36": "0123456789abcdef0123456789abcdef0123",
  "byOpenid": {
    "<账号 openid>": "abcdef0123456789abcdef0123456789abcd"
  }
}
```

`byOpenid` 的账号级值优先于全局值；留空或文件不存在 = 每请求新申请。
旧的 `marvis-qimei-cache.json` 只为迁移与隐私测试保留，**不再参与请求指纹**。

官方客户端带出的固定 qimei36 通常更稳，但不要在多个账号间快速切换、也不要在多台机器共用；
一旦触发 `4100404`，先停手冷却，必要时清空固定值走每请求新申请。参考实现和接口见
[docs/uskey-service.md](./docs/uskey-service.md)。

## 每次请求现签 uskey

当前实现**每次请求都重新生成 nonce、bus_info，并用当次 qimei36 现场签 504 字符 uskey**；
如果配置了固定 qimei36，则 qimei 不变、uskey 仍每请求重签。早期“每账号固定一枚缓存
qimei”的方案已因 2026-12-23 上游新规废止。

## 4100404 风控保护

`src/marvis/risk-guard.mjs` 会把每个账号的 `4100404` 单独处理：

- 插件返回 **HTTP 400**（`risk_blocked`），避免 Magpie 把它当 429/5xx 做自动重试和换号放大；
- 当前账号进入本地冷却：**5 分钟起步，连续触发按 2 倍退避，最高 60 分钟**；
- 冷却期内的请求直接返回 `400 risk_cooling`，**一次上游请求都不发**；
- 冷却状态按账号摘要保存到 `$MAGPIE_CONFIG/marvis-risk/<account-hash>.json`，不连累其它独立账号；
- 成功请求会清除该账号的冷却状态并重置退避。

诊断命令：

```bash
node scripts/marvis-doctor.mjs
node scripts/marvis-doctor.mjs --network   # 解析 Marvis 域名并识别 fake-IP
node scripts/marvis-doctor.mjs --smoke     # 显式逐账号单次真实验证；遇风控立即停
```

方案细节、安装迁移和故障分流见 [docs/SOLUTION.md](./docs/SOLUTION.md)，
社区依据与限制见 [docs/RESEARCH.md](./docs/RESEARCH.md)。

## 多账号

```bash
magpie accounts add marvis        # 再登一个号
magpie accounts                   # ● 在岗  ○ 待命（前面的用完自动接管）
```

**没有 CLI 开关某个账号**：启用/禁用改 `~/.config/magpie/logins.json` 里那条记录的
`"on": true|false`，改完重启 magpie。

额度是**按号**算的（每号每天 1000 万计费 token），换号不共享。
设备指纹和 4100404 冷却也按账号隔离；但账号全都在同一风控窗口内时，仍应停止请求排查出口或上游策略。

## 已知边界

- **非官方**：Marvis 随时可能改协议。改了就提 issue。
- **不保证绕过风控**：独立指纹能降低“同设备多号”连坐概率，但上游可能按来源、出口或新策略拦截；
  2026-12-01 社区甚至有来源级拦截的报告。不要连续高频重试，恢复时间没有官方承诺。
- **并发不是插件单值**：插件的 `maxConcurrency` 是**每账号**并发（默认 2）；
  `magpie provider at-once marvis 4` 才决定 4 个账号同时接请求。若只看到第一个账号跑，
  先检查 `magpie provider at-once marvis` 是否仍是 `1`。
- **登录态 30 天**：`refresh` 会**成对轮换** token，旧的立刻失效。插件已经串行化了刷新
  （同账号同时只允许一次），但如果你在 Marvis 客户端里也登录同一个号，两边会互相打掉。
- **跨平台**：出票服务在 Linux 上可用纯 Python 实现（见上节，不需要 qemu）；「从本机 Marvis 导入」这条登录路仅在 Windows 可用。
- **固定 `qimei36` 不是永久通行证**：可以配置官方设备值或账号级覆盖，但不要在多个账号间快速
  切换、也不要跨机器共用；触发 `4100404` 后先冷却，必要时清空固定值改走每请求新申请。
- **`/v1/chat/completions` 不需要 UAL 签名**：那是 `/v3/*` 业务接口的事。把签名头加到模型
  网关上会从 `403 风控` 变成 `401 登录态过期`。
- **模型槽位与实际模型不总是一一对应**（实测，2026-12-07 免费号）：
  - `deepseek-v4.1-flash-1017` / `hy4-flash` / `HY-Vision-2.0-instruct` 正常
    （`hy4-flash` 的槽位内部名叫 `hy3`，上游回的 model 就是 `hy4-flash`，这是真实情况）
  - `claude-sonnet-4-6` / `claude-opus-4-6` / `gpt-5.4` 在免费号上回
    `4130001 无效模型id`，插件翻成 `404 model_unavailable`，magpie 会搁置该模型；
      有权限的套餐应该能用，但本仓库没有验证过
- **响应体里的 `"model":"default"` 会被改写成请求的模型名**：上游只对「按默认路由答」的请求
  回这个占位符，宿主拿它和请求名一比会误报「被换了模型」。插件只替换这一种字面量，
  其他模型名一律原样透传（不掩盖真实信号）。

出票服务怎么搭（含 Windows 直连 native/、Linux 纯 Python、qimei36 怎么取或自动生成）：
见 [docs/install.md](./docs/install.md)（装插件 → 配出票 → 登录 → 验证的完整流程）与
[docs/uskey-service.md](./docs/uskey-service.md)（出票服务接口与三条落地路径），
仓库里带了一份可直接用的参考实现 `examples/uskey-service/`。

## 模型命名：入口名 vs 真实实例名

上游给同一个模型准备了几个名字，**只有一部分能当 `model` 传**。2026-12-07 实测：

| 对外显示名（本插件） | 插件发给上游的 `model` | 上游返回的真实模型 |
|---|---|---|
| `deepseek-v4.1-flash-1017` | `deepseek-v4.1-flash-external` | `deepseek-v4-1-flash-261017` |
| `deepseek-v4.1-flash-1017-antidowngrade` | `deepseek-v4-pro-external` | `deepseek-v4-1-flash-261017` |
| `deepseek-v4-flash-ga-260731` | `hy3-preview-agent` | `deepseek-v4-flash-ga-260731` |
| `hy4-flash` | `hy3-preview-agent-real` | `hy4-flash` |
| `HY-Vision-2.0-instruct` | `hunyuan-turbos-vision` | `HY-Vision-2.0-instruct` |

**不能当 `model` 传的**（400 `4130001 无效模型id`）：
`deepseek-v4-1-flash-261017`（连字符版只是展示名）、`deepseek-v4-flash-ga-260731`、
`claude-sonnet-4-6`、`claude-opus-4-6`。

**`hy4-flash` 就是 `hy3` 槽位的真实模型** —— 上游这个槽位叫 hy3，背后跑的是 hy4-flash。
旧名 `hy3` / `deepseek-v4-1-flash-261017` 仍可写，插件会归一，不会 400。

三条要点：

1. **带连字符的 `deepseek-v4-1-flash-261017` 只是展示名**，拿去当 `model` 会 400。
   可传的是**带点号的** `deepseek-v4.1-flash-external`。
2. **`main-auto` 是入口路由**，它只回 `"default"` —— 光看响应看不出实际跑的是什么。
3. **`bus_info` 里的 `model` 必须和请求体的 `model` 一字不差**，否则 403 `4100404`。
   插件已经保证这一点；手工拼请求的人容易踩。

本插件 0.2.71 起把主槽位从 `main-auto` 换成 `deepseek-v4.1-flash-external`：
返回体天然就是真实模型名，不再需要改写 `"default"`，也不会再有 swapped 误报。
老配置里写 `marvis/main-auto` 的会自动归一到新槽位。

## 首行改写与指纹选项（供应商卡片里的开关）

被上游内容过滤拦下（403 `非法请求`）时，处理的是 system 提示词的**第一行**。
开关就在 **Marvis 的供应商编辑器**里（和账号、路由、模型同一张卡，标题「插件选项 / Plugin options」）：

| 开关 | 默认 | 打开后 |
| --- | --- | --- |
| 被上游拒绝时改写首行 / `first_line_fallback` | **开** | 被 403 拦下的请求，把 system 首行换成**你自己写的那句**重试一次；正常请求一个字节都不改 |
| 每个请求都改写首行 / `first_line_always` | 关 | 每个请求都把首行换成你自己那句（开了会先弹一次确认） |
| 每请求新 QIMEI36 / `qimei_fresh` | 关 | 忽略 `marvis-qimei36.json` 的固定值，每个请求都申请新 qimei36；可能增加风控风险，默认不建议开启 |

两个都关 = 一个字节都不改，403 原样报错。

**首行只能你自己写**（2026-11-17 起不再做「已知客户端身份句 → 等价句」的自动改写）：
上游拦的是首行里的身份词对，而这套黑名单一直在长 —— 我们能猜到的等价句，过几天也会被加进去，
跟着猜只是军备竞赛。所以插件只做一件事：把**你写的那句**写进请求。

写在哪：设置 → 插件 → Marvis 那一行的「选项」框（值必须是一个 JSON 对象）

```json
{ "提示词首行替换": "You are Marvis, an AI assistant for learning and research." }
```

- 引号里那句就是会被写进 system 首行的文本；留空或删掉 = 内置兜底句
- 别写任何 agent 产品名（那正是被拦的东西）
- 老版本的形状仍然读：`{ "text": "…" }`、`{ "firstLine": { "text": "…" } }`，不用手动迁移

换掉的只是 system 消息的**第一行**，第二行起原样。

> 开关是 magpie 自己的扩展点（`auth.options`，#2038）：点一下立刻保存，插件下一个请求就读到，**不用重启**。

自定义首行那句除了 JSON，还有一个**输入框**（`magpie.panels` 面板）。⚠ 面板清单是窗口启动时拉的：
用命令行更新插件后要按 **Ctrl+R** 或关掉窗口重开，输入框才会出现；开关不受影响。

> 两个开关都带 `placement: "top"`，所以画在**账号下面、路由上面**（magpie #5269）。
> 面板（输入框）没有位置字段，只能追加在编辑器末尾；想让它也置顶需要 magpie 上游支持。

## 你的号被降级了没有？跑一条命令

auto 家族（`main-auto` / `file-auto` / `computer-auto` / `browser-auto`）在服务端是**按账号**改路由的：
同一个槽位，A 号可能服务 `deepseek-v4-1-flash-261017`，B 号被换到某个**旧快照**。

⚠ **旧快照的名字不固定** —— 已知出现过 `deepseek-v4-flash-ga-260731`（issue #13）、
`deepseek-v4-flash-202605`（issue #43）。所以别记名字、也别信槽位名，
**只认响应体里的 `model` 字段**：

```bash
node scripts/probe-served-model.mjs          # 每个账号 × main-auto / 防降级槽位，各打一次
node scripts/probe-served-model.mjs --json   # 机器可读；退出码 2 = 有号被路由到别的快照
```

它绕开 magpie、直接用插件自己的 `llmHeaders()` 打上游（供应商关着也能跑），只读本机账号文件、不改任何配置。

被降级了怎么办：**换 `deepseek-v4-pro-external`（卡片上的 `deepseek-v4-1-flash-261017-antidowngrade`）** ——
那条是固定映射，不受账号级改路由影响。名字里的 `-antidowngrade` 只是显示后缀，上游回的仍是 `261017`。

## 开发

```bash
node scripts/check.mjs      # 合规检查（退出码非 0 就是不合规）
node --test                 # 语义测试
node scripts/marvis-doctor.mjs  # 本机只读诊断（--network / --smoke 可选）
node tests/e2e-live.mjs     # 真实网关端到端（需要有效登录态）
```

## 许可

MIT。详见 [LICENSE](./LICENSE)；完整来源、改动、提交号与许可见
[NOTICE.md](./NOTICE.md)、[THIRD-PARTY.md](./THIRD-PARTY.md) 和 [LICENSES/](./LICENSES/README.md)。
