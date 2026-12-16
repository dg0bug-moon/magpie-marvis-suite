# 第三方代码声明

本仓库包含或改编了以下 MIT 许可的社区开源代码。完整许可证正文保存在
[`LICENSES/`](./LICENSES/README.md)，来源与改动总表见 [`NOTICE.md`](./NOTICE.md)。
本仓库不是 Marvis 原厂、`yetone/magpie` 或下列任一项目的官方发行版。
**本项目仅供学习、协议研究与个人技术验证，禁止商业使用、转售、共享账号或用于规避平台规则。**

---

## try2223/magpie-marvis-2api（直接基线）

- 来源：https://github.com/try2223/magpie-marvis-2api
- 快照：`04da5db9069283562d0f988fca2bde957faa17d4`（`0.2.98`）
- 许可：MIT
- 本仓库使用：整个插件源码树作为基线，之后在 `src/marvis/risk-guard.mjs`、
  `src/hooks/loader.mjs`、`src/auth.mjs`、`scripts/marvis-doctor.mjs`、
  `package.json` 与文档中做了整合增强。
- 许可原文：[`LICENSES/try2223-magpie-marvis-2api.txt`](./LICENSES/try2223-magpie-marvis-2api.txt)

## MYCF711/magpie-marvis（基线的上游）

- 来源：https://github.com/MYCF711/magpie-marvis
- 参考快照：`8face4d4336155f699528e178b42da6d4703c065`
- 许可：MIT
- 关系：`try2223` 基线 README 说明其基于本仓库 `0.2.57` 修复。
- 许可原文：[`LICENSES/MYCF711-magpie-marvis.txt`](./LICENSES/MYCF711-magpie-marvis.txt)

## jixing475/magpie-marvis（风控退避思路参考）

- 来源：https://github.com/jixing475/magpie-marvis
- 参考版本/快照：`0.3.3` / `ac0d3a6449135d742d2cf3c80174dcc54817ac27`
- 许可：MIT
- 使用：借鉴“4100404 不可重试 400 + 本地冷却”的处置思路；本仓库按账号持久化、
  指数退避与测试为独立实现。
- 许可原文：[`LICENSES/jixing475-magpie-marvis.txt`](./LICENSES/jixing475-magpie-marvis.txt)

## MYCF711/magpie-plugin-scaffold（项目模板与检查工具）

- 来源：https://github.com/MYCF711/magpie-plugin-scaffold
- 参考快照：`e8526df0cf24f47b3ef6fc1c1db68191a812cd57`
- 许可：MIT
- 使用：通过基线继承插件项目骨架、合规检查脚本与文档/发布模板。
- 许可原文：[`LICENSES/MYCF711-magpie-plugin-scaffold.txt`](./LICENSES/MYCF711-magpie-plugin-scaffold.txt)

## xiaofan6ya/MiraiHub

- **来源**：https://github.com/xiaofan6ya/MiraiHub
- **快照**：`76425e271d018499abf93bae5fe3db66dde9a6c5`
- **许可证**：MIT License
- **Copyright**：2026 HanHan666666；2026 Chris
- 原文：[`LICENSES/xiaofan6ya-MiraiHub.txt`](./LICENSES/xiaofan6ya-MiraiHub.txt)

### 使用的部分

| 本仓库路径 | 上游路径 | 用途 |
|---|---|---|
| `examples/uskey-service/uskey_local.py` | `admin/platform/marvis/core/uskey_local.py` | uskey 生成算法（AES-128-CBC + TEA 双反馈） |
| `examples/uskey-service/qimei_pkg/` | `admin/platform/marvis/core/qimei_*.py` | qimei36 设备指纹申请（报文构造 + RSA + 签名） |
| `examples/uskey-service/qimei_default.json` | 同名文件 | qimei 申请所需的端点与公钥配置 |

### JS 移植版（衍生作品，同样适用 MIT）

| 本仓库路径 | 对应 Python | 验证方式 |
|---|---|---|
| `src/marvis/local-uskey.mjs` | `uskey_local.py` | 同一组输入下与 Python 输出逐字节一致（504 字符） |
| `src/marvis/qimei-wire.mjs` | `qimei_wire.py` | header 202B / device 279~289B / inner 逐字节一致 |
| `src/marvis/qimei-sign.mjs` | `qimei_request.py` | 68 字符签名，固定向量比对 |
| `src/marvis/qimei-packet.mjs` | `qimei_packet.py` | 整个 JSON 包逐字节一致 |
| `src/marvis/qimei-protocol.mjs` | `qimei_protocol.py` | 同一响应解出同一 qimei36 |
| `src/marvis/qimei-client.mjs` | `qimei_generate.py` | 同一 MAC 向上游申请，返回同一 qimei36 |
| `src/marvis/qimei-default.json` | `qimei_default.json` | 同名同内容 |

签名用到的 ChaCha20 为自实现，已用固定向量与 Python 侧输出比对。

## magpie-community/plugins

- 来源：https://github.com/magpie-community/plugins
- 快照：`29812460fe11b9988ee32d4d8d744907ab271f2d`
- 许可：MIT；原文：[`LICENSES/magpie-community-plugins.txt`](./LICENSES/magpie-community-plugins.txt)
- 使用：继承自 `try2223` 基线的工程模式参考，详见 `NOTICE.md` 第 5 节。

## yetone/magpie

- 来源：https://github.com/yetone/magpie
- 快照：`be19a35f0b14540c116bbaafa5278122fe064a53`
- 许可：MIT；原文：[`LICENSES/yetone-magpie.txt`](./LICENSES/yetone-magpie.txt)
- 使用：只参考 `X-Magpie-Account`、账号/模型接口及 `internal/gateway/fallback.go`
  的 429/400 重试语义，未复制 Go 源码。
