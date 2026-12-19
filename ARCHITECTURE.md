# 砚舟桌面架构

从本地 69b61aa 到本次重构，App.tsx 由 1735 行减至 19 行。过去窗口闭包同时持有书库、定时器、主副写入队列、ZIP 恢复、网络请求和控件，原生故障脚本靠替换入口里的具体语句工作。现在入口只选择适配器、创建当前窗口的应用实例、启动载入并挂载 Workspace。根目录原有数据模块保留转发导出，兼容已有脚本。没有新增运行时或原生扩展。

## 参考对应关系

只读核查 [huacnlee/nex e5e0b6b](https://github.com/huacnlee/nex/tree/e5e0b6b56f144411fe02f9514e37952b95c8cfe1)，未运行其构建或迁入代码。

| Nex 文件或目录 | 观察 | 砚舟的取舍 |
|---|---|---|
| App.tsx、src/state/shell.ts、src/state/settings.ts | 入口启动同步并协调布局，shell 连接原生桥与命令，设置模块管理 signal 和 Storage | 应用实例由 src/state/application.ts 组装，session 管书库和就绪状态，宿主能力由外部传入 |
| src/ui/button.tsx、src/workspace、src/settings/SettingsWindow.tsx、src/overlays/FindBar.tsx | NSH 基控件复用，工作区、设置页、临时交互分开 | ui/Action 与 workspace 书架、目录、编辑、排版分开，沿用原工具区内的 settings、overlays，保留品牌资源和窄窗行为 |
| crates/nex-core/src/lib.rs、ext/nex-native/Cargo.toml | 终端协议、模拟和会话服务有共享核心，原生扩展依赖核心与 NSH | 书库规则在纯 TS core，交换编解码在 exchange，平台调用集中在 platform。没有终端守护进程需求 |
| tests/keymap.test.ts、tests 下的 Harness | 命令逻辑和组件宿主可单测 | Node 测规则及故障，NSH 测控件，独立 NativeHarness 组装合成宿主 |

## 状态与依赖

- workspace → overlays → settings，共用 ui 和 state 的类型。视图持有控件事件与排版会话，Typeset 随控件释放。书章切换、新建、重排、正文输入和版本选择交给 state/manuscript。导航、搜索词与全书替换确认在 navigation。
- state → core、exchange、persistence 和 NSH 信号。session.edit 是普通修改入口，空书首次输入前的临时章节在 WeakMap 中。exchange 管预检、确认、锁定与发布。backups 管计时与槽位。assistant、charts 只取得所需的服务函数，接口见 state/ports.ts。
- services → core。网络只在 services，榜单按种类和页码读取，模型调用只接收用户手填输入。platform/desktop 实现 persistence/ports，封装 Storage、文件、选择器、只读 SQLite 与时钟单位。核心不访问 NSH。平台的音效实例按窗口创建。
- persistence/repository → core。保留 library.v1 及 @file 标记、原文件名和 JSON。主写及副本各自串行，修订号防旧任务更新状态。覆盖先验证旧库快照、预置指针和日志，再原子替换主文件并发布内存。副本失败可重试，重开按日志修复。进程中断测试无法证明断电落盘。单窗口假设不提供跨进程写锁。
- 可见限制包括组件仍共享应用对象，排版会话在视图内将 NSH 文档同步回章节。依赖检查覆盖字面量导入、重导出、环和常见宿主访问，不解析动态拼接或运行期别名。

## 复测

项目根目录将 .tools/nsh/bin 放在 PATH 前。先运行 node scripts/check-architecture.mjs、node --test *.spec.mjs tests/*.spec.mjs、nsh check、nsh build，再分别运行 nsh test App.test.tsx 和 nsh test Resize.test.tsx。结果见 evidence/refactor-node.log、refactor-build.log、refactor-App.log、refactor-Resize.log。

原生脚本以临时 HOME 和独立应用 ID 使用合成数据。tests/NativeHarness.tsx 载入同一应用工厂，测试通过传入的磁盘接口控制故障和选择文件。仅混排命令需要在临时副本的 Typeset 中接入编辑器实例。以下为 python3 scripts/native-名称.py 和对应 evidence/refactor-名称.log。

| 名称 | 范围 |
|---|---|
| large | 210 万字、首写失败、主损坏修复、续写、重试、强退、半写临时文件暂停强退，重启逐章比对 |
| zip、zip-fault、zip-retry | Python 独立制包，校验结构和附件，模拟故障、暂停时重复点击、修订交叠、强退与快照恢复 |
| mixed、legacy | 粗斜体混排与选版重开，旧库原始字节核对。mixed 加 --capture 只截合成宿主窗口，见 refactor-window.png |
| timer、ten-minutes | 前者每分钟压缩为 20 ms。后者使用真实分钟，重构前记录见 timer-real.log，重构后仅复测加速轮换 |
| ranks、model | 公开七猫 GET 与 CSV，模型为回环模拟响应，未调用真实推理 |

本机执行 bash scripts/package-macos.sh 生成独立 ad hoc 签名包，位置见 evidence/package-2c33.log。原生回归运行开发宿主，签名包仅验证构建与签名，避免访问用户应用目录。功能差异见 evidence/matrix-123.md。

## 写作工具增量

12e3336 之后加入 core/desk 的 TXT 预检和本章字面检测、state/desk 的专注状态和设置用例、settings/Writing 的控件。书库解码补齐旧版缺省值，正文仍为 19 号字和 34 行高。快捷键绑定随 Workspace 释放。复测日志为 evidence/desk-*.log，desk-package.log 指向新包。查找、保存、词库与专注切换使用 NSH 无界面事件，真实物理键盘和其他平台未验收。

### 跨批归档

`state/exchange.ts` 管理确认与修订检查，从同一份快照逐批取得原归档并核对摘要。`exchange/combine.ts` 仅接收字节数组，在内存解析、重排关联编号、重建清单并回读验证。失败时不触碰磁盘。成功后由用例通过持久化端口另存并回读。配置与服务均不激活。三批同号、冲突、统计和位置映射见 `tests/combine.spec.mjs`，双包追加、覆盖重开与文件校验见 `scripts/native-combine.py`。

听书分段在 core/reading，状态与取消在 state/reading。平台端口 platform/speech 仅执行固定的系统 say，语音和语速由状态及解码层限定，正文走标准输入。platform/cache 仅允许清理符合榜单命名范围的普通文件，在清理时复核大小和修改时间。state/fonts 只持久化设备字体标识，启动时核对本地文件摘要，库内无可自动激活的字体地址。
