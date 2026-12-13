# 第三方代码声明

本仓库包含以下第三方开源代码，按各自许可证使用。

---

## MiraiHub

- **来源**：https://github.com/xiaofan6ya/MiraiHub
- **许可证**：MIT License
- **Copyright (c) 2026 MiraiHub contributors**

### 使用的部分

| 本仓库路径 | 上游路径 | 用途 |
|---|---|---|
| `examples/uskey-service/uskey_local.py` | `admin/platform/marvis/core/uskey_local.py` | uskey 生成算法（AES-128-CBC + TEA 双反馈） |
| `examples/uskey-service/qimei_pkg/` | `admin/platform/marvis/core/qimei_*.py` | qimei36 设备指纹申请（报文构造 + RSA + 签名） |
| `examples/uskey-service/qimei_default.json` | 同名文件 | qimei 申请所需的端点与公钥配置 |

### 说明

这些文件**未作修改**（仅 `uskey_service.py` 外壳是本仓库自有代码）。
上游实现带有自检：4/4 条真实 uskey 逐字节 re-encode 相等，
纯 Python mint 的票可直接打上游 200。我们在此基础上做了端到端验证。

### MIT 许可证全文

```
MIT License

Copyright (c) 2026 MiraiHub contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## magpie-marvis（原始插件）

- **来源**：https://github.com/MYCF711/magpie-marvis
- **许可证**：MIT License

本仓库是它的修复分支，保留了原始版权声明与许可证（见 `LICENSE`）。
