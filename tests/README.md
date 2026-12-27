# 离线回归

在已具备 Node.js 20 或更高版本的电脑上，从源码根目录运行 `node --test tests/core.test.cjs`。核心测试只使用内置模块，独立核算 200 组共 12,000 笔虚构流水。

界面回归还需可用的 Playwright 与 Chromium 浏览器。可以通过 LEDGER_BROWSER 指定可执行文件。脚本使用隔离的临时浏览器配置和虚构数据，拦截外部请求，不会接入已有浏览器会话。使用测试专用的空输出目录，第二个路径参数用于保存诊断截图和创建临时文件。将下列命令中的第一个路径参数 `.` 换成解包后的网页目录，可复验成品。

```text
node tests/ui.test.cjs . ../test-output/ui
node tests/storage.test.cjs . ../test-output/storage
node tests/capacity.test.cjs . ../test-output/capacity
node tests/roundtrip.test.cjs . ../test-output/roundtrip
node tests/refunds.test.cjs .
node tests/import.test.cjs . ../test-output/import
```

- 界面覆盖记账、退款、预算、转账、估值、统计、CSV、示例隔离、刷新以及桌面与手机宽度。
- 存储覆盖原版 33,220,090 字节样本、旧上限附近的三份备份、错误输入、空间不足、暂存损坏、写入中断、两处数据源以及双标签页。中断和权限异常用测试上下文模拟。
- 容量回归解析正好 128 MiB 的备份，检查 50,000 项的边界和超限救援导出。请预留充足内存。此解析测试不会把上限样本写入浏览器数据库。
- roundtrip 单独测试真实的 128 MiB 文件恢复。在隔离浏览器中生成 50,000 笔支出及 50,000 条忽略记录，使用界面恢复、重开、核对快照、二次导出并重新预览。还检查业务内容实际超限 1 字节时仍需救援。测试需要充足内存、临时空间和支持本地文件的 Web Crypto 接口。
- 浏览器对本地文件地址的存储策略可能不同，应在目标环境另行验证。测试仅使用虚构数据。请勿将测试产物或真实账本放入发行包。

退款单元测试仅使用 Node.js。导入界面用例实际操作预览、入账、重导、核对和撤销。可在具备 Python 3 的环境运行 `python tests/formats.py ../test-output/fixtures` 生成虚构的 XLSX、GB18030 CSV、UTF-16 TSV。设置 LEDGER_FORMATS 指向该目录后运行导入界面测试，会同时核对这三种格式。设置 LEDGER_LEGACY 指向原版源码还会用其计算模块验证新版导出的数据和整批撤销。

## 单文件版

从源码根目录运行以下命令。构建器使用 Python 3 标准库，读取版本对应的网页源码、图标和 MIT 许可证，嵌入脚本并计算内容安全策略所需的摘要。输出路径必须尚不存在。

```text
python scripts/build-portable.py . ../multi-account-ledger-v1.1.0.html
node tests/portable.test.cjs ../multi-account-ledger-v1.1.0.html ../test-output/portable
node tests/ui.test.cjs ../multi-account-ledger-v1.1.0.html ../test-output/portable-ui
```

浏览器用例仅允许载入这个文件。使用虚构旧版记录检查单文件版独立存储、账户偏好、续记、重新打开、完整备份与窄屏布局。构建与测试都不需要实际账本。
