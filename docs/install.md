# 在已有的 magpie 上装这个插件

> **学习用途声明：本项目仅供学习、协议研究与个人技术验证，禁止商业使用、转售、共享账号或用于规避平台规则。**

> 前提：**magpie 已经装好并在跑**（`magpie --version` 能出版本）。
> 下面只讲这个插件本身：装、登录、验证。
> 数据流、脱敏与本地缓存说明见 [PRIVACY.md](./PRIVACY.md)。

---

## 0. 这个插件缺什么、需要你补什么

```
插件本体        装上去就有（额度、模型列表、对外模型、首行改写都在里面）
登录态          你自己 QQ/微信 登录一次（30 天，自动续）
出票            内建，不需要配（0.2.85 起）
qimei36         默认每请求新申请；也可在 marvis-qimei36.json 固定（0.3.3 起）
```

搞定后：额度可见、模型可选、对话能通、每日额度 1000 万计费 token。

**出票不需要你做任何事。** 插件里有一份纯 JS 实现，装完直接用。
第一次对话会慢一点（约 600ms 申请设备指纹），之后都是毫秒级。

---

## 1. 装插件

```bash
# ① 直接安装本仓库
magpie plugin add 'github:dg0bug-moon/magpie-marvis-suite'

# 如果之前装过其它注册 marvis provider 的插件，先停用它：
magpie plugin list
magpie plugin off '<旧插件名>'
```

> ⚠ 别用 `.tgz`：`magpie plugin add xxx.tgz` 会报
> `exports no OpenCode plugin function`，它把压缩包当 JS 读了。

```bash
magpie plugin list
# magpie-marvis-suite  on
#   marvis (Marvis（学习用途）, 5 models)  not signed in
```

安装后建议确认并发和模型：

```bash
magpie provider at-once marvis 4
magpie provider account-concurrency marvis
magpie provider models marvis +deepseek-v4.1-flash-1017 +deepseek-v4.1-flash-1017-antidowngrade
```

---

## 2. 出票（不需要配置）

**插件内建了纯 JS 实现，装完直接用。** 不需要 python、不需要 curl、不需要 dll、
不需要任何环境变量。

默认每请求会现申请新 qimei36（约 600ms）并现签 uskey；如果配置了固定
`marvis-qimei36.json`，则每次请求只做本地 uskey 签名（约 1ms）。

### 可选：让 Windows 客户端替你出票

如果这台机器装了 Marvis 客户端，可以把它的 4 个文件放进插件目录的 `native/`，
插件会优先用它们（比内置实现更快，且用的是真实设备）：

```powershell
mkdir <插件目录>\native
copy "C:\Program Files\Tencent\Marvis\Application\<版本>\win32-native\*" <插件目录>\native\
```

需要的 4 个文件：`beacon_napi.node`、`beacon_wrapper.dll`、`beacon_sdk.dll`、`qimei.dll`。

**不拷也没关系**，内置实现一样能跑。

### 可选：自建出票桥

如果你有多台机器共用一个账号池，可以起一个出票服务统一分配设备。
接口和实现见 [uskey-service.md](./uskey-service.md)，参考实现在
`examples/uskey-service/`。

```bash
python3 examples/uskey-service/uskey_service.py     # 只听 127.0.0.1:4617
```

然后告诉 magpie 去哪儿要票：

```bash
systemctl edit magpie
# [Service]
# Environment=MARVIS_USKEY_URL=http://127.0.0.1:4617/uskey
systemctl daemon-reload && systemctl restart magpie
```

**只有显式配置了这个变量插件才会问它**，没配就走内置实现。

---

## 3. 设备指纹（2026-12-23 新规）

**默认不需要你准备。** 2026-12-23 起上游要求 qimei「刚申请就要用上」：
同一枚自行申请的 qimei 复用 1~2 次就会返回 4100404。当前实现默认：

```
每次请求 → 随机单播 MAC → QIMEI 接口 → 新 qimei36 → 本地签 504 字符 uskey
```

如果你有一份官方 Marvis 客户端的 `qimei36`，可以把它写进
`~/.config/magpie/marvis-qimei36.json` 固定使用：

```json
{
  "qimei36": "0123456789abcdef0123456789abcdef0123",
  "byOpenid": {
    "<账号 openid>": "abcdef0123456789abcdef0123456789abcd"
  }
}
```

账号级 `byOpenid` 优先于全局值；文件留空或不存在则走每请求新申请。
供应商卡片里的 `qimei_fresh` 开关可以强制忽略固定值。
不要在多个账号间快速切换同一枚固定 qimei，也不要跨机器共用。
删掉那个号后真机值闲置，该号加回来会自动恢复。

> **红线**：同一台真机设备不要同时挂太多号 ——
> 表现是「刚还能用，突然所有请求 403 4100404」。

