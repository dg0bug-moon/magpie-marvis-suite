# 隐私、脱敏与数据流说明

> **学习用途声明：本项目仅供学习、协议研究与个人技术验证，禁止商业使用、转售、共享账号或用于规避平台规则。**
>
> 状态日期：2026-12-16。插件自身**没有遥测、统计、崩溃上报、广告或作者服务器**；
> 不会向本项目仓库、作者或任何分析平台上传个人数据。
> 但你主动使用 Marvis 功能时，必要的请求仍会发送给所连接的上游服务（见下表）。

## 1. 插件会发出哪些网络请求

| 场景 | 目标 | 发送内容 | 触发条件 |
|---|---|---|---|
| 对话/补全 | `https://yybadaccess.3g.qq.com/v1/chat/completions` | 你的对话消息、模型名、登录令牌、`openid`、`guid`、`qimei36`、`uskey` 等协议必需字段 | 你通过 Magpie 发起 Marvis 请求时 |
| 业务接口 | `https://yybadaccess.3g.qq.com/v3/*`（钱包、资料、续期） | 登录态、账号标识与业务所需字段 | 读取额度、刷新令牌等正常使用 |
| OAuth 登录 | `open.weixin.qq.com` / `graph.qq.com` / `yybadaccess.3g.qq.com` | 授权码、`state`、`guid` 等登录必需字段 | 仅在用户主动登录时由浏览器发起 |
| QIMEI 设备申请 | `https://snowflake.qq.com/ola/v2`（配置在 `src/marvis/qimei-default.json`） | 随机单播 MAC 与合成设备资料；上游返回 `qimei36` | 未配置固定 qimei36 时，每个请求现申请一次 |
| 可选出票桥 | `MARVIS_USKEY_URL` 显式配置的地址 | `bus_info`、`guid` | **仅当用户显式设置 `MARVIS_USKEY_URL`**；默认不请求 localhost 出票桥 |
| 远程图片归一化 | 消息中用户自己提供的图片 URL | 下载图片以转为 data URI；下载请求不携带 Marvis 鉴权头，并做 SSRF 校验 | 仅当消息含远程图片 URL |
| 诊断脚本 | `http://127.0.0.1:3425`（可用 `--gateway` 改） | 本地只读账号/模型查询；`--smoke` 时发送固定文本 `只回复 OK` | 用户运行 `scripts/marvis-doctor.mjs` 时 |
| 网络诊断 | `yybadaccess.3g.qq.com` DNS 解析 | 仅域名解析，不请求公网 IP 查询接口 | 用户运行 `--network` 时 |

插件本身不包含远程日志、埋点、广告、远程配置或自动更新上报。外部出票桥、Clash/Magpie 宿主、
系统代理以及 Marvis 上游自身的日志和隐私行为不由本仓库控制。

仅在开发者手动运行维护脚本时：`scripts/check-magpie-stable.mjs` 会请求
`https://usemagpie.ai/api/latest` 检查版本，`scripts/release.mjs` 会按需访问 GitHub API；
它们不会读取或上传用户账号、对话或缓存文件。插件运行时不会运行这些脚本。

## 2. 本机保存的数据

- **固定 qimei36 配置**：`${MAGPIE_CONFIG:-~/.config/magpie}/marvis-qimei36.json`
  - 可保存全局 `qimei36` 与 `byOpenid` 账号级覆盖，文件权限 `0600`；
  - 留空或不存在时，插件每个请求现申请新 qimei36，不落盘缓存设备。
- **旧 qimei 缓存（仅迁移兼容）**：`${MAGPIE_CONFIG:-~/.config/magpie}/marvis-qimei-cache.json`
  - 新格式的键为 `sha256:<openid 摘要>`，不保存明文 `openid`；
  - 0.3.3 起不再参与请求指纹，只保留旧缓存迁移与隐私回归测试。
- **风控冷却**：`${MAGPIE_CONFIG:-~/.config/magpie}/marvis-risk/<账号摘要>.json`
  - 每个账号独立文件，只保存摘要键、冷却时间和计数，不保存明文 openid；
  - 文件权限 `0600`。
- **钱包错误日志**：`~/.cache/magpie/marvis-wallet-error.json`
  - 仅记录时间与错误消息片段，用于诊断；不记录请求令牌或对话正文。
- **Magpie 宿主数据**：`plugin-auth.json`、`logins.json`、`providers.json` 等由 Magpie 管理，
  包含登录凭据，**不在本仓库中**且禁止提交。
