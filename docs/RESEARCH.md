# 社区排查与资料索引

> **学习用途声明：本项目仅供学习、协议研究与个人技术验证，禁止商业使用、转售、共享账号或用于规避平台规则。**

> 这些讨论用于理解 4100404 的多因性，不是官方文档，也没有保证的恢复时间。
> 讨论页面中的个人账号、token、cookie 或实验原值不应复制进本仓库或提交到 issue。

## 关键公开讨论

| 来源 | 时间 | 记录的现象 / 结论 |
|---|---|---|
| [MYCF711/magpie-marvis#68](https://github.com/MYCF711/magpie-marvis/issues/68) | 2026-11-17 | 升级后出现 503 风控，属于 4100404 的一例报告 |
| [MYCF711/magpie-marvis#70](https://github.com/MYCF711/magpie-marvis/issues/70) | 2026-11-17 | 插件报 `risk_blocked (HTTP 503)`，10 分钟后仍拦截 |
| [MYCF711/magpie-marvis#71](https://github.com/MYCF711/magpie-marvis/issues/71) | 2026-11-17/18 | 作者做了多变量隔离实验，观察到 uskey 现签、设备指纹、出口 IP、账号、guid、UA 等变量改变后仍可能 403；强调先区分签名问题与账号/出口/来源风控 |
| [Sliverkiss/magpie-marvis#3](https://github.com/Sliverkiss/magpie-marvis/issues/3) | 2026-12-01 | 报告上游按请求来源拦截第三方调用，提出官方客户端可能使用 WebSocket 通道；这是当时的社区判断 |
| [xiaofan6ya/MiraiHub — marvis-4100404-postmortem.md](https://github.com/xiaofan6ya/MiraiHub/blob/main/docs/marvis-4100404-postmortem.md) | 2026-11-19/20 | 复盘 4100404 误判：既有账号/出口风控窗口，也可能有签名/上下文问题；窗口可能自行恢复，不能用单次“能过/不能过”下结论 |
| [yetone/magpie#2137](https://github.com/yetone/magpie/issues/2137) | 2026-10-14 | Magpie 维护者回复：不会做每账号伪造设备指纹，建议用并发限制、独立代理等方式；这是官方边界说明 |
| [yy158358/Marvis-proxy-public](https://github.com/yy158358/Marvis-proxy-public) | 持续更新 | 社区项目 README 提醒设备指纹/登录态/出口关联、加号节奏与 4100404 后停手；其中恢复时长是社区经验，不是官方 SLA |

## 代码与算法来源

- [try2223/magpie-marvis-2api](https://github.com/try2223/magpie-marvis-2api) — 本仓库的直接代码基线（0.2.98，MIT）。
- [MYCF711/magpie-marvis](https://github.com/MYCF711/magpie-marvis) — 基线 README 记载的上游修复来源（MIT）。
- [xiaofan6ya/MiraiHub](https://github.com/xiaofan6ya/MiraiHub) — qimei/uskey 协议实现与 JS 移植来源（MIT）。
- [jixing475/magpie-marvis](https://github.com/jixing475/magpie-marvis) — 4100404 不可重试 + 本地冷却思路参考（MIT）。
- [yetone/magpie](https://github.com/yetone/magpie) — `X-Magpie-Account`、账号接口与 429/400 路由语义参考（MIT）。
- [magpie-community/plugins](https://github.com/magpie-community/plugins) — 基线继承的工程模式参考（MIT）。

完整的逐文件归属与许可证正文见 [`NOTICE.md`](../NOTICE.md)、[`THIRD-PARTY.md`](../THIRD-PARTY.md)
与 [`LICENSES/`](../LICENSES/README.md)。

## 如何解读这些资料与本次实测

- 2026-12-01 的社区报告认为第三方 HTTP 调用会被来源识别拦截；
- 2026-12-16 本机实测中，4 个账号在使用每账号独立 `qimei36`/`uskey` 后，
  逐账号固定请求均得到 HTTP 200；
- 2026-12-23 上游又要求 qimei「刚申请就要用上」：同一枚自行申请的 qimei 复用
  1~2 次后会 4100404，因此 0.3.3 起改为默认每请求新申请或固定官方设备值；
- 这两件事并不矛盾：上游策略、出口、账号状态与协议通道都会随时间变化。
  因而本仓库提供的是**尽力降低连坐和请求放大**的插件与诊断手段，不是永久绕过风控的保证。