---

## 4. 登录

```bash
magpie plugin login marvis
```

```
1. Marvis 账号（浏览器登录）      ← 本机有桌面，自动开浏览器
2. Marvis 账号（粘贴回调地址）    ← 服务器 / 容器 / 无显示环境
3. 从本机 Marvis 导入（需已安装）  ← 仅 Windows
```

选 **2** 时它打印一条 `https://…/portal#/login?...`：

```
① 任意浏览器打开（手机也行），手机号 + 滑块 + 验证码登录
② 跳转到 http://127.0.0.1:<port>/auth/callback?code=…&state=…（打不开，正常）
③ 把地址栏整条 URL 粘回 magpie
```

> 登录页只有手机号，没有邮箱/密码入口。

成功后：

```bash
magpie accounts
# ● marvis  账号1  令牌用量 24% (2,434,217 / 10,000,000)  ↻13h
```

---

## 5. 验证

```bash
magpie quota                # 额度
magpie plugin list          # 已暴露模型 + signed in
node scripts/marvis-doctor.mjs
node scripts/marvis-doctor.mjs --network
# 显式验证每个启用账号各一次；遇风控会立即停止
node scripts/marvis-doctor.mjs --smoke
```

打一发（端口和 key 换成你自己的）：

```bash
curl -s http://127.0.0.1:3424/v1/chat/completions \
  -H "Authorization: Bearer <magpie key>" \
  -H "Content-Type: application/json" \
  -d '{"model":"marvis/deepseek-v4.1-flash-1017",
       "messages":[{"role":"user","content":"hi"}],"max_tokens":16}'
```

**5 个对外模型**（0.2.70 起 Claude/GPT 槽位已在免费号上屏蔽）：

```
deepseek-v4.1-flash-1017                1M   主力
deepseek-v4.1-flash-1017-antidowngrade  1M   防降级通道（账号被改路由时用它）
deepseek-v4-flash-ga-260731             1M   旧快照
hy4-flash                               1M   槽位内部名叫 hy3
HY-Vision-2.0-instruct                  32K  唯一能识图
```

旧名 `deepseek-v4-1-flash-261017`（连字符）和 `hy3` 仍可写，插件会自动归一，
不会 400 —— 但它们不是上游合法的 `model` 值，手工拼请求时别直接用。

---

## 6. 接进路由组（可选）

```bash
# 面板 → 路由组 → 把 marvis/<模型> 加进去
magpie web                     # 打开面板
```

多账号：`magpie accounts add marvis` 再登一个。
启用/禁用某个账号没有 CLI，改 `~/.config/magpie/logins.json` 里那条的 `"on"`，重启 magpie 生效。

---

## 7. 日常维护

| 事项 | 说明 |
|---|---|
| 令牌 30 天 | `refresh` 成对轮换，旧 token 立刻失效。**同一账号只能一处持有**，两处会互相顶掉 |
| 额度 | 每号每天 1000 万**计费** token；缓存读取不计费，输入输出各五折 |
| 设备指纹 | 默认每请求现申请 `qimei36`；可在 `marvis-qimei36.json` 固定全局/账号级值 |
| uskey | 每次请求按当前 `bus_info` 现签，不复用 |
| 4100404 | 插件返回不可重试 400，当前账号进入 5→60 分钟本地冷却；其它账号独立 |
| 上游变更 | 协议或风控策略一变就可能 403 4100404；先停手，再用 doctor 检查 |

---

## 故障对照

| 现象 | 先查 |
|---|---|
| 单账号 `400 risk_blocked` / `4100404` | 当前账号进入本地冷却；停手等待，用 `node scripts/marvis-doctor.mjs` 看冷却数 |
| 单账号 `400 risk_cooling` | 本地冷却拦截，没有向上游发请求；等冷却到期 |
| 多个独立账号同时 `4100404` | 不要继续换号重试；检查出口/Clash、网络来源或上游策略，见 [CLASH.md](./CLASH.md) |
| 时好时坏 | 是否在多个账号间快速切换同一枚固定 `qimei36`，或多台机器同时用同一账号/指纹 |
| `invalid_api_key` | `plugin-auth.json` 里有同名的旧条目，删掉多余的再重启 |
| 401 `登录态过期` | 别给 `/v1/chat/completions` 加 UAL 签名，那是 `/v3/*` 的事 |
| `exports no OpenCode plugin function` | 用 `.tgz` 装了，换 zip 解开的目录 |
| `sign-in gave no key` | 插件 authorize 没返回 `key`；本仓库已修，别自行改 |
| `502 context_overflow` | **正常**：上游拒收这一发，插件已交给宿主换下一个 provider |
| `400 max input token error` | 上游输入上限；插件的 0.2.67 起会翻成 502 并降级。若每个请求都 400，说明对话确实超长 |
