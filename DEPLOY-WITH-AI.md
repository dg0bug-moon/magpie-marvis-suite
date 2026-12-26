# 丢给 AI 的部署说明

> **学习用途声明：本项目仅供学习、协议研究与个人技术验证，禁止商业使用、转售、共享账号或用于规避平台规则。**

> 把这份文件连同仓库地址（或压缩包）一起给 AI，它就能把插件装好。
> 人类读者请看 [README](./README.md)。

---

## 你要做的事

把 `github:dg0bug-moon/magpie-marvis-suite`（或对应的本地压缩包）装进用户已有的 magpie，然后引导用户登录。

**前提**：magpie 已经装好并在运行。如果 `magpie --version` 报错，先停下来告诉用户「需要先装 magpie」，不要自己去装。

---

## 步骤

### 第一步：确认环境

执行并检查输出：

```bash
magpie --version
```

- 能出版本号 → 继续
- 命令不存在 / 报错 → 停下，告诉用户需要先装 magpie

### 第二步：解压并安装

```bash
magpie plugin list
# 如果已有注册 marvis provider 的其它插件，先停用它
magpie plugin off '<旧插件名>'
magpie plugin add 'github:dg0bug-moon/magpie-marvis-suite'
```

判断成功：命令退出码为 0，没有 `exports no opencode plugin function` 这类报错。

**不要用 .tgz 装**，那个格式会报错。

### 第三步：引导用户登录

执行：

```bash
magpie plugin login marvis
```

这一步**必须由用户本人操作**，你不能代替：

- 如果用户在**有图形界面的电脑**上：会弹出浏览器窗口，让用户扫码
- 如果用户是**服务器 / NAS / 容器**：命令会给一个链接，让用户在自己的浏览器打开

服务器场景要告诉用户的原话：

> 浏览器打开这个链接 → 手机号 + 滑块 + 验证码 → 跳转到 127.0.0.1 打不开是正常的 → 把地址栏整条复制粘贴回来

**这一步不能跳过**。没登录的话后面所有验证都会失败。

### 第四步：验证

```bash
magpie accounts
```

期望看到类似：

```
● marvis  账号1   令牌用量 27% (7,325,629 / 10,000,000)
```

判断标准：

- 有 `marvis` 这一行 → 装好了
- 显示额度数字 → 出票正常（额度是问上游拿的，拿得到说明凭证有效）
- 显示 `令牌用量 0%` → 也正常，新号还没用

### 第五步：跑一次真实对话

```bash
curl -s http://127.0.0.1:3425/v1/chat/completions \
  -H "Authorization: Bearer <用户的网关密钥>" \
  -H "Content-Type: application/json" \
  -d '{"model":"marvis/deepseek-v4.1-flash-1017","messages":[{"role":"user","content":"说一个字"}],"max_tokens":5}'
```

- 返回 200 且带 `choices` → 全通了
- 返回 402 或 429 → 额度问题，不是安装问题
- 返回 403 带 `4100404` → 出票异常，看下面的排错

---

## 出票说明（不要自己做多余配置）

**这个版本不需要配出票。** 插件内建了纯 JS 实现，装完直接能用。

不要做这些事：

- 不要去装 python
- 不要起额外的出票服务
- 不要设 `MARVIS_USKEY_URL` 环境变量
- 不要去拷 `qimei.dll` 之类的文件

默认每个请求会现申请新 qimei36（约 600ms）；配置固定 `marvis-qimei36.json` 后只做本地签名。

---

## 排错

**`magpie plugin add` 报错**

检查解压出来的目录里有没有 `index.mjs` 和 `package.json`。没有的话说明解压不完整，重新解压。

**`magpie accounts` 里没有 marvis**

插件没装上，或者 magpie 需要重启：

```bash
magpie plugin list
```

看 marvis 在不在列表里。不在就重新执行 `magpie plugin add`。

**登录后额度显示 `未知` 或读取失败**

出票链路异常。检查：

```bash
# 插件是否加载成功
magpie plugin list

# 有没有相关报错
journalctl -u magpie -n 50 --no-pager | grep -i "marvis\|qimei"
```

**对话返回 403，内容是 `4100404`**

这是上游风控。先停止请求，不要让宿主自动换号重试。依次确认：

1. 是否只启用了一套注册 `marvis` provider 的插件（`magpie plugin list`）
2. 账号池是否允许并发（4 个账号用 `magpie provider at-once marvis 4`，账号更多用 `default`/`off`）
3. 在仓库目录运行 `node scripts/marvis-doctor.mjs`，查看冷却账号和固定 qimei 配置
4. 插件会按账号写入 5 分钟起步的本地冷却；冷却期内不要继续试
5. 若多个独立账号同时风控，先停下来检查出口 IP / 代理 / Clash 和上游变化

**对话返回 404，说模型不存在**

模型名要带前缀。正确写法是 `marvis/deepseek-v4.1-flash-1017`，不是 `deepseek-v4.1-flash-1017`。

---

## 不要做的事

- 不要修改 `src/` 下的任何文件
- 不要改 `package.json` 的版本号
- 不要把 `plugin-auth.json` 里的令牌打印出来或发给别人
- 不要为了"让它更快"去调高并发或配置不按 `originOpenID` 隔离的外部出票桥

---

## 完成后告诉用户

一句话就够：

> 装好了，模型名是 `marvis/deepseek-v4.1-flash-1017`，一个号每天 1000 万计费额度，额度用完会自动换下一个号。
