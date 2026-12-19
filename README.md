# 砚舟 InkBoat 桌面写作原型

使用 [Longbridge NSH 0.10.1](https://github.com/longbridge/nsh/releases/tag/v0.10.1) 的 TSX、signal 和原生 Input。参考官方 [Storage 示例](https://github.com/longbridge/nsh/blob/v0.10.1/examples/gallery/demos/Storage.tsx) 和 [测试示例](https://github.com/longbridge/nsh/blob/v0.10.1/examples/tasks/App.test.tsx)。

本机 macOS arm64 执行 .tools/nsh/bin/nsh run。其他环境按官方说明安装对应版本后执行 nsh run。验证用 nsh build、nsh check、nsh test App.test.tsx 和 node --test library.spec.mjs（Node 26）。界面测试模拟 macOS 1100×760，窄窗口可能裁切工具栏。

点击书架和目录切换作品、章节，直接编辑名称、设定和正文。全书搜索筛选章名和正文，本章替换使用搜索框的字面文本。字数忽略空白。留存版本和替换前快照每章最多十份，恢复上版会弹出一份并覆盖当前正文。

原仓的 SQLite、TipTap 富文本、分卷排序、定时备份、导入导出、自动历史、码字日历、音效、AI 模型及提示词工作流、榜单均未迁移。此版以独立 Storage 键整体保存 JSON，未接触旧数据。大稿性能、实际重启恢复和异常退出尚未验证，请仅用样稿测试。

项目目录为 inkboat。保留 local.easywriting.nsh 与 library.v1 以读取改名前的本地数据。
