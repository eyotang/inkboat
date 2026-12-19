# 砚舟 InkBoat

桌面写作原型，使用 [NSH 0.10.1](https://github.com/longbridge/nsh/releases/tag/v0.10.1) 的 TSX、signal 和原生 Input。参考官方 [Storage 示例](https://github.com/longbridge/nsh/blob/v0.10.1/examples/gallery/demos/Storage.tsx) 和 [测试示例](https://github.com/longbridge/nsh/blob/v0.10.1/examples/tasks/App.test.tsx)。

在 inkboat 目录运行 nsh run。本机可用 .tools/nsh/bin/nsh run。其他机器需独立安装 NSH。验证用 nsh build、nsh check、nsh test App.test.tsx 和 node --test *.spec.mjs（Node 26）。

## 当前可复测范围

本地 macOS 包沿用 local.easywriting.nsh 和 library.v1。不要在真实稿件环境中试迁移。测试脚本使用独立 HOME、唯一应用 ID 和合成库。详见 [123 项对照](evidence/matrix-123.md)。

### 写作和版本

书架进入作品后，在目录切换章节，设定编辑作品名和笔记。工具里可移动卷章、切换打字音和打开富文本排版。排版支持标题、正文、粗体、斜体、撤销和重做。完成排版后普通编辑区显示纯文本，再进排版可查看格式。**在普通正文输入或替换会清除当前排版**，修改前可先在历史中留存版本。历史序号 1 为最新，恢复时取出所选版本，正文和格式相同的当前稿不重复留存。自动留存至少间隔一分钟，已有历史不会整体去重。

### 桌面存储与备份

主库和副本位于应用数据目录，分别为 inkboat-library.json 和 inkboat-recovery.json。编辑后先写临时文件再改名，Storage 保存文件标记。旧内联库首次编辑后转入文件。主记录损坏时从副本恢复并尝试修复主文件，双损坏禁止写入。写入失败时可重试。无 dataDir 的测试宿主仍受 5 MB 总限额，失败时请在退出前从工具导出 JSON 并复制保存。未验证断电时的磁盘持久性。

工具中选择 10、20 或 30 分钟及 1–100 份，在运行期间备份有变化的全库。立即备份共用轮换队列，缩减份数不会删除原文件。按编号读取后点追加导入，重复追加会创建副本。应用目录中的副本与主记录同盘，请另存独立备份。

### 迁入和交换

1. 工具 → 选择旧库或 JSON。仅选已关闭且合并 WAL 的完整 SQLite 独立副本，或砚舟全库、易作 v1 单书 JSON。macOS 通过系统文件选择器读取，SQLite 原始字节会留在应用目录，包含可能存在的私人配置，失败时也可能留存，请妥善保管。使用系统 sqlite3 只读解析，不向服务发送库文件。
2. 确认解析后点追加导入。迁入未删除的作品、卷、章节、草稿和版本。空书首次输入后才创建章节。记录原始行和关联分组，缺正文、歧义版本、冲突及临时稿会阻止导入。超大单页查询可能超过进程输出限制。空卷保留在卷清单，同名卷的编辑操作仍按名称分组。
3. 工具 → 导出 JSON 生成砚舟全库文本，包含版本和排版。导出易作单书 JSON 或导出本书 TXT 在应用目录写入新文件，尝试在 Finder 定位。易作原版单书导入会过滤空卷并忽略格式，单书格式也不包含砚舟版本历史。完整 ZIP、独立附件、全部资料服务和易作覆盖恢复尚未验证，不建议替换原库。旧命令行工具只适合基础文本转换。

### 统计与服务

工具 → 写作日历按章节记录本地日期的非空白净增字数，支持切月、按作品筛选、今日汇总、连续天数、七日趋势及目标。没有区分手写、粘贴和模型产出。

七猫大热榜由用户主动读取，固定请求 www.qimao.com 的公开榜单。工作流建书只将手动填写的构思和模型名发往本机 127.0.0.1:11434，需自行确认本机 Ollama 使用已下载的本地模型。通过预览后可新建书和章节。未验证真实推理、外部模型、多步骤续跑和其他平台榜单。

### 回归

在项目根目录运行，NSH 可执行文件位于 .tools/nsh/bin。macOS 原生脚本会打开独立开发宿主，非人工键入。

- `node --test *.spec.mjs`、`nsh check`、`nsh test App.test.tsx`、`nsh test Resize.test.tsx` 分别检查数据逻辑、类型和无界面控件。
- `python3 scripts/native-large.py` 注入首写失败、破坏合成主文件、确认保存后强退、临时文件写半暂停后强退。各阶段逐章核对主副文件。
- `python3 scripts/native-legacy.py` 使用模拟文件选择器、原生 sqlite3 和五表合成库，对比原始字节及导出重启结果。
- `python3 scripts/native-timer.py` 将一分钟缩至 20 毫秒，检查轮换和读取追加。
- `python3 scripts/native-model.py` 仅绑定空闲的本机 11434 端口提供模拟响应，端口已占用会退出，不使用现有模型。
