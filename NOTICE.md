# NOTICE

本仓库是社区开源项目的整合增强分支，**不是 Marvis 原厂或 Magpie 官方插件**，也未获得它们背书。
**本项目仅供学习、协议研究与个人技术验证，禁止商业使用、转售、共享账号或用于规避平台规则。**
下面逐项说明代码基线、引用的实现、借鉴的设计，以及对应的许可证正文位置。
许可证原文统一保存在 [`LICENSES/`](./LICENSES/README.md)。

## 1. 直接代码基线与改动

### try2223/magpie-marvis-2api

- 仓库：https://github.com/try2223/magpie-marvis-2api
- 版本：`0.2.98`
- 提交：`04da5db9069283562d0f988fca2bde957faa17d4`（2026-12-16）
- 许可：MIT；原文见 [`LICENSES/try2223-magpie-marvis-2api.txt`](./LICENSES/try2223-magpie-marvis-2api.txt)
- 使用范围：本仓库以该提交的整个插件实现为起点，包括 `index.mjs`、
  `src/hooks/*`、`src/marvis/*`、`panel/`、`scripts/`、`tests/` 与文档。
- 本仓库修改（见 `CHANGELOG.md` 的 `0.3.0`）：
  - 新增按账号持久化的 4100404 风控冷却 `src/marvis/risk-guard.mjs`；
  - 把 4100404 从可重试的 429 改为不可重试的 400，并增加冷却期本地拒绝；
  - 每个账号默认并发设为 2；账号池并发由 Magpie 的 `provider at-once` 独立控制；
  - 新增 `scripts/marvis-doctor.mjs` 和完整方案/研究/Clash 文档；
  - 将包名改为 `magpie-marvis-suite`，并补全本 NOTICE、THIRD-PARTY 与许可证文本。

### MYCF711/magpie-marvis

- 仓库：https://github.com/MYCF711/magpie-marvis
- 参考快照：`8face4d4336155f699528e178b42da6d4703c065`
- 许可：MIT；原文见 [`LICENSES/MYCF711-magpie-marvis.txt`](./LICENSES/MYCF711-magpie-marvis.txt)
- 关系：`try2223/magpie-marvis-2api` 的 README 明确说明其基于本仓库 `0.2.57`
  修复而来。本仓库通过 `try2223` 基线继承了其插件结构、模型归一、错误分流、
  `uskey` 现签修复与测试思想。此处列的是 2026-12-16 获取许可证时的仓库快照提交。

## 2. 设备指纹实现

### xiaofan6ya/MiraiHub

- 仓库：https://github.com/xiaofan6ya/MiraiHub
- 参考快照：`76425e271d018499abf93bae5fe3db66dde9a6c5`
- 许可：MIT
- 许可证版权行：Copyright (c) 2026 HanHan666666；Copyright (c) 2026 Chris
- 原文：[`LICENSES/xiaofan6ya-MiraiHub.txt`](./LICENSES/xiaofan6ya-MiraiHub.txt)
- 使用范围：
  - Python 参考文件：`examples/uskey-service/uskey_local.py`、
    `examples/uskey-service/qimei_pkg/`、`examples/uskey-service/qimei_default.json`
    对应 MiraiHub 的 `admin/platform/marvis/core/uskey_local.py` 与 `qimei_*.py`；
  - JS 衍生实现：`src/marvis/local-uskey.mjs`、`qimei-wire.mjs`、`qimei-sign.mjs`、
    `qimei-packet.mjs`、`qimei-protocol.mjs`、`qimei-client.mjs`、`qimei-default.json`。
- 说明：逐函数移植关系、验证方式与原始来源表见 [`THIRD-PARTY.md`](./THIRD-PARTY.md)。

## 3. 风控退避设计参考

### jixing475/magpie-marvis

- 仓库：https://github.com/jixing475/magpie-marvis
- 版本：`0.3.3`
- 参考快照：`ac0d3a6449135d742d2cf3c80174dcc54817ac27`
- 许可：MIT；原文见 [`LICENSES/jixing475-magpie-marvis.txt`](./LICENSES/jixing475-magpie-marvis.txt)
- 借鉴内容：社区对 4100404 的处理原则——**不可重试的 400 + 本地冷却**，
  以及把错误码/提示从“重试即可”纠正为“停手观察”。
- 本仓库改动：没有复制其实现。`src/marvis/risk-guard.mjs` 独立实现为：
  按 `openid` 的 SHA-256 摘要分别落盘、5 分钟起步指数退避至 60 分钟、
  冷却期内零上游请求、成功请求清除状态。

## 4. Magpie 宿主接口与行为参考