- **可选出票桥示例**：若你主动部署 `examples/uskey-service/`，本地状态 `qimei-devices.json`
  保存设备分配，默认端口只监听 `127.0.0.1`；0.3.1 起账号键改为摘要，日志和 `/devices`
  仅输出不可逆摘要。该文件已加入 `.gitignore`。
- **插件日志**：不记录请求正文、token、cookie、openid 或 qimei36；错误只输出到本机
  stderr/stdout 或 Magpie 自己的日志。
- 单元测试运行在 `NODE_TEST_CONTEXT` 下时，默认不读取或写入真实的
  `~/.config/magpie/marvis-qimei-cache.json`；隐私测试使用临时目录隔离。

## 3. 仓库脱敏与静态审查

开源仓库中不应出现任何真实用户数据。当前仓库的脱敏规则与核查结果：

- 不包含真实账号昵称、手机号、邮箱、`openid`、`guid`、`qimei36`、`uskey`、token、cookie、
  真实对话或本机绝对路径；
- `CHANGELOG.md`、`README.md`、`docs/` 中的历史示例设备值与账号前缀已替换为明显的占位符
  或固定合成值；
- 测试只使用合成 `openid`/GUID/token/设备值；真实端到端测试仅在用户显式设置
  `MARVIS_TOKEN` 等环境变量时运行，凭据不落在仓库中；
- `.gitignore` 排除了 `.env`、`plugin-auth.json`、`plugin-providers.json`、
  `providers.json`、`logins.json`、`marvis-qimei36.json`、`marvis-qimei-cache.json`、`qimei-devices.json`、
  `marvis-risk/`、`config.json`、`native/`、`*.pem`、`*.key` 等运行态文件；
- 仓库中保留的以下字符串**不是个人数据**：
  - 上游协议公开常量/应用标识（如 OAuth appid、客户端 UA、QIMEI 公钥与协议配置）；
  - Windows 客户端路径/注册表键名里的 `Tencent\...`（为了定位官方客户端所必需）；
  - 开源许可证与署名所需的公开项目名、GitHub 仓库地址和版权人名称。
- `.gitleaks.toml` 的 allowlist 仅覆盖上述三处公开的 Marvis 协议常量文件
  （`src/context.mjs`、`src/marvis/qimei-default.json`、
  `examples/uskey-service/qimei_default.json`），不是用户凭据；其余文件仍按默认规则扫描。

**提交前检查建议**：

```bash
# 不应发现本机绝对路径、真实 token/cookie 或运行态缓存
git grep -nE '/Users/|/Volumes/|plugin-auth\.json|marvis-qimei-cache\.json' -- ':!docs/PRIVACY.md' || true

# 核心离线测试（含隐私缓存脱敏测试；不访问真实上游）
node --test

# 密钥/凭据静态扫描（当前仓库应输出 no leaks found）
gitleaks detect --no-git --source . --config .gitleaks.toml --redact
```

## 4. 删除本机数据

```bash
# 查看当前插件状态
magpie plugin list

# 可选：停用插件后删除本插件的本地配置/冷却（不会删除 Magpie 的账号登录文件）
rm -f "${MAGPIE_CONFIG:-$HOME/.config/magpie}/marvis-qimei36.json"
rm -f "${MAGPIE_CONFIG:-$HOME/.config/magpie}/marvis-qimei-cache.json"
rm -rf "${MAGPIE_CONFIG:-$HOME/.config/magpie}/marvis-risk"
```

删除固定 `qimei36` 后，插件会在下一次请求现申请一枚新值；这不会上传任何
历史对话或账号列表，只会执行正常的 QIMEI 设备申请。若怀疑凭据泄露，请到上游
客户端退出/撤销登录并重新登录；不要只依赖删除本地缓存。

## 5. 边界

- “不上传个人数据”指**本插件不向作者、GitHub、分析/统计服务或其它无关第三方上传**；
  为了让 Marvis 模型回答你的问题，模型网关和 QIMEI 接口会收到完成服务所必需的请求字段，
  这是连接上游服务不可避免的行为。
- Magpie 宿主、Clash/TUN、终端历史、系统备份、崩溃转储或你启用的其它插件可能各自保存数据，
  请分别按其隐私设置处理。
- 本项目是非官方学习研究项目，不承诺任何上游服务端的日志保留期限或隐私政策。