### yetone/magpie

- 仓库：https://github.com/yetone/magpie
- 参考快照：`be19a35f0b14540c116bbaafa5278122fe064a53`
- 许可：MIT；原文见 [`LICENSES/yetone-magpie.txt`](./LICENSES/yetone-magpie.txt)
- 使用范围（只参考接口与行为，未复制 Go 源码）：
  - 单次请求固定账号头 `X-Magpie-Account` 与 `/v1/magpie/accounts`；
  - 官方关于“不会为账号伪造设备指纹”的说明（`yetone/magpie#2137` 评论）；
  - `internal/gateway/fallback.go` 中 429 会触发原地重试/换号而 400 不会的语义，
    用于确定 4100404 必须映射为不可重试的 400。

## 5. 继承自基线的工程模式来源

以下条目来自 `try2223/magpie-marvis-2api` 的原有 NOTICE，本仓库继续保留其归属说明。
这些模式不是本仓库新增的复制，具体对应文件仍保留在基线代码中。

### magpie-community/plugins

- 仓库：https://github.com/magpie-community/plugins
- 参考快照：`29812460fe11b9988ee32d4d8d744907ab271f2d`
- 许可：MIT；原文见 [`LICENSES/magpie-community-plugins.txt`](./LICENSES/magpie-community-plugins.txt)
- 上游 NOTICE 记录的版权：Copyright (c) 2026 magpie-community contributors；
  `packages/codearts` 包内另列 Copyright (c) 2026 yuweihao17 / Sakura-Natsu；
  `packages/zen-free` 包内另列 Copyright (c) 2026 xiaozhou26。
- 继承的参考思路：
  - `packages/codearts`：SSE 折叠、tool_calls 合并、200 内嵌错误窥探与并发闸思路；
  - `packages/zen-free`：Chat accumulator、tool response 帧解析、UTF-8/BOM 处理与大小上限；
  - `packages/raccoon`：loopback OAuth 的 state/Host 校验、单次回调、CSP、refresh 单飞；
  - `packages/workbuddy`：refresh 单飞/短回放结构。

### MYCF711 的其他 MIT 插件

- `magpie-magicrew-auth` — https://github.com/MYCF711/magpie-magicrew-auth
  - 模型上下文递归索引/TTL 缓存、工具 schema 兼容改写、按身份并发去重；
- `magpie-officeace` — https://github.com/MYCF711/magpie-officeace
  - refresh 单飞结构；
- `magpie-trustoken-auth` — https://github.com/MYCF711/magpie-trustoken-auth
  - OAuth PKCE S256 与 loopback 回调结构；
- `magpie-loomy-auth` — https://github.com/MYCF711/magpie-loomy-auth
  - 入口唯一函数导出与插件挂载测试结构。

### MYCF711/magpie-plugin-scaffold

- 仓库：https://github.com/MYCF711/magpie-plugin-scaffold
- 参考快照：`e8526df0cf24f47b3ef6fc1c1db68191a812cd57`
- 许可：MIT；原文见
  [`LICENSES/MYCF711-magpie-plugin-scaffold.txt`](./LICENSES/MYCF711-magpie-plugin-scaffold.txt)
- 继承内容：插件项目骨架、`scripts/check.mjs` 合规检查、`AGENTS.md` /
  `CHECKLIST.md` / `HOOKS.md` 相关模板与发布工作流模式；本仓库通过 `try2223`
  基线继承这些文件，并在其上增加本方案实现与说明。

## 6. 社区排查与公开讨论（非代码引用）

以下资料只用于问题背景与排查结论，不包含在许可证代码范围内，也不代表作者对本仓库的背书：

- `MYCF711/magpie-marvis` issues `#68`、`#70`、`#71`
- `Sliverkiss/magpie-marvis#3`
- `yetone/magpie#2137`
- `xiaofan6ya/MiraiHub` 的 `docs/marvis-4100404-postmortem.md`
- `yy158358/Marvis-proxy-public` README 的“风控须知”

逐条摘要与链接见 [`docs/RESEARCH.md`](./docs/RESEARCH.md)。

## 7. 许可合规说明

- 本仓库自身新增内容以根目录 [`LICENSE`](./LICENSE) 的 MIT 许可发布；
- 各上游组件的版权归原作者所有，其完整许可正文在 `LICENSES/` 下；
- 任何上游作者、Marvis 原厂或 Magpie 官方均未审核、背书或维护本仓库；
- 若你二次分发，请同时保留根 `LICENSE`、`NOTICE.md`、`THIRD-PARTY.md` 与 `LICENSES/`。
