# 砚舟桌面架构

从本地 69b61aa 到本次重构，App.tsx 由 1735 行缩减至 30 行以内。过去窗口闭包同时持有书库、定时器、主副写入队列、ZIP 恢复、网络请求和控件，原生故障脚本靠替换入口里的具体语句工作。现在入口只选择适配器、创建当前窗口的应用实例、启动载入并挂载 Workspace。数据模块的转发入口集中在 scripts/compat/，测试直接引用 src/ 下的模块。便携入口和 macOS 入口复用 src/entry/start.tsx。macOS 通过本地 nshm 扩展注入 Pi 运行时。

## 参考对应关系

只读核查 [huacnlee/nex e5e0b6b](https://github.com/huacnlee/nex/tree/e5e0b6b56f144411fe02f9514e37952b95c8cfe1)，未运行其构建或迁入代码。

| Nex 文件或目录 | 观察 | 砚舟的取舍 |
|---|---|---|
| App.tsx、src/state/shell.ts、src/state/settings.ts | 入口启动同步并协调布局，shell 连接原生桥与命令，设置模块管理 signal 和 Storage | 应用实例由 src/state/application.ts 组装，session 管书库和就绪状态，宿主能力由外部传入 |
| src/ui/button.tsx、src/workspace、src/settings/SettingsWindow.tsx、src/overlays/FindBar.tsx | NSH 基控件复用，工作区、设置页、临时交互分开 | ui/Action 与 workspace 书架、目录、编辑、排版分开，沿用原工具区内的 settings、overlays，保留品牌资源和窄窗行为 |
| src/state/commands.ts、src/overlays/CommandPalette.tsx | 统一命令分发、搜索和键盘入口 | state/commands.ts 负责功能路由和快捷键，state/palette.ts 管理查询与游标，overlays/GlobalSearch.tsx 渲染分组和滚动列表，overlays/Palette.tsx 承载详情页。首页子页上叠加搜索时保留正在填写的表单 |
| crates/nex-core/src/lib.rs、ext/nex-native/Cargo.toml | 终端协议、模拟和会话服务有共享核心，原生扩展依赖核心与 NSH | 书库规则在纯 TS core，交换编解码在 exchange，平台调用集中在 platform。ext/inkboat-native 用 Rust 提供 Pi 子进程接口，平台模块只有固定的启动、收发和结束操作 |
| tests/keymap.test.ts、tests 下的 Harness | 命令逻辑和组件宿主可单测 | Node 测规则及故障，NSH 测控件，独立 NativeHarness 组装合成宿主 |

## 状态与依赖

- workspace → overlays → settings，共用 ui 和 state 的类型。视图持有控件事件与排版会话，Typeset 随控件释放。书章切换、新建、重排、正文输入和版本选择交给 state/manuscript。navigation 管理页面切换和目录筛选，[findReplace](src/state/findReplace.ts)管理正文查找与全书替换确认。
- state → core、exchange、persistence 和 NSH 信号。session.edit 是普通修改入口，空书首次输入前的临时章节在 WeakMap 中。exchange 管预检、确认、锁定与发布。backups 管计时与槽位。assistant、charts 只取得所需的服务函数，接口见 state/ports.ts。
- services → core。HTTP 请求集中在 services，榜单按种类和页码读取，network.ts 汇合模型、封面、榜单、微信和版本服务。模型请求可能包含选区、正文、书目、对话及工具结果。transport.ts 只接受固定云端预设，发送前由 state/remote.ts 和 RequestReview 逐次确认。自动行内补全限定回环地址。platform/desktop 实现 persistence/ports，封装 Storage、文件、选择器、SQLite 只读查询与新库写入、时钟单位。核心不访问 NSH。平台的音效实例按窗口创建。
- persistence/repository → core。保留 library.v1 及 @file 标记、原文件名和 JSON。主写及副本各自串行，修订号防旧任务更新状态。覆盖先验证旧库快照、预置指针和日志，再原子替换主文件并发布内存。副本失败可重试，重开按日志修复。进程中断测试无法证明断电落盘。macOS 包由 macos/App 注入 LibraryLock，在书库目录固定文件上取得系统独占锁。读取修复、普通保存、整库覆盖和恢复副本重试均在锁内核对或更新文件版本。无原生扩展的便携宿主仍按单窗口使用。

- [拆书提交](evidence/nsh-213-round94/README.md)由 persistence/repository 串行等待本地保存并在文件锁内终检。主库和副本只有在版本变化时才重新读取并核对。core/studyMerge 对照已有作品、回收站、设置等，允许接纳其他窗口新增的拆书作品，保留当前编辑对象。只接受两份相同的外部文件，遇到非追加改稿即停止。该机制不合并多人对同一章节的编辑。

- [切换拆书工作台](evidence/nsh-213-round95/README.md)时，state/session 仅在当前作品切换到拆书项目时传入读取、发布书库的方法。持锁后若文件版本已经改变，persistence/repository 要求主副本逐字相同、本地修订仍对应排队时的快照，再调用 core/studyMerge.receiveStudies 核对已有作品、偏好、回收站等数据并接纳新增项目。保留本地选中的索引与编辑对象。普通正文保存仍对变化的版本报冲突。
- 可见限制包括组件仍共享应用对象，排版会话在视图内将 NSH 文档同步回章节。依赖检查覆盖字面量导入、重导出、环和常见宿主访问，不解析动态拼接或运行期别名。

## 窗口、书架与回收站

[作品表单](src/state/bookForm.ts)按作品对象和提交版本核对异步保存结果，系统指令与书目信息在 [bookProfile](src/core/bookProfile.ts) 分开组装。[书架与拆书](src/exchange/bookEncoding.ts)共享文本解码，压缩文档仍独立校验结构。品牌图标从 assets/brand 加载，应用标识沿用原值以保持已有书库路径。旧提示词目录由 [platform](src/platform/promptFolder.ts) 在新目录不存在时迁移。

[全局搜索](src/overlays/GlobalSearch.tsx)与常规页面共享[命令分派](src/state/commands.ts)。[匹配规则](src/core/palette.ts)在桌面默认模式下按原版的九项名称和关键词搜索。便携入口与开启附加菜单的桌面版保留扩展命令。[搜索状态](src/state/palette.ts)按书籍更新时间排序，只为匹配后的前 20 本合计章节字数。写作台和首页使用同一浮层，选中当前路由时保留原页面。

[首页书架](src/workspace/Shelf.tsx)和[进度卡](src/workspace/Home.tsx)共用 catalog.recentBooks。展示百分比与零目标回退放在 [core/home](src/core/home.ts)。[统计交换](src/exchange/writeStats.ts)保留原始目标，state/exchange 只在确认覆盖时应用包内目标，追加沿用本地偏好。见[备份恢复与首页校验](evidence/nsh-213-round57/README.md)。

[分组目录](src/core/bookGroups.ts)独立保存空组的来源、批次和原编号。追加相同备份时，identity 将作品和分组映射至同一新批次。[归档适配器](src/exchange/bookGroups.ts)按原版的序号、创建时间、编号读取有效组，回写时按当前批次更新原记录。书架只读取名称和计数。[搜索与排序对照](evidence/nsh-213-round56/README.md)覆盖原版六种排序。

[入口](src/entry/start.tsx)将同一布局参数传给窗口和应用实例。桌面版保留固定侧栏，便携版按 Web 断点切换。榜单工具栏经[窗口命令](src/state/commands.ts)进入反馈页时，榜单状态生成一份只读筛选快照，交给当前窗口的导航状态。关闭页面或从菜单另行进入时清空。[预览文本](src/core/feedback.ts)与剪贴板共用同一份格式化结果，不写入书库或网址。见[反馈中心实测](evidence/nsh-213-round51/README.md)。

[书架窗口](src/workspace/Shelf.tsx)管理窄窗抽屉和 Esc 的优先级。抽屉只记录打开时的页面，切页、进入设置或改用固定侧栏时清空。[首页菜单](src/workspace/HomeRail.tsx)共用菜单配置、选中判定和窗口命令，显示状态不写入书库。见[窄窗导航实测](evidence/nsh-213-round50/README.md)。

- macos/App.tsx 在入口选择桌面窗口策略。platform/panes.ts 读取可用屏幕并启用 NSH 的位置恢复。core/window.ts 按原项目 src-tauri/src/window_state.rs 的逻辑点规则计算初始宽高。便携入口允许用户继续使用小窗口。
- core/library.ts 的 starterId 标识空架上的临时编辑对象。读取时和每次编辑后，只有唯一对象、编号相同、内容与初始书完全一致才保留标记。无标记的已保存空白作品始终按有效稿件处理。换肤、备份、重新打开不会自动在书架上添加作品。
- core/catalog.ts 管最近编辑排序、回收时间、原位置与恢复。state/catalog.ts 在确认彻底删除时再次核对是否同一条目，阻止破坏原 ZIP 批次的操作。core/bookIds.ts 校验创作关联，core/identity.ts 在合并时为同来源的重复批次分配新编号，同时迁移回收站中的同伴。全库 JSON 保留临时标记与回收站记录，单书和原版包排除空书架占位。
- 工作流建书表单由 state/plans.ts 管理，进度页按创建结果的作品编号读取 state/workflow.ts 中的任务。卷章与设定跟随草稿持久化。写作台的开关由 state/completionSettings.ts 持久化，底栏临时选择随作品会话保留。旧的单章续写由 state/copilot.ts 绑定到当前章，两种方式都不改写通用模型选择。

## 拆书项目与原稿分析

[拆书文档](evidence/nsh-213-round93/README.md)由 state/studio 在直接导入时选择 study 模式。exchange/documents 共用受限解包与路径检查，exchange/studyDocument 转换 Word 段落和 EPUB 区块，复用 core/referenceText 的空白整理规则。写作对话与附件沿用原有的主线阅读和缺章拒绝行为。

[工作台 Markdown 导出](evidence/nsh-213-round97/README.md)由 core/studyMarkdown 读取当前有效的章节卡和全书汇总。state/report 管理单次导出的快照、取消及失败后的复制内容。macos/App 注入 ReportExport，复用榜单导出的 NSSavePanel，文件名、内容格式与允许的扩展名分别校验。选定路径留在 AppKit 内。旧版笔记和扩展报告仍有各自的格式。

[工作台正文](evidence/nsh-213-round96/README.md)由 exchange/documents.readStudyDocument 读取。core/referenceText.referenceSections 生成独立的章题、卷名和分章文本。入库时整理每段首尾、去空段，保留原有段落顺序。core/studyWork.studyWords 在工作台和交换包统一按非空白 Unicode 码点计数。写作附件使用 core/referenceChapters 的原始偏移，旧拆书项目不就地改写。

[跨格式查重](evidence/nsh-213-round92/README.md)先核对解码并完成格式转换的全文，再比较去除空白后的章题和正文。core/studyFingerprint 通过注入的摘要函数计算文本和分章指纹，另以书名、章题、顺序和正文核对当前修订。exchange/studyFingerprint 负责项目包目录版本，换号或合并目录字段后重算。

[拆书导入](evidence/nsh-213-round91/README.md)在 core/studyImport 只对未回收的拆书副本查重。state/studio 分批分配章节编号，提交前复核修订并等待主库写入，进入工作台才切换当前书。overlays/StudySource 负责进度、项目摘要、预览和历史弹窗。写作对话的暂存文件仍单独确认。

[工作台结果恢复](evidence/nsh-213-round90/README.md)仅在收到模型回复时使用 core/studyJson 和 core/studyAnswer。core/analysis 验证规范化后的章节卡和报告，导入和冷启动直接校验已存对象。state/studyTasks 逐章保存错误并区分已处理数与成功数。core/breakdown 将人物关系两端的非空姓名合并到项目。

[单章解析](evidence/nsh-213-round89/README.md)由 core/prompts/study 组装系统指令和编号正文。state/breakdown 通过 workbenchChapterJob 生成和复核请求。core/studyReader 以节点顺序确定段落归属和首个可定位段，[overlays/StudyColumns](evidence/nsh-213-round104/README.md) 使用原生 List 复用可见段落行。章节对象决定列表生命周期，段号与分块序号共同确定行。点击节点时，scrollToIndex 可定位到尚未渲染的原文。点原文时，按节点编号滚动解析面板。

[工作台报告](evidence/nsh-213-round88/README.md)由 core/report 的 covered 记录有效章号，workbenchReview 可读取部分章节的报告。review 只提供全章报告，供节奏对比使用。core/breakdown 根据章节卡生成独立的系统和用户消息，发送前重算快照。state/breakdown 持久化成功后打开 overlays/StudyReportDrawer。exchange/studyArchive 按有效章号校验导入报告的引用。

[会话附件与拆书工作台](evidence/nsh-213-round116/README.md)通过 core/attachmentPublication 和 state/attachmentPublication 衔接。前者生成独立项目，用会话附件作用域、文件编号、版本和标题模式的摘要关联来源，逐章核验标题与正文指纹。后者通过原生书库锁内查重或本地编辑提交，保留当前作品。state/researchTasks 在写入任务进度时同步缺失的章节卡，仅在范围与分析一致时写入报告。附件关联摘要不随拆书表导出。

[对话引用](evidence/nsh-213-round115/README.md)由 core/agentMentions 按原版标题边界定位，state/agentMentions 校验来源对象、编号和当前标题。state/context 只把用户选定的类别、标题和编号放进本轮参考。已提交的引用随 AgentTurn 与 Pi 会话历史保留。读取工具返回的正文或分析不会自动成为引用字段。

[分章修复](evidence/nsh-213-round114/README.md)由 core/studyRepair 生成候选目录。按章名和段落文本建立有序列表，完全相同的章节逐个复用原对象。state/studyRepair 持有项目锁，在解析前后检查存档版本和索引队列，应用目录后等待存档。exchange/repairArchive 负责整库导出时保留原项目和已移出目录的正文，并将相应的索引卡和首见事实标为已移除。

[拆书结果](evidence/nsh-213-round113/README.md)复用 indexProfile 的目录及版本判断。core/studyResults 从本地生成文档或 exchange/paceArchive 导入的字段提取可读摘要。导入时不伪造生成文档。overlays/StudyResults 仅展开当前页，state/selectionRoutes 复用选段转对话的草稿检查。read_breakdown 按章节提供 indexCard，逐段分析进度仍由 analysis 决定。

[混合批次](evidence/nsh-213-round112/README.md)由 core/indexRounds.claimGroup 从已确认的各书队列依序取最多四个章节。state/indexRecovery 同时登记已就绪的队列，state/indexLane 只给当前章放行，等书库与设备队列都写完再唤醒下一章。整批结果决定是否暂停。core/indexQueue 在短批次的最后一个位置用大写结果码记录边界，并在发送前保存 claimEnd，覆盖写卡后尚未推进队列的退出窗口。旧版队列单独处理。各书各自维护章号、人物和伏笔，汇总只记录数量与用量。

[跨书索引调度](evidence/nsh-213-round111/README.md)由 state/indexLane 维护本机请求顺序。每个任务先拿作品锁并写入设备队列，再等独立的原生索引锁。取得通道后重新检查书库、队列和指纹。整书索引传空章节列表，普通拆解沿用五个章节号上限。原生扫描只列出数字作品编号。state/indexRecovery 在模型配置就绪后按确认时间恢复，并每 30 秒检查排队满一分钟的任务。关闭时停止巡检，用户取消退出后恢复定时检查。

[分批索引](evidence/nsh-213-round110/README.md)把每批认领和每章请求分开。core/indexRounds 每次取最多四个位置，先处理同批剩余章，再将失败章按目录顺序排在前面，第三次失败后移出。state/studyRequest 每轮只允许一次格式纠正。core/indexQueue 用逐次结果重算批次状态、已保存内容指纹与剩余章节。新旧队列共用设备键，版本和重试规则参与校验，第一版沿用原有两次发送上限。state/indexRecovery 在同一作品锁下复核暂停时的记录，再恢复或撤销，防止误操作别的窗口新建的任务。

[本机索引续建](evidence/nsh-213-round109/README.md)由 state/indexRecovery 在书库与模型就绪后调度。core/indexQueue 核对模型、提示词、项目、目录和章节内容的指纹，并逐章复算已处理部分。persistence/indexQueue 在设备存储按书串行写入，写完回读。state/studyTasks 获取作品锁后再次核对队列，每次调用前记录尝试次数，书库保存完成后推进游标。主动停止撤销队列，退出只中断调用。导入书库无法新增本机任务。

[节奏与对比侧抽屉](evidence/nsh-213-round108/README.md)和全书报告共用 overlays/StudyDrawer。state/breakdown 独立管理侧抽屉显隐，保留工作台所选章节、阅读列表和目录实例。overlays/IndexPacing 展示本项目画像，PacingComparison 区分备选书和已确认的作品，按参考书与自有作品的角色向 core/indexPacing 传参，PacingChart 用 Canvas 分别绘制柱图和双书曲线。exchange/recipeArchive 仅从对应项目投影标题、步骤、标识及排序时间，删除写回原始作者表时只追加 deletedAt。

[Agent 章节索引](evidence/nsh-213-round107/README.md)复用 state/studyTasks 的项目锁、逐次确认、停止和落盘机制，单独解析 agent_indexer 模型。core/indexContract 保存对应的 ChapterCard 定义与参考书规则，core/indexCard 校验模型输出。core/indexContext 按目录维护上章摘要、人物出现频次与未回收线索。预览时固定各章正文，执行前复核原始上下文，运行中追加同批已保存章节的索引信息。成功后写入章节的 agentPace.document，独立于 studyWork 和普通拆解 runs。exchange/generatedCard 负责备用库和独立项目中的内容指纹校验及还原。

[章节卡节奏](evidence/nsh-213-round106/README.md)由 exchange/paceArchive 读取普通稿与拆书项目的 active 卡，按原库来源版本过滤，再绑定本地章题和正文。只提取开篇短句、爽点统计、首个章末钩子和新增事实数量。伏笔账本先应用人工状态，再保留已回收的章节编号对。core/indexPacing 按当前目录和有效内容版本汇总，overlays/IndexPacing 在原生 Canvas 绘图。手评与拆解评分仍走独立视图。

[拆书历史](evidence/nsh-213-round105/README.md)由 exchange/studyArchive 读取整库的 Agent 章节卡状态，核对项目、章节和可用的来源版本，向章节写入匹配指纹。core/studyHistory 分开统计原文索引和工作台拆解进度。overlays/StudySource 将项目汇总和搜索过滤拆成两个 computed，NSH List 以本地作品编号复用行。删除复用 state/catalog 的回收机制。

[长目录](evidence/nsh-213-round103/README.md)由 core/studyWork 判断章节状态，state/studyIndex 按状态筛选并计算下一批。core/studyLayout 根据字体比例和重试行高度生成位置索引，二分查找可见区域。overlays/StudyColumns 通过 NSH Scroll 和按章节对象复用的 Each 渲染视口附近的行。overlays/Breakdown 测量任务栏高度，三栏同步预留空间。

[跨窗口拆书](evidence/nsh-213-round102/README.md)由 state/studyWindows 维护观察者。原生 StudyLock 以作品编号为键，持锁覆盖整个批次，锁文件只写章号。进程退出后由系统释放。书库锁只用于短时检查与持久化，等待模型时不占用。空闲窗口的 repository.refreshStudy 在修订号未变且主备一致时调用 core/studyMerge，先验证全部项目，再更新原对象上的拆解记录和检查点。保留当前选择和编辑器持有的章节引用。普通正文变更走冲突提示。

[并行云端核对](evidence/nsh-213-round101/README.md)由 state/studyTasks 提供书名、章号和复核方法。state/modelProfiles 在传给模型服务前分离这部分信息。state/remote 只为拆书请求排队，展示及确认时检查内容、模型和任务有效性。关闭上一项后再挂载下一项的输入框，按模型重新读取用户选择记住的密钥。主动停止或拒绝发送只恢复本批仍持有的待处理标记，应用退出保留断点。

[并行拆书](evidence/nsh-213-round100/README.md)由 state/breakdown 处理选章和预览，state/studyTasks 以发起请求的作品对象区分任务。切换项目只清理当前视图。任务保存独立的取消控制器、进度和已选章，调用记录使用发起作品的编号和书名。逐章发送前及返回时复核作品对象仍在书库、模型未变、当前请求与预览相符。章节结果提交后等待主库及副本写入，再请求下一章。项目删除或整库替换使原对象失效，关窗检查在等待书库写入前停止全部任务。

[全宽拆书工作台](evidence/nsh-213-round99/README.md)由 state/palette.studyWorkbench 区分首页与工作台。state/commands 设置入口，workspace/Shelf 只切换外围导航，保留 Palette 实例。StudyColumns 按窗口宽度判断列数。三栏下使用 nearest 显示对应段落或解析节点，避免将整页滚到屏幕中间。运行中的任务由 state/studyTasks 持有。返回拆书首页时保留任务和选章，StudySource 从当前任务和章节断点读取进度。切换其他作品仍由 syncOwner 清理上下文。

[拆书中断恢复](evidence/nsh-213-round98/README.md)依据当前章节的章题和正文摘要匹配断点。state/studyIndex.live 汇集本窗口各个运行中项目的章节对象。core/studyWork 将没有对应任务的 pending 显示为可重试，打开历史时无需改写共享书库。core/report 将上次有效的章节卡保存在 retained 字段中，供查看和归档。生成报告时只读取本次有效的 analysis。exchange/studyArchive 用 failed 和 inkboatFailure 保存失败原因类别，旧卡与章节一起回读。

[拆书工作台](evidence/nsh-213-round87/README.md)在 core/studyWork 计算可拆范围、字数和状态。state/studyIndex 的 next 同时供应目录估算和 state/breakdown 的预览任务。章节操作核对对象、书库修订和结构锁，复用 core/sections 回收逻辑。overlays/StudyColumns 按内容宽度决定目录、正文和分析面板的布局。

参照 Nex 的状态和视图分工，`state/studio` 汇总有效章节卡的进度，`overlays/StudySource` 管理历史弹窗、搜索和项目选择。工作台、手动项目交换与整库恢复复用同一套章节和报告校验。

- [studyArchive](src/exchange/studyArchive.ts) 处理原版独立的项目和章节键。来源表按项目编号与章节所属关系匹配，内容写回时保留未修改的分析扩展。项目号、原章节号、本机书号、卡片匹配号分开管理。合并保留同号项目，跨项目的冲突章号和目录引用一起重排。
- [manuscriptStudy](src/exchange/manuscriptStudy.ts) 把普通稿件的手评、手记、进度和分析历史保存在作品扩展中。合并沿用章节重编号规则。分析过正文不改变普通作品的参考书权限。
- [完整验证](evidence/nsh-213-round77/README.md)涵盖原版实现、独立项目包、混合 ZIP、SQLite、冷启动与中断重试。校验摘要独立在 `exchange/digest`，归档入口和项目编解码器无需相互依赖。

## 本机设置

四个平台共用 `platform/configFile.ts`，在用户应用数据目录的 `config/settings.sqlite` 保存设置。应用 ID 和相对路径不带版本号。桌面端只读取此库中的配置，首次启动使用默认值，不导入旧设置或书库内嵌偏好。作品、恢复副本和轮换备份保留独立文件。无应用目录的 NSH 测试宿主使用模拟存储。

`platform/configDatabase.ts` 通过 sql.js 执行参数化 SQL。普通设置与模型密钥分表，值使用 MessagePack 二进制编码。存储端口仍按字符串交换，普通设置枚举和作品备份无法访问密钥表。数据库未加密。NSH 只提供整文件读写，修改时在目录锁内读取最新版本，写入临时文件后原子替换。写入失败会丢弃内存中的修改。依赖构建见 [vendor/README.md](vendor/README.md)，回归用例见 [Config.test.tsx](tests/nsh/Config.test.tsx)。

## 模型配置与默认用途

沿用 Nex 的状态分层方式，窗口通过应用状态读取默认用途。模型请求与备份转换分别处理。核心层 `modelBank` 定义合并规则，交换层 `modelArchive` 在原版编号与本机模型代码间转换。状态层 `modelSlots` 生成快照，通过 `savePreferences` 核对旧值、顺序写入、逐项回读，全部成功后批量更新 signal。失败时逆序恢复已尝试的键，遇到并发修改则锁定相关设置。作品库与设备偏好分开提交，恢复结果单独报告模型失败。[复测记录](evidence/nsh-213-round75/README.md)

## 数据库和单书交换

- [恢复结果与重启](evidence/nsh-213-round70/README.md)由 `exchange/archiveInspection` 统计已关联的章节和历史，`state/exchange` 在主库提交后返回结果，附上字体去重、配置保存警告和安全路径。`overlays/RestoreResult` 仅负责展示。独立入口注入 NSH `Application.restart`。`state/closing` 复用退出检查，在恢复结果页重启时跳过新建当前章快照。副本重试只对同一修订、指针和主文件摘要生效，写入新修订后旧任务失效。
- [安全 ZIP](evidence/nsh-213-round69/README.md)与一键备份共用 `state/exchange.encodeZip`。覆盖前先从当前书库快照生成各批次、合并并重新解析，再由 `persistence/safetyZip` 发布。macOS 入口通过 NSH 的 Uint8Array 接口传给 Rust。原生层复用逐章备份的授权目录检查，在目录内独占创建临时文件，同步并逐块比较，最后以 NOREPLACE 原子改名。失败不进入书库提交流程。快照回滚单独保留。
- [整库字体迁移](evidence/nsh-213-round68/README.md)由 `exchange/fontArchive` 转换原版文件编号、名称和正文 CSS，`exchange/archiveInspection` 生成预览字段。`overlays/ArchivePreview` 只读取待恢复状态。`state/exchange` 复核原包后调用 `state/fonts.prepare` 注册并读回字体，书库提交成功再发布列表和正文选择。启动时用主库摘要判定是否继续写入未完成的字体设置。快照按路径关联覆盖前的字体列表，沿用本机按内容存放的文件。
- [逐章备份](evidence/nsh-213-round67/README.md)由 `state/chapterSnapshots` 串行协调手动、定时和退出请求。首次写入前记住章的负数编号。交换层把书内引用映射到持久章节编号，按卷内顺序生成正文和参考资料。Rust 端在 NSH 数据目录或系统已授权父目录内写入，按目录记录已发布文件的摘要和版本。跨目录移动时另查每本的路径记录，避免改名再改回时沿用陈旧时间。按份轮换只处理登记且没有外部改动的正文及资料。恢复是单独的只读操作。
- [原版逐章恢复](evidence/nsh-213-round66/README.md)单独使用一次性只读入口。Rust 在文件夹描述符下扫描快照，通过 `Desktop.scanBackupFolder` 返回相对路径、正文和提示。磁盘路径不会进入恢复命令。交换层按作品和章节 ID 合并、排序并校验资料，状态层管理选择、确认、逐本提交与重试，视图只读预览和结果。追加复用仓库的修订检查和原子提交。提交锁定期间保留已加载的工作区以及设置草稿，启动和冲突恢复仍等待书库就绪。
- [本机备份目录](evidence/nsh-213-round65/README.md)由 macOS 入口注入 BackupFolder。只有系统 NSOpenPanel 提供父目录，Rust 模块把位置与设备、目录编号保存在本机，书库持有随机标识。persistence/backupDisk 仅供轮换与增量服务使用。主存档、恢复副本与 ZIP 导出仍用原来的磁盘端口。保存设置时才验证或创建专用子目录，文件操作从目录描述符出发，限制文件名并拒绝跟随链接。切换目录后，若无轮换游标，优先使用空槽，其次选择保留范围内最老的副本。

- [界面设置](evidence/nsh-213-round64/README.md)的侧栏分组和原版 ID 在 core/home.ts 维护，设置面板与首页共用 ui/navigation.ts 的图标和简称。exchange/interfacePreferences.ts 只处理原版界面字号和可识别的侧栏入口。先由统计及编辑位置写入各自字段，再读取更新后的 ew-ui-preferences 合并字号和菜单。state/exchange.ts 把变更纳入同一份书库提交，成功后 appearance 更新窗口字号。

- [旧库迁移](evidence/nsh-213-round63/README.md)由桌面端分页查询或 scripts/migrate.mjs 只读事务取行，交给 exchange/legacy.ts 的 legacyLibrary 按作品、卷和章节建立索引。exchange/databaseRows.ts 统一旧库与十表副本的列校验和零字空稿规则。旧库的空分组原始编号随首部有效作品保存，十表副本沿用原归档的分组关联。

[编辑器偏好适配器](src/exchange/editorPreferences.ts)将原版编辑器和本地写作设置映射为受校验的偏好字段。全量导出包含默认档位，按批次回写只改变化字段。设备目录不进入偏好映射。state/exchange 在提交前对书库副本应用偏好，同一次提交保存作品与设置，视图仍通过原有状态读取。跨批次合并拒绝同键不同值的扩展。见[写作偏好往返](evidence/nsh-213-round58/README.md)。

- state/database.ts 接收用户明确选取的数据库副本或文件夹。exchange/database.ts 使用固定表和列把目录、正文、历史与设置映射到原版全量备份，exchange/desktopRecords.ts 处理 13 类资料、图片与字体。输入不执行原库定义的脚本，资料在通过现有 archive、provenance 和 repository 检查后才发布到本地书库。
- platform/streamFile.ts 启动系统 sqlite3，使用新建的专属目录和固定 DDL。值通过十六进制文本传递，事务提交后逐行核对并校验附件，再发布 InkBoat.db。失败时只清理本次新目录中的暂存数据。超过 8 MiB 的文件由 macOS base64 从标准输入解码到专属临时文件，逐字节复核后重命名。读写上限为 64 MiB。
- [原版单书编号](src/exchange/portableIds.ts)在单书导出时处理原版共享的参考资料编号表和独立的章节编号表。先保留原有编号，再按对象类别投影冲突端点和砚舟卡片的行号。人物关系里的本机节点号、内嵌 payload、源书与归档编号都保持不变。书架和工具区统一使用 [exportBookJson](src/exchange/bookTransfer.ts)。
- [导入章节](src/core/importChapters.ts)只处理已选章节和当前作品。保留原章对象及卷序，分组追加后定位第一篇选中稿，排除源编号和统计。[导入状态](src/state/bookTransfer.ts)保留解析时的分卷边界，提交前复核书、修订号和生成锁，一次 session.edit 提交整个目录。
- state/bookTransfer.ts 管理单书预览和选择。core/bookTransfer.ts 做分卷、计数、文件命名与 TXT 拼装，exchange/bookTransfer.ts 负责字符集与参考数据。persistence/bookExport.ts 写入新建的单书目录并回读。
- 会话选择和工具参数校验位于 core/agentTurns.ts、core/bookTools.ts。云端模型在 services 层转换为供应商格式，由请求确认界面展示实际发出的载荷。会话中保留已确认的作者回答，未采用的技能候选与暂停记录不会被普通回复按钮误用。

## 参考版本 2.1.3 的模块映射

- 首页由 Shelf、HomeRail、HomeHeader、Home 和 Skin 组成。state/navigation.ts 分开保存首页子页面和编辑面板状态。两种页面共享同一份 session，返回书架无需重新读库。
- 模型调用从应用状态进入 modelProfiles，加载本机参数和场景选择。records 另存最近 1,000 条调用摘要。请求中的授权信息只在内存保留。外部文字服务发出前必须由用户逐次核对目标、参数和输入，传输层禁止重定向。离线宿主不注入网络能力。
- 作品元信息、卷章回收、统计、词库和界面偏好在 core 验证。旧库由 decode 填入缺省值。ZIP 的卷章映射由 exchange/archiveSections 处理。模型、桌面和缓存设备设置独立存储。
- state/weixinSession 区分绑定、接收、回复预览和发送，登录凭据与最近消息仅在当前窗口内存使用。services/weixin 负责固定服务地址的协议适配，core/weixinChannel 只选取绑定账号的可回复私聊。

## 写作台与独立参考窗口

沿用 Nex 的工作区、状态、浮层和宿主桥分层。入口仍只选适配器并启动应用。普通编辑和工作流复用同一份作品、章节与资料身份，窗口只持有视图状态和编辑中的草稿。可对照[写作台的十组截图](evidence/nsh-213-round10/index.html)。

| 位置 | 负责的行为 |
| --- | --- |
| `workspace/Workspace.tsx`、`WritingRail.tsx`、`overlays/WritingPanel.tsx` | 分配目录、编辑器和侧栏宽度，按作品与当前工具挂载面板。工作流工具与普通工具共用一条右侧区域。 |
| `state/writingPanels.ts`、`state/closing.ts`、`platform/panes.ts` | 以作品和窗口令牌判断回调是否仍有效。按工具跟踪多个独立窗口。切书、关闭及收回前检查尚未完成的编辑和输入法状态。 |
| `workspace/Editor.tsx`、`state/manuscript.ts`、`state/readingScroll.ts` | 由当前编辑器提供聚焦、选区插入、撤销与定位。正文和手机视图传递滚动比例，合并同帧事件并忽略程序滚动的回调。正文快捷键跟随焦点注册和释放。 |
| `state/miaobi.ts`、`core/miaobi.ts`、`exchange/miaobi.ts` | 会话按书保存，临时引用在内存中保留文本和范围快照。发送前检查归属与原文。重编号前核对会话所属作品，归档导出只更新可识别记录，保留原有扩展字段。 |
| `core/timeline.ts`、`state/timeline.ts`、`exchange/materials.ts` | 用稳定标识关联章节和故事资料，选区使用 UTF-16 偏移。未主动解除的回收章关联可恢复。冲突和过期候选在写入前拦截。 |
| `core/wordLibrary.ts`、`state/wordLibrary.ts` | 名称、别名、设定和自定义词条统一检索。正文光标相对坐标与页面实测原点分开保存。拼音索引使用仓库内的离线词典，分发包附带许可证。 |

## 原生编辑与资源

[typingBurst](src/core/typingBurst.ts)每次按键只取一次随机参数。[TypingEffects](src/workspace/TypingEffects.tsx)配对输入与光标事件，切章时清理动效。[TypingPaint](src/workspace/TypingPaint.ts)使用 NSH 原生时间节点驱动画布，按各自持续时间计算火苗轨迹。逐帧绘制无需写入书库。见[原始样式与原生画布对照](evidence/nsh-213-round59/README.md)。

ui/Glyph 和 ui/backgrounds 管理静态图标与皮肤。书架和作品列表共用 overlays/BookArt。workspace 负责装配内置字体，state/fonts 仅持久化设备选项。平台音效使用 core/typingSound 的参数和本地采样，state/appearance 通过选中的音效档位管理资源生命周期。

普通正文的会话撤销记录由 workspace/DraftHistory 按章节维护。core/typewriter 计算基准线及章尾留白，workspace/Typewriter 将实际内容高度和光标位置转换为滚动偏移。workspace/TypingEffects 在输入框上方按需绘制，不向章节插入标记。持久化的章节历史和排版编辑器的事务仍独立管理。

## 复测

历次原生窗口验收记录见[开发文档](docs/DEVELOPMENT.md)。全量控件回归使用 `bash scripts/test-nsh.sh`。以下是较早阶段的验证方式。项目根目录将 .tools/nsh/bin 放在 PATH 前。先运行 node scripts/check-architecture.mjs、node --test tests/*.spec.mjs、nsh check、nsh build，再分别运行 nsh test tests/nsh/App.test.tsx 和 nsh test tests/nsh/Resize.test.tsx。结果见 evidence/refactor-node.log、refactor-build.log、refactor-App.log、refactor-Resize.log。

原生脚本以临时 HOME 和独立应用 ID 使用合成数据。tests/NativeHarness.tsx 载入同一应用工厂，测试通过传入的磁盘接口控制故障和选择文件。仅混排命令需要在临时副本的 Typeset 中接入编辑器实例。以下为 python3 scripts/native-名称.py 和对应 evidence/refactor-名称.log。

| 名称 | 范围 |
|---|---|
| large | 210 万字、首写失败、主损坏修复、续写、重试、强退、半写临时文件暂停强退，重启逐章比对 |
| zip、zip-fault、zip-retry | Python 独立制包，校验结构和附件，模拟故障、暂停时重复点击、修订交叠、强退与快照恢复 |
| mixed、legacy | 粗斜体混排与选版重开，旧库原始字节核对。mixed 加 --capture 只截合成宿主窗口，见 refactor-window.png |
| timer、ten-minutes | 前者每分钟压缩为 20 ms。后者使用真实分钟，重构前记录见 timer-real.log，重构后仅复测加速轮换 |
| ranks、model | 公开七猫 GET 与 CSV，模型为回环模拟响应，未调用真实推理 |

本机执行 bash scripts/package-macos.sh 生成独立 ad hoc 签名包和 ZIP。开发宿主做控件及布局回归。scripts/package-cold.py 在临时目录启动签名包的逐文件相同副本，验证修复、重启和冲突保护。旧包位置见 evidence/package-2c33.log，解压版复测见[冷启动记录](evidence/nsh-213-round26/README.md)。

## 写作工具增量

12e3336 之后加入 core/desk 的 TXT 预检和本章字面检测、state/desk 的专注状态和设置用例、settings/Writing 的控件。书库解码补齐旧版缺省值，当前新库普通正文默认字号 16、行高 29。快捷键绑定随 Workspace 释放。复测日志为 evidence/desk-*.log，desk-package.log 指向新包。查找、保存、词库与专注切换使用 NSH 无界面事件，真实物理键盘和其他平台未验收。

### 跨批归档

`state/exchange.ts` 管理确认与修订检查，从同一份快照逐批取得原归档并核对摘要。`exchange/combine.ts` 仅接收字节数组，在内存解析、重排关联编号、重建清单并回读验证。失败时不触碰磁盘。成功后由用例通过持久化端口另存并回读。配置与服务均不激活。三批同号、冲突、统计和位置映射见 `tests/combine.spec.mjs`，双包追加、覆盖重开与文件校验见 `scripts/native-combine.py`。

听书分段在 core/reading，状态与取消在 state/reading。平台端口 platform/speech 仅执行固定的系统 say，语音和语速由状态及解码层限定，正文走标准输入。platform/cache 仅允许清理符合榜单命名范围的普通文件，在清理时复核大小和修改时间。[字体状态](src/state/fonts.ts)在本机独立保存字体文件、显示名称和选中标识。启动时只加载当前选择，核对文件的 SHA-256 后再注册，书库不提供字体文件路径。

[字体导入弹窗](src/settings/FontImport.tsx)由设置中心与写作台共用。界面只持有待确认文件和名称。写作台提交给 applyImport，设置中心提交给 settingsDraft.importFont，后者只更新字体目录和设置草稿。设备端口 fingerprintBytes 使用原生摘要，避免在 JS 中反复遍历大文件。重复导入沿用原来的目录位置和注册结果，仅在文件丢失或内容不符时重写文件。


## Pi 原生模块和工作区

- `scripts/mac-target.mjs` 在独立目录合并 NSH 配置与相对路径依赖。与 Nex 的 `ext/nex-native` 对应，`ext/inkboat-native` 使用 `#[native_module]` 和 `#[module]` 注册 Rust 接口。NSH 生成声明，`macos/App.tsx` 将 PiRuntime 注入共享入口，便携版沿用同一工作区和服务。
- 发布时核对 Pi 1.3.0 提交 `48c8f322844087ff6cd80885f093ad44557647d1` 和 Node 22.21.1。复制 SDK、Node、运行时元数据和许可证。发布宿主从自己的 Resources 查找运行环境，开发宿主允许从已安装的原版读取。应用的 agent.mjs 嵌入 Rust 二进制，启动参数固定，书稿和问题只经过标准输入。子进程清空继承环境，只授予运行时目录的读取权限，不加载脚本插件、仓库指令或本机凭据。
- `src/core/pi.ts` 校验会话消息和用户确认的工具结果是否相符，逐次重建送出的内容，丢弃工作路径、头字段和额外消息。SDK 负责实际工具循环和流解析。模型连接由 `services/piChat.ts` 和既有 `transport.ts` 提供，云端凭据停留在 NSH 宿主。改稿和新章另起仅含写作简报的上下文。每轮结束释放相应进程。Rust 按独立编号管理至多四个工作进程。状态层 `piJobs.ts` 在切换时收存请求、工具状态和一次性引用，异步返回按请求实例归属。切回后先复核作品、分支、模型和引用，才允许保存结果。回收、切书和关闭时分别清理。
- `core/piHistory.ts` 处理分支、归属校验和 Pi v3 JSONL。书库事务先写入轮次与父节点，再由 `state/piHistory.ts` 调用 `persistence/piHistory.ts` 串行同步至 `pi-agent/sessions/<uuid>.jsonl`。磁盘端仅补充一致前缀，冲突可另存。全库追加时分配独立会话标识。恢复时核对书库、会话文件和作者选中的回复，SDK 仅收到审阅过的最近六轮窗口，完成前再次校验。文件只记录工具名和必要的分支标识，工具返回、挂起请求与临时引用留在当前进程。
- `core/resourceTools.ts` 用资源归属、启用状态及审核规则限定可查记录。检索使用中文相邻字对及单词，按主字段和说明加权。读取限定版本、起始段和偏移，跨段续读避免切断 Unicode 字符。使用摘要随本次回复保存，查询和理由可在所选分支查看。
- 写作资源与书库使用独立存储，私有资源与作品归属一起核对。作者记忆和各书事实由书库保存。导入单书时保留故事线及其不透明字段，单书导出跳过私有记忆。富文本段落由原生编辑器渲染，不能无损往返的稿件保留原始格式并用普通文本输入。

## 故事工具与榜单

- [榜单筛选](src/core/rankFilters.ts)复用平台分类目录。分类标签匹配主分类、来源分类和子分类。关键词只匹配书名、作者和来源分类组成的文本。榜单状态分开保存输入框文字与已提交搜索，先按整榜计算名次变化，再筛选、分页及导出。全库恢复保留来源的三个分类字段，避免将子分类误作 CSV 的分类。

- [抓取调度](src/state/rankSchedule.ts)串行保存最近来源、首页风向与每日摘要。榜单页进入或开启自动模式时从已知来源选取最近六个，按顺序读取并在落盘前核对取消信号及旧文件。离开页面、关闭或手动接管会终止本轮。日历边界、缓存复用在 [rankHistory](src/core/rankHistory.ts) 中处理。[首页筛选](src/core/rankHome.ts)按平台、榜种、频道、来源编号及分类代码比较，日期和搜索词不参与判断。恢复后从同一份设置重新读取。

- [榜单备份转换](src/exchange/rankArchive.ts)按平台来源编号和统计日映射原版的 `ew-local-rank/kv`。站外作品编号不参与本地书库编号重排。原始快照与计算行一起保存，导出时核对两者是否一致，未修改的数据保留封面、链接和抓取说明。[榜单恢复状态](src/state/rankTransfer.ts)从固定来源目录选择文件，沿用平台文件端口。主库提交成功后才写入，逐文件核对写前和写后内容，出现错误按逆序尝试恢复未被再次修改的文件。榜单和主库分开提交，结果页会报告榜单异常。

- [榜单趋势解读](src/state/rankReport.ts)按榜单页创建，由应用入口注入会话、文本模型偏好和经过授权与调用记录包装的服务。分析面板传入已计算的分类分布与变化。纯函数 [rankReportMessages](src/core/rankReport.ts) 以当前页和分析结果组成系统、用户两段消息，比例用全部分类计数作分母。请求使用独立取消信号，换页、筛选和离开时丢弃旧响应。调用摘要归到榜单风向，报告正文留在页面内存，不调用写作助手的选区或工作流历史。

- [作品窗口](src/core/rankBook.ts)按平台、域名和数字书号生成 HTTPS 地址及窗口标识。[榜单状态](src/state/charts.ts)通过桌面端口交给 [NSH 独立窗口](src/platform/rankBook.tsx)。同一标识聚焦已有窗口。网页使用隔离存储，按站点限制导航，没有接入写作数据或脚本消息处理。
- [封面解析](src/core/rankCover.ts)只接收各平台对应的图片主机。番茄先按书号读取初始 JSON，再回退到图片标签。榜单状态用本次请求的封面地址集合决定自动加载范围。此集合随榜单重置清空，不写入历史或备份。显示前重新验证地址。
- [竞品选择](src/state/charts.ts)独立保存添加时的书目，按书号关联当前榜单。未命中时只显示书目信息。分析面板以选择和当前排名的计算结果作为对比快照，书目或排名上下文变化后隐藏旧图。导入时缺少书号的记录会尝试从作品链接提取编号。仍缺号时只用标题作为行标识，禁用该记录参与竞品选择。
- [分析计算](src/core/rankAnalysis.ts)以各来源历史为输入。分布逐条统计，趋势按日期和书号保留最好名次。榜单表格的在读人数排序不参与计算。标签和竞品的截止日分别取本地今天和统计日期。[面板状态](src/state/rankAnalysis.ts)只在打开时读取同频道记录，切换来源或关闭时使旧请求失效，按选择快照保留竞品结果。[图表](src/overlays/RankPlots.tsx)处理绘制、图例和悬停，[面板](src/overlays/RankAnalysis.tsx)负责布局和命令。

- [CSV 序列化](src/core/charts.ts)接收已排名的筛选结果，[文件名](src/core/feedback.ts)与反馈共用平台、频道及榜单名称。[窗口状态](src/state/charts.ts)在点击时固定结果，保存期间禁用重复点击，筛选改变时清理提示。macOS 从[入口](macos/App.tsx)注入桌面端口。NSH 的 [RankExport](ext/inkboat-native/src/rank_export.rs) 在主队列异步打开 NSSavePanel，确认后校验文件类型并用 NSData 原子写入。脚本只能提交建议文件名和内容，接收成功、取消或错误。用户选择的地址留在原生模块内。便携版沿用应用数据目录和文件定位功能。

- [全部分类](src/core/fanqieAggregate.ts)分别计算各来源最新视图和按日样本，复用单分类文件。汇总代码只用于界面选择，不能作为远程来源或缓存名。[批量读取](src/state/fanqieBatch.ts)通过既有服务与存储端口逐分类读取和保存，窗口状态核对请求编号和取消状态。[榜单筛选](src/overlays/RankFilters.tsx)负责范围确认与操作反馈。见[原生实测](evidence/nsh-213-round52/README.md)。

- 故事线由 `core/storyCanvas.ts` 完成坐标换算。侧栏、全屏与独立窗口共享 `state/stories.ts`，窗口句柄经 `state/panes.ts` 和 `platform/panes.ts` 传递。切换作品、关闭窗口和迟到的模型建议按各自归属处理。
- 故事状态通过 `state/storyLedger.ts` 选择章节、核对补记和更正。选用范文和手改例经过 `core/proseSamples.ts` 的来源检查，开启学习后只跟踪新采用的模型稿。编写窗口保留编辑来源，跳过粘贴和无法确认的跨段修改。
- `state/charts.ts` 管理来源、日期、缓存与导出。解析器独立于页面。番茄滚动使用临时网页，起点与七猫仅按既定入口请求，遇到验证页停止。样本保存在本机，云端解读复用发送前核对流程。

## 建书、分卷与正文

- [自动生文控制](src/state/workflow.ts)在 application 内按窗口创建，按作品对象持有执行器。关闭侧栏只结束控件展示，关闭窗口时由 [closing](src/state/closing.ts) 中断请求、保存已到达的片段，随后等待主副本。全库只持久化 [任务数据](src/core/workflowTask.ts)。重开看到运行中状态但没有对应执行器时显示中断，由作者决定是否续写。
- [写作执行器](src/state/workflowWriter.ts)在请求前等待书库写入，发出请求及接收回复时核对作品、任务、当前章与前章版本。按章固定模型及运行配置。进度快照间隔约 300 毫秒，正文断点间隔约 2 秒。阶段切换、暂停或中断时额外保存。模型调用归属始终取发起作品。
- [分卷调度](src/core/workflowPlanning.ts)、[写作材料](src/core/workflowMaterials.ts)、[质检](src/core/workflowQuality.ts)和[故事状态](src/core/workflowStory.ts)都是独立的领域逻辑。同任务内可引用具有原文依据且书章版本一致的上一章索引，跨任务共享仍由作者核对。段落候选绑定书章、版本及 UTF-16 偏移。
- [侧栏](src/overlays/WorkflowRail.tsx)根据编辑区宽度选择停靠或浮层。规则和作品设置只提交改动字段，防止旧表单覆盖后台生成时新加的规则。卷章修改经由目录及材料服务，回收后按照最终卷名重挂规划。原格式交换由 [workflowImport](src/core/workflowImport.ts) 读取明确的生文标记，保留旧库中不识别的原始资料。

- `core/creationDraft.ts` 限定 `save_creation_draft` 的新书字段。预览与作者确认在 `overlays/AgentCreation.tsx`，`state/creationDraft.ts` 把采用及创建作品放在同一次书库修改里，保留原书会话。合并全库时 `core/identity.ts` 重新关联已创建作品的本地编号。
- `core/planOutline.ts` 读取逐行大纲和原版两种卷章 JSON。同一份输入同时提供嵌套和独立章节表时使用嵌套列表。建书时章节只接收能够匹配的规划。`core/queue.ts` 构造本次逐章生成的预览。作者手动追加的章节按卷内已有编号独立计算。

## 工具分派和资料写回

- [改稿控制器](src/state/revisions.ts)在生成和采用时核对目标章节。富文本和选段候选把原排版及替换范围计入指纹，普通整章沿用旧指纹。旧候选无法越过当前会话、分支或工作流锁。修改候选不会写入正式正文。
- [重复选段定位](src/core/proseBrief.ts)记录不重叠匹配的起点。[选择窗口](src/overlays/PassageChoice.tsx)按页生成上下文。序号和来源版本由本机状态写入，不属于模型参数。确认位置后再确认简报，生成前后复核读章结果或候选修订号。采用与手动编辑共用 [mergeRuns](src/core/textBlocks.ts)，保持相邻同样式节点和原生编辑器一致。见[重复选段实测](evidence/nsh-213-round49/README.md)。
- [排版映射](src/core/revisionFormat.ts)通过 [textBlocks](src/core/textBlocks.ts) 把 UTF-16 范围对应到段落。只保留选段外文字的标记，禁止把不匹配的局部改写升级为整章覆盖。确认采用后，原排版快照、正文、字数和候选决定在一次书库修改中提交。[传输限制](src/core/agentLimits.ts)只对章节写作扩大请求容量。见[桌面实测](evidence/nsh-213-round48/README.md)。

- [工具目录](src/core/toolCatalog.ts)集中声明参数和长度上限。[参数解析](src/core/toolCall.ts)把原版三个分组入口解析为具体操作，保留提供方最初的工具名和参数，两种传输在下一轮均能原样匹配。[作品查询](src/core/bookTools.ts)只读当前传入的数据。工具名称、原版来源和已知差异见[离线审计](evidence/nsh-213-round6/agent-coverage.md)。
- [对话控制器](src/state/bookAgent.ts)接收按窗口注入的会话、技能、资料目录、榜单和封面服务。询问、模型回传、采用分开处理。对话、分支、作品、输入内容或书库修订号变化后，旧授权失效。生成选段和独立文本只传已预览简报。候选采用前正文不变。
- [资料索引](src/core/materialIndex.ts)把作品内的引用转换为工具编号。[资料候选](src/core/materials.ts)保存目标与关联项的版本。[修订](src/core/materialRevision.ts)复用已有会话节点，不能借修订更换所属作品或改动关联目标。[批量采用](src/state/materialBatch.ts)会先在内存副本试写，整批通过才修改正式书库。
- [章节计划](src/core/chapterPlans.ts)预先计算卷尾可用章节和增量，写入时重新核对，保留用户正在编辑的章节。工作区的 [目录状态](src/state/writingDirectory.ts)与[章节信息](src/state/sectionInfo.ts)复用相同的数据。JSON 和 ZIP 交换保留 summary、planMeta 及未解释的源字段。
- [榜单审核](src/state/rankingTools.ts)分别处理本机历史、可联网范围和回传确认。[文风取样](src/core/styleExamples.ts)与[拆书查询](src/core/readBreakdown.ts)只读取满足授权和版本条件的记录。读取技能使用库内文件，路径不映射到任意系统目录。封面服务遵循固定本机接口，网络模型只接收核准的文本上下文。

## 会话任务与暂停恢复

- [任务记录](src/core/agentTasks.ts)定义视图、允许操作与事件。每条任务记录属于本书的一个会话。[会话控制](src/core/agentControl.ts)对照原版的 pi_run_control.rs，按版本区分当前暂停的工作和旧任务。恢复要求版本一致。开始新要求时保留旧的暂停记录，明确选择单项时只释放该项。
- [任务调度](src/state/agentTasks.ts)由 [studio](src/state/studio.ts) 按窗口创建。各任务运行器报告进度和完成事件。回传前检查当前书籍、会话、分支、模型、输入状态和任务是否仍有效。打开或重载页面本身不会发起模型调用。关闭窗口时先中断请求，再由 [closing](src/state/closing.ts) 等待主副本写入。
- [逐章连写](src/state/agentBatch.ts)在请求前持久化计划及本轮目标。[候选校验](src/state/agentBatchDraft.ts)核对候选来源、分支、章号和正文指纹。[自动回合](src/core/agentStep.ts)限制可执行工具。正式写入仍经 [revisions](src/state/revisions.ts) 确认，采用事件仅唤醒对应目标。自动生文、手动队列和 Agent 连写互斥。
- [封面任务](src/state/agentCoverQueue.ts)在简报确认后登记本机请求，按启动回合、作品、会话和撤销状态核对返回结果。[图像适配器](src/state/agentCovers.ts)复用 NSH 的解码与画布合成。结果页持有打开时所见书封，确认时再检查是否有其他编辑。
- [任务卡](src/overlays/AgentTasks.tsx)只调用窗口状态。[审阅面板](src/overlays/AgentTaskPane.tsx)按编号定位任务及候选，切换会话或结果改变时关闭。内部提示通过结构化事件区分，在侧栏、回复和搜索中使用作者原题或简短标签。详见[验证记录](evidence/nsh-213-round9/README.md)。

## Agent 附件与后台研究任务

- 按 Nex 的入口、状态、工作区、浮层和原生扩展分层。作品与当前会话由 [studio](src/state/studio.ts) 绑定。[bookAgent](src/state/bookAgent.ts) 只推进对话、作者决定和工具回传。选择范围、生成计划和正文指纹分别在 [researchTask](src/core/researchTask.ts) 和 [researchPlan](src/core/researchPlan.ts) 中验证。
- [附件](src/state/attachments.ts)从用户选取的文档提取原文，按作品号、书库标识、会话和随机键写入[独立原子文件](src/persistence/piAttachments.ts)。应用内编号不作为磁盘路径。永久删除会话时同步撤销映射和任务，存盘失败时尝试在原文件未被其他进程修改的条件下恢复。合并书库时清除新副本的设备关联。
- [任务运行器](src/state/researchTasks.ts)按会话保留检查点、来源版本和本机模型。进度写入可推进对话核对版本，发送前仍重算已读内容、技能和问题。最终保存技能会使旧核对失效。切书后用量仍记入发起作品。重新打开时只恢复为暂停。
- [技能文件](src/core/skillFile.ts)将文件夹和元数据解析为静态文本。[技能脚本](src/core/skillScript.ts)严格检查选中技能、直属文件和参数。macOS 上的[独立计算环境](ext/inkboat-native/src/scripts.rs)使用 QuickJS 0.15.1 绑定，每次批准新建一个运行时。它与 Pi 的 Node 进程分离，不注入 NSH、网络、磁盘或模块加载器。执行结果通过长度和字段校验后留待作者核对。

## 正文编辑、历史与资料画布

- [查找核心](src/core/bookFind.ts)在纯文本 UTF-16 坐标中匹配。[段落投影](src/core/textBlocks.ts)将位置映射到富文本节点。替换时只重建相关行内内容，保留段落、列表和未命中的标记。每批变更先记录作品、章节顺序、正文、时间、保护状态和富文本内容，确认时逐章复核，未命中章也在复核范围内。
- [查找状态](src/state/findReplace.ts)按窗口持有查询、游标、全书结果和批量替换确认。全书搜索先排空保存队列，分批扫描时检查作品和请求是否仍有效。查找词或作品变化时，旧请求不能再更新界面。[查找浮窗](src/overlays/FindReplace.tsx)负责快捷键和位置。[富文本组件](src/workspace/Typeset.tsx)通过原生视图取得命中行的位置，再用[遮挡计算](src/core/findPlacement.ts)让浮窗避开文字。
- [正文编辑器](src/workspace/RichDraft.ts)通过独立的 NSH 插件分别绘制缩进、查找标记、角色与设定名称以及敏感词提示。多段纯文本不依赖持久化格式来显示段距。查找、关闭浮窗和切换章节不会把标记写回章节。格式不可无损往返时继续使用普通输入框。普通输入法组词期间不切换编辑器。
- [版本规则](src/core/chapterVersions.ts)计算停笔留版条件并校验元数据。[稿件用例](src/state/manuscript.ts)合并同章操作，在切章和关闭前提交待留版内容。[版本窗口](src/workspace/History.tsx)从[差异计算](src/core/historyDiff.ts)取得行号和变化区间。旧库中位置相同的正文、格式和版本元数据一同保留，恢复时核对当前修订，避免覆盖后写入的稿件。
- [人物坐标](src/core/characterCanvas.ts)与[关系画布](src/overlays/WritingLoreCanvas.tsx)分离。[资料图文](src/core/referenceTreeRich.ts)与[编辑视图](src/overlays/ReferenceTreeEditing.tsx)分别负责内容转换和原生编辑操作。原始内容用于本机保存和明确选择的导出，提供给资料检索和模型上下文的文本会排除图片和链接地址。

[第十一轮同稿对照与复测](evidence/nsh-213-round11/README.md)

## 正文标注、排版偏好与续写位置

- [名称匹配](src/core/entityHighlights.ts)用前缀树按最长名称识别姓名、别名和设定标题。同名资料按角色和设定分组。偏移采用 UTF-16。[窗口状态](src/state/entityHighlights.ts)限定作品、可用资料与本书取消项。[正文视图](src/workspace/RichDraft.ts)将匹配范围投影到文字节点，悬停时根据原生坐标找到[资料卡](src/overlays/EntityHover.tsx)。标注不生成章节格式或历史。超过 1024 处匹配时，按原生文档坐标二分选出当前屏幕及上下缓冲区的名称，滚动每帧至多提交一次装饰。悬停仍查完整索引。取消最后一个名称后继续使用当前编辑会话，保留撤销栈和滚动位置。
- [纯文本视图](src/workspace/PlainEntities.tsx)与富文本共用作品索引和浮卡状态。原生 Input 保持输入、选区和撤销的所有权。透明 Text 提供实际行片段，[坐标计算](src/core/plainEntityLayout.ts)按 UTF-16 映射换行、跨行名称与代理对，二分定位可见行，再按行宽校正字符位置。Canvas 和鼠标共用同一组矩形。切换章节、滚动和组合输入时关闭旧浮卡。见[桌面实测](evidence/nsh-213-round47/README.md)。
- [交换适配](src/exchange/entityHighlights.ts)读写原版 ZIP 的 `ew-writing-entity-highlight-dismissed`。只更新发生变化的作品。合并时[编号分配](src/exchange/combine.ts)保留双方已删除作品遗留的高亮编号，防止旧记录误归新书。
- [内置与自定义词库](src/core/lexicon.ts)统一文字检测、停用和分类规则。[检查窗口](src/overlays/SensitiveCheck.tsx)保存发起检测的章与原文，定位前检查结果是否过期。首批正文标注限制为 2,000 处。
- [纸张计算](src/core/paperLayout.ts)给出行格、字号与自然段范围。[段落专注](src/workspace/FocusLine.tsx)优先使用原生富文本坐标，在普通输入模式用字体测量折行。[字体面板](src/workspace/WritingFont.tsx)和[偏好面板](src/workspace/WritingPreferences.tsx)锚定工具栏按钮。
- [备份位置转换](src/exchange/archivePositions.ts)复用正文选区映射。恢复前只读取原始设置，追加时先分配本机书号，再依原书章编号找到 ProseMirror 插入点。书库提交后由 [位置队列](src/state/writingPosition.ts)合并记录和开关。单独保存失败时报告书库已经恢复。导出从当前窗口取得一次快照，按最终分配的书章编号写回各批次，再由合包层重排编号。位置不写入书稿 JSON。
- [书章键和位置校验](src/core/writingPosition.ts)、[本机保存队列](src/state/writingPosition.ts)与[原生光标和视口恢复](src/workspace/WritingPosition.ts)分层。只存键、偏移量、长度与时间。切章和关闭时排空待写入项。排版面板返回时优先保留当前选择，避免旧记录在下一帧覆盖选区。

[第十二轮同稿对照与复测](evidence/nsh-213-round12/README.md)

## 自动生文与人工编辑

- [规则函数](src/core/workflowLocks.ts)分别判断本章内容、作品目录和主动改稿是否可写。[任务状态](src/state/workflow.ts)以当前窗口的运行记录和章节对象判定实际写入目标，排队期间预留待生成章。重开恢复为中断或待确认，避免旧库中的运行标记长期阻止编辑。
- [应用入口](src/state/application.ts)把三个查询绑定到[会话](src/state/session.ts)。[工作流视图](src/overlays/WorkflowView.tsx)提供普通编辑和工作流模式的切换信号。收起任务栏不会改变工作模式。手动改稿和目录命令在提交点重新检查，生成器自己的写入继续核对章稿版本与所引用的前文。
- [编辑器](src/workspace/Editor.tsx)与[排版页](src/workspace/Typeset.tsx)按实际章节切换输入状态。普通输入框若仍报告只读期间的键盘改动，会用当前原稿重建输入框。[撤销历史](src/workspace/DraftHistory.ts)、[正文提交](src/state/manuscript.ts)、[查找替换](src/state/findReplace.ts)和[候选采用](src/state/revisions.ts)均在写入时复核。候选被拦截后仍可保留，解锁时会再次核对来源。

[自动生文期间的界面和命令复核](evidence/nsh-213-round13/README.md)

## 快速取名、画师和图片模型

- [取名规则](src/core/naming.ts)复刻七类条件、指令展开和回复解析。[取名会话](src/state/naming.ts)按书与类别保存临时条件。请求完成时重查作品、任务、条件和系统指令。插入借用原有原生编辑器和撤销栈，统计沿用正文 AI 写入标记。
- [图像端点](src/core/imageModels.ts)从本机接口和既有供应商预设构建固定地址。[设备配置](src/state/imageModels.ts)只保存模型代码、名称、启用状态和默认项。列表查询和生成请求通过 [services/image.ts](src/services/image.ts) 分别发出。云端服务共用 [remote](src/state/remote.ts) 的逐次核对。模型清单使用 GET，生成请求按经核对的字节 POST。图片仅允许直接返回或从同源地址下载，下载不转发密钥。
- [画师](src/state/artist.ts)区分未保存预览与已入库图像，取消、换书或关闭后丢弃迟到回复。主文件写入失败时，只回滚本次图库修改。副本失败时保留已写入的主文件并提示。封面制作有独立的临时模型选择，绑定封面通过同一个图库写入函数保存。其他书或已移入回收站的绑定不能接收旧任务结果。
- [图库交换](src/exchange/artist.ts)按书号解析原版的 ai-images 表和 Blob。旧库未投影的记录、未知字段和仍有引用的附件保留。重复导入时重分配冲突的书号、图片 ID 和附件路径。[本地导出](src/persistence/artistExport.ts)将单图或当前已加载的历史记录写入应用目录。

[同稿对照与验证范围](evidence/nsh-213-round14/README.md)

## 设置窗口与统计

[设置中心](src/overlays/SettingsCenter.tsx)由 Workspace 挂载。commands 打开窗口时先提交输入法以外的待写正文，保留底层页面、当前章节和选区。设置导航负责分区切换、滚动复位和弹窗关闭。听书核对复用 SpeechReview，避免隐藏父弹窗时中止待确认的试听。各设置卡片从 [CenterParts](src/settings/CenterParts.tsx) 取得配色、控件和布局约定。

[settingsDraft](src/state/settingsDraft.ts)在打开时复制可暂存字段。保存前检查当前书库、变化的字段和目录，持久化字体及写作位置，随后只合入改动过的书库字段。词库、桌宠、播放偏好、缓存管理及模型调用独立处理。主库失败会尝试回滚。副本失败时保留主库，提示用户重试。不同存储之间没有跨文件事务，进程被强制终止时仍可能出现部分写入。[故障注入](tests/nsh/SettingsCenter.test.tsx)覆盖主库故障、设备偏好恢复失败和副本重试。

[wordCount](src/core/wordCount.ts)定义两种 UTF-16 计数。可变章节以对象和正文内容共同校验缓存。编辑增量、日账和来源统计同时维护两个数值。切换偏好只决定显示结果。旧日账缺失的字段保持未知。ZIP 与 SQLite 转换使用相同的正文计数，原包中无法安全合并的统计拒绝覆盖。见[计数和交换测试](tests/wordCount.spec.mjs)。

[AI 调用记录](evidence/nsh-213-round76/README.md)沿用 Nex 的分层思路。核心层 `records` 负责筛选、同号去重与最近 1,000 条上限。交换层 `recordArchive` 读写原版 `ew-local-ai-records/records` 表，仅转换带类型的调用。状态层 `createRecords` 将普通写入与恢复排在同一队列中，写后核对，失败则尝试还原旧值。覆盖前按快照路径保存本机记录。完整备份只在首批写入设备账本。会话预览保存在 WeakMap，导入的预览与主动开启保存后的预览随调用记录持久化，微信消息与原始错误不进入预览。微信收发摘要仅在本次连接可见，收发消息与授权沿用用户确认流程。

[设置对照与验证范围](evidence/nsh-213-round15/README.md)

## 模型管理与按用途选用模型

- 设置页按 Nex 的分工保留视图、状态、服务边界。[ModelManager](src/settings/ModelManager.tsx)组合九项默认用途、列表、编辑和删除确认。「更多连接设置」保留旧的手填、发现和行内续写入口。页面状态由 [modelManager](src/state/modelManager.ts) 管理，编辑、试连、取消和密钥草稿由 [modelComposer](src/state/modelComposer.ts) 管理，离开页面会中止在途探测。
- [modelSlots](src/state/modelSlots.ts) 和 [sceneModels](src/state/sceneModels.ts) 区分设备保存的选择、写作时手填的模型和自动选择。工作流建书不继承首个启用项。规划和旧版对话选项可独立修改。现有单书方案、运行中任务与送审草稿不会因全局设置被重写。
- [modelProfiles](src/state/modelProfiles.ts) 保存文字记录，[imageModels](src/state/imageModels.ts) 保存图像记录及选择。更名或删除时，[modelPreference](src/state/modelPreference.ts) 先逐项核对旧值，再写入并读回。只有全部确认后才发布内存变动。中途失败则反向核查并恢复，检测到冲突时锁定相关设置。底层键值存储无法保证突然断电时的多键事务。
- [modelExtras](src/core/modelExtras.ts) 校验采样与思考字段。模型清单由 [textModels](src/services/textModels.ts) 和图像服务获取。外部请求只使用已配置的端点，由 [remote](src/state/remote.ts) 在进程内管理临时密钥与逐次授权。微信模型辅助只起草当前所选消息的回复，发送与起草独立确认。

[十六组画面对照与验证范围](evidence/nsh-213-round16/README.md)

## 提示词管理与 Markdown 工作文件

- [外观迁移](evidence/nsh-213-round72/README.md)由 `exchange/skinArchive` 映射原版设置和图片记录。窗口内的 `state/customSkin` 负责原生解码，`persistence/localSkin` 按内容摘要单独保存恢复图片并校验回读。旧快照和新书库可引用不同图片。主库提交后才清空旧显示缓存并重新加载。多个批次合成整库时仅首批写入当前图片。
- [整库备份与恢复](evidence/nsh-213-round71/README.md)通过 `core/prompts/documents` 统一文件名、文本编码和大小检查。`exchange/promptArchive` 处理 ZIP 条目与场景校验。`state/promptFiles` 等待已有写入完成，`persistence/promptSync` 在主库提交前准备变更，主库持久化后才逐一比对并发布文件。`platform/promptDocument` 从应用工作目录逐级检查子目录，分开处理内置场景、补充文档和移出的旧文件。

- [PromptScenes](src/overlays/PromptScenes.tsx)、[PromptSections](src/overlays/PromptSections.tsx) 和 [PromptEditor](src/overlays/PromptEditor.tsx) 分别组织分组页、按段预览和编辑弹窗。搜索、筛选和文件操作单独放在 [PromptTools](src/overlays/PromptTools.tsx)。页面信号在 [promptScenes](src/state/promptScenes.ts) 内创建。编辑器的临时值与书库已保存的值分开，关闭、替换草稿、单段及整组恢复分别确认。
- [resolve](src/core/prompts/resolve.ts) 按场景和段名取值并校验变量。应用只做一次变量代入，保留零温度。各个请求构造器继续限定可用材料和返回结构。拆解确认前重新核对章序、材料、提示词和温度。Agent 的拆书与蒸馏中断后还会核对对应场景版本，避免续跑时混用两套指令。
- [promptFiles](src/state/promptFiles.ts) 串行处理写回。启动时 [session](src/state/session.ts) 完成书库校验后才准备工作文件，主副冲突或修复失败时跳过。外部改动只在书库主副写入确认后推进基线。设置界面、导入和取名器共用同一写回流程。关闭窗口前等待待写操作。
- [working](src/core/prompts/working.ts) 负责完整 Markdown 校验与替换，[promptSync](src/persistence/promptSync.ts) 保存文件和书库两份指纹，[promptDocument](src/platform/promptDocument.ts) 限定写入目录与内置场景标识。写前暂存和比对，重命名后读回。外部程序仍可能在最后一次比对与重命名之间写入。独立的时间戳导出目录不参与重开同步。

[按场景核对调用范围](evidence/nsh-213-round17/coverage.md) · [画面对照与验证](evidence/nsh-213-round17/README.md)

## 正文划词和改写

- [Editor](src/workspace/Editor.tsx) 和 [Typeset](src/workspace/Typeset.tsx) 将原生光标、富文本首尾位置和滚动偏移归一到正文区域。[selectionPlacement](src/core/selectionPlacement.ts) 根据选区、浮层和视口尺寸选择上方或下方，限制横向范围。[SelectionMenu](src/workspace/SelectionMenu.tsx) 采用绝对定位，子面板切换不会把正文向下挤。
- [selection](src/state/selection.ts) 保持有效区间，允许绑定界面关闭菜单后继续使用锚点。[selectionRoutes](src/state/selectionRoutes.ts) 将当前选区交给侧栏或预填 Agent 新对话，复用现有章节与时间线标识。普通侧栏点击会应用各工具的最小宽度，绑定入口沿用已保存的宽度。
- [inlinePrompt](src/core/prompts/inlineRewrite.ts) 复用同一套划词模板和温度，将上下文限制在本章。[inlineRewrite](src/state/inlineRewrite.ts) 由每个活动选区菜单独立持有。服务沿用模型配置、记录与远程授权，控制器在切换选区、停止或卸载时取消。生成完成时核对作品、正文版本、选区和工作流权限，只有完整且有效的结果才能进入审阅。
- [library](src/core/library.ts) 按已知 UTF-16 区间处理富文本，避免最短差异把重复字符的改动移到另一个样式段。无法保留的格式会阻止替换。[正文改写规则](src/core/rewriteReview.ts)维护原文和改写后的两份区间，作者继续写作时同步映射两份正文。若修改与高亮重叠、重复字导致位置不唯一或样式无法验证，则结束跟踪。
- [审阅状态](src/state/rewriteReview.ts)由当前窗口持有，独立于划词菜单。替换时保存原稿快照、双口径 AI 净增及结果。采纳只结束审阅。废弃还原正文、格式和本次字数，移除本次生成记录。[DraftHistory](src/workspace/DraftHistory.ts)绑定每次改写和废弃的统计回放函数，撤销及重做沿用生成日，不会记成手动输入。
- [RichDraft](src/workspace/RichDraft.ts)把正文区间映射为按段划分的原生文档装饰，不把高亮写入书库或导出文件。[审阅卡](src/workspace/RewriteReview.tsx)根据首个高亮位置和当前视口定位。当前书稿与快照按原有主副本机制保存，临时区间、撤销栈和卡片随会话销毁。

[划词菜单复测](evidence/nsh-213-round18/README.md) · [原位审阅复测](evidence/nsh-213-round19/README.md)

## 写作计时与每日计划

- [应用组装](src/state/application.ts)按窗口注入[计划状态](src/state/writingPlan.ts)。[正文写入](src/state/manuscript.ts)在普通与富文本输入的共同入口报告按键编辑。计时与字数独立，计时使用[纯函数](src/core/writingPlan.ts)折算停顿，字数沿用已有书库日账和本次写作记录。设置只更新非模型目标。浮窗坐标保存在本机独立键，计时不写入作品。
- [底栏](src/workspace/StatusBar.tsx)、[写作退出确认](src/workspace/WritingExit.tsx)和[码字记录](src/workspace/WritingPlan.tsx)读取同一份进度。浮窗可拖动，只在显示时每秒刷新。[墨环](src/workspace/PlanInk.tsx)将原项目的 WebP 笔触遮罩与实时进度合成。只有[每日计划设置](src/workspace/WritingPlanSettings.tsx)使用模态对话框。
- [正文输入](src/workspace/Editor.tsx)在第一次分段时等本批编辑结束，核对章节、组词状态和光标位置后，通知[段落编辑器](src/workspace/RichDraft.ts)重新判断能否原位显示。缩进和段距由视图表达。普通输入与段内编辑继续共用[撤销记录](src/workspace/DraftHistory.ts)，不向正文插入空格或额外换行。

[码字记录复测与已知差异](evidence/nsh-213-round20/README.md)

## 书架和写作台的背景

- [配色与透明度](src/core/skin.ts)定义四套颜色及两次绘制后的不透明度。[背景和选图面板](src/workspace/Skin.tsx)用原生 Image 与 Canvas 绘制过滤后的壁纸和纸纹。[写作台](src/workspace/Workspace.tsx)单独给信笺与护眼主题加半透明纸面。[提示条](src/workspace/DeskNotice.tsx)由工作区呈现，恢复光标时不会改变正文排版。
- [换肤状态](src/state/customSkin.ts)在书库就绪后按选择读取本机文件。选图前记住当前偏好对象，在解码、保存和应用时再次确认。切换到内置图时释放图片，清除已有数据。[本机图片仓库](src/persistence/localSkin.ts)只读取固定文件名，无数据目录的测试环境使用独立键。
- [图片校验](src/core/artistImage.ts)共用格式和尺寸检查，分开设置画师与换肤的字节上限。平台通过[桌面接口](src/persistence/ports.ts)提供选图、解码尺寸与原子写入。原有工具区的 2 MiB [内嵌纸张](src/state/paper.ts)随全库保存，写入和删除均独立于本机壁纸。

[界面与磁盘读写复测](evidence/nsh-213-round21/README.md)

## 作品列表、封面和听书记录

- [作品目录](src/core/catalog.ts)在分组筛选前计算搜索命中数。[我的作品](src/overlays/MyBooks.tsx)按窗口高度与列数分批显示，只有作品区滚动。选择分组、排序、搜索或切换视图时回到首批。普通写作[确认退出](src/workspace/WritingExit.tsx)先等待当前版本保存，再经现有命令入口打开我的作品。
- [封面排版](src/core/bookCover.ts)计算竖排分栏、字号与滤色。[原生封面](src/overlays/BookArt.tsx)在首页和作品列表共用，同[壁纸选择](src/overlays/Wallpaper.ts)读取同一个本机图像。默认封面不往书稿写入背景副本。
- [最近听书](src/state/listeningHistory.ts)按窗口创建，借用[写作位置](src/core/writingPosition.ts)的章标识，保存本机书号、建书时间、章标识、索引、正文起点标记和访问时间。每书一条，最多 100 本。载入时跳过距今超过 180 天的记录，兼容无时间戳的旧记录。命中时先检查原索引，调序后单次遍历恢复同名章的顺序。页内播放位置仍随各章保存。书架只显示在当前书库能找到的目标，关闭应用时等候本机记录写完。

[书架与作品管理实测](evidence/nsh-213-round22/README.md)

## 听书与朗读设置

- [听书迁移](evidence/nsh-213-round73/README.md)由 [core/listeningPosition](src/core/listeningPosition.ts) 在清洗文本与原稿的 UTF-16 偏移之间转换。签名相同时采用句子序号，改稿后先找片段，再尝试清洗后的偏移。[exchange/listeningArchive](src/exchange/listeningArchive.ts) 读取原包中的作品与章节编号，导入分配本机书号后才生成听书记录。导出时沿用实际分配的目录编号。目录已听标记独立于当前播放位置。
- [state/reading](src/state/reading.ts) 在主库替换前按快照路径摘要保存听书历史、控制选项与音频参数。主库写入成功后才更新窗口与本机存储，写入不完整时在结果页提示。语音服务密钥与缓存音频不从本机播放器导出。

- [分句](src/core/reading.ts)返回 UTF-16 起点，识别中文引号、段落和软断句，不改动原稿。[正文排版](src/core/listenLayout.ts)计算行、句片段和纵向坐标。[正文视图](src/overlays/ListenTranscript.tsx)按行渲染，达到 200 行后只挂载视区及邻近行。切章先回页首，同章跳句再跟随光标。
- [朗读状态](src/state/reading.ts)区分章题、第一句正文和本章结束。书库里的章内偏移继续使用原字段，标题和正文都在偏移零时由听书记录区分。听书页切章不修改写作索引。写作台内的朗读使用当前编辑章。返回书架会停止朗读，当前定时留在窗口状态中，默认行为由 `listening.controls.v1` 恢复。
- [听书页](src/overlays/ListenPage.tsx)管理专注、快捷键和返回操作。[播放器](src/overlays/ListenControls.tsx)、[目录与朗读面板](src/overlays/ListenPanel.tsx)及[云端配置](src/overlays/ListenProfiles.tsx)共用朗读状态。只有[桌面适配器](src/platform/desktop.ts)调用系统音色列表命令，测试宿主通过端口替换播放操作。
- [语音配置迁移](evidence/nsh-213-round74/README.md)复用听书快照。[core/speechPresets](src/core/speechPresets.ts)按编号合并、迁移旧版砚舟编号并限制持久化字段。[exchange/speechArchive](src/exchange/speechArchive.ts)映射原版独立服务文件和旧 audio 模型。原服务地址只用于匹配预设，实际合成与核对弹窗共用 `speechEndpoint`。切换百炼地域清空当前配置的凭据和音频缓存。恢复时清除先前窗口的语音草稿和凭据。
- [云端状态](src/state/cloudSpeech.ts)将命名配置写入 `listening.voices.v1`。服务、模型、音色、格式和超时属于配置。凭据只在内存中按配置隔离。正文音频缓存按配置与文本区分，窗口内总计最多 32 MiB。发送核对通过后，[合成服务](src/services/speech.ts)才向预设地址发请求。窗口关闭时等候控制项、听书位置和云端配置的待写队列。

[听书实测](evidence/nsh-213-round23/README.md)

## 查找与替换

参考 Nex 的 `src/overlays/FindBar.tsx` 将输入框、导航按钮、快捷键与销毁时的清理留在[浮窗](src/overlays/FindReplace.tsx)。[查找状态](src/state/findReplace.ts)在窗口内保留本书的查找词、替换词和全书匹配结果，关闭浮窗取消在途搜索，换书或离开写作台清空。输入框回车在跳转后仍保留焦点。原生编辑器只负责显示命中、设置选区和滚动，手动选区与导航选区分别处理。

- [正文索引](src/core/bookFind.ts)使用 UTF-16 偏移，按目录顺序统计，不跨段落和硬换行。标题、资料和回收站内容不参与。全书确认前后核对章节、正文、排版和保护状态，原稿变动后阻止旧批次提交。
- [定位规则](src/core/findPlacement.ts)按命中首行与浮窗的相对位置，先尝试将正文滚到有空间的一侧。遇到文首或文末滚动受限时，再移动浮窗。[排版宿主](src/workspace/Typeset.tsx)在滚动前重查挂载状态与选区，防止前一章的异步定位影响当前章。
- 单处与本章替换通过 [manuscript](src/state/manuscript.ts) 的编辑器端口提交。由 [DraftHistory](src/workspace/DraftHistory.ts) 为一次命令记录一个步骤，按文本版本保存原有选区偏移。[Editor](src/workspace/Editor.tsx) 在还原后的首次排版重测选区，再显示浮动菜单。更改文档或手动重选后，原选区不再生效。全书替换沿用批量提交和逐章历史恢复。

[查找与替换实测](evidence/nsh-213-round24/README.md)

## 章标题与长章滚动

沿用 Nex 的 `src/workspace/layout.ts` 分离几何计算与视图的做法。[滚动范围与滑块](src/core/chapterScroll.ts)只依赖位置、内容高度和视区高度。[章节导航](src/workspace/ChapterNavigation.tsx)处理页边滚轮、滑块拖动、回顶动画和隐藏计时器。重新选章或打开取词时取消当前动画，回顶过程中可用滚轮中止。右侧滑块位于正文列外，选择菜单仍可跨过列边界。

- [工作区](src/workspace/Workspace.tsx)把整张稿纸的宽度提供给[编辑器](src/workspace/Editor.tsx)，文字列继续按行宽设置居中。章标题单独编辑，位置随滚动偏移变化，不会进入正文、撤销步骤或正文匹配计数。
- [富文本](src/workspace/Typeset.tsx)通过内容内边距预留标题、间隔和章尾空白。原生行框与命中坐标已包含标题高度。[普通输入](src/workspace/Typewriter.ts)由外层滚动容器提供留白，光标坐标先加正文起点再减滚动量。段落专注、选区菜单、取词、输入动效及打字机基准线都使用相同视区。
- [排版计算](src/core/paperLayout.ts)保留精确倍数 fontLineHeight 及兼容旧库的整点 lineHeight。[写作台状态](src/state/desk.ts)根据当前屏幕的 pixelRatio 计算行高，手机预览直接使用原始倍数。分数行高按可见段落的原生起点对齐网格。
- 正文使用稿件字号和行高。[普通输入](src/workspace/Editor.tsx)和辅助文本关闭 NSH 的界面文字缩放，RichEditor 的字号与行高抵消 fontScale，段间距及[行格](src/workspace/Paper.tsx)直接采用布局点。[专注段](src/workspace/FocusLine.tsx)在 Input 仅返回选区时测量前文，收到原生光标坐标后停止测量前文。
- [书写位置](src/workspace/WritingPosition.ts)记录整页滚动量和独立的 UTF-16 光标位置。[本机记录](src/core/writingPosition.ts)中的 contentSize 按 ProseMirror 文档结构计数，用于判断旧位置是否仍可用。没有该字段的旧记录继续按纯文字长度 docSize 比较。[查找状态](src/state/findReplace.ts)收起全书列表时保留当前命中来源。[高亮](src/workspace/RichDraft.ts)在选区刚好等于命中范围时只绘制一层选区背景。

[四十一组对照与验收记录](evidence/nsh-213-round25/README.md)

## 自动补全与快捷续写

沿用 Nex 的 `src/workspace/Toolbar.tsx` 与 `src/state/commands.ts` 分工。视图处理布局和交互，命令层按当前焦点分派动作，生成状态与编辑历史独立管理。

- [补全浮窗](src/workspace/CompletionPopover.tsx)读取[补全设置](src/state/completionSettings.ts)。设备开关按顺序写入 `ew_ai_copilot_config`，覆盖选择仅在当前作品会话中有效。跟随默认时解析 `text_assist`。旧的单章入口单独绑定模型，沿用当前正文编辑器。
- [补全位置](src/core/copilot.ts)限定在最后一个有内容的段落末尾或后面的空段。建议携带原稿和光标偏移，显示和采纳前再次核对。[富文本视图](src/workspace/Typeset.tsx)在回复到达和滚动时重新测量坐标。[续写事务](src/state/continuation.ts)按原位置插入，保留尾部空段。Tab 采纳、撤销和重做时，在文档挂载后恢复视口，长回复优先保证新光标可见。
- [自动补全](src/state/copilot.ts)检查本机模型、章节归属、光标、输入变化与停笔间隔，完整返回后才交给[原位建议](src/workspace/Ghost.tsx)。[写作提示词](src/core/prompts/writing.ts)从最近一到两段中截取至多三句、220 个 UTF-16 码元，场景锚点至多两句、160 个码元。[角色匹配](src/core/prompts/completionCharacters.ts)只取命中的角色，保留同名与别名歧义。
- [命令](src/state/commands.ts)在正文聚焦且未在查找时，将 ⌘/ 和 Alt+/ 交给[快捷续写](src/state/continuation.ts)。选区优先打开划词菜单。⌘⇧/ 保留草稿入口。云端调用仍需逐次核对。
- 快捷续写和 Tab 采纳共用[正文编辑器](src/workspace/Editor.tsx)的一次历史操作。流式接口给出累计文本，每步以最初的光标、正文和格式重新计算插入结果，只记入字数差。首次跨段时通知[富文本编辑器](src/workspace/RichDraft.ts)更新段落布局。已接收的文字可以一次撤销或重做。换章、换模型、锁定或作者改稿会使旧操作失效，后续分片不得覆盖新稿。

[十三组对照与验收记录](evidence/nsh-213-round26/README.md)

## 停笔挑战与恢复

沿用 Nex 工作区和交互层的组织方式。计时、音频和原生视图分别由应用实例、宿主和写作台管理。

- [challenge.ts](src/state/challenge.ts) 从书库读取秒数。有效作品、章节或时限切换时重计，输入、点击和[快捷命令](src/state/commands.ts)共用活动入口。自动生文、退出保存、确认窗口等状态由 [Workspace](src/workspace/Workspace.tsx) 判断。计时器只更新窗口状态，只有主动选档会修改书库偏好。
- [WritingPreferences](src/workspace/WritingPreferences.tsx) 与设置总览使用同一选择方法。选中项边框由两点改为一点，补足内边距以免五个按钮切换时横向移动。[ChallengeLayer](src/workspace/ChallengeLayer.tsx) 在原有编辑器上方显示倒数与粒子。着色器处理下方工作区，动态提醒单独绘制，避免合成层缓存第一帧。停用动效时保留静态倒数和提醒，缺少着色器时使用平台滤镜。
- [wave.ts](src/core/wave.ts) 将单声道采样写成 PCM。打字音效和[挑战声音](src/core/challengeSound.ts)分别生成波形。[sound.ts](src/platform/sound.ts) 只在挑战生效时准备三段音频，退出后作废迟到的解码结果。恢复写作时停止爆炸声。
- [挑战测试](tests/nsh/Challenge.test.tsx) 使用可控时钟。另在原生窗口按实际时间运行两轮倒数，并核对 [17 组截图和主副本](evidence/nsh-213-round27/README.md)。模型表单的启用错误也已与 [候选请求进度](src/state/copilot.ts) 分开，避免编辑器失焦清掉表单提示或切换模型后保留旧错误。

## 全屏写作与窗口还原

参考 [Nex](https://github.com/huacnlee/nex) 的 `App.tsx` 和 `src/state/commands.ts`，由窗口状态决定控件显示，系统保留的全屏快捷键交给宿主处理。[application.ts](src/state/application.ts) 为每个应用实例取得一次窗口接口，传给[全屏控制器](src/state/writingScreen.ts)。书库不保存临时窗口模式。

- [工具栏](src/workspace/Toolbar.tsx)和[偏好](src/workspace/WritingPreferences.tsx)共用切换操作。按钮跟随实际窗口模式，切换期间忽略重复请求。系统拒绝或四秒没有响应时提示重试。全屏专注会额外收起侧栏，段落专注单独控制。
- 控制器记住进入前的普通或最大化模式，以及哪次操作请求了全屏。离开作品时只撤销由本次写作请求的全屏。若还在等待进入动画，收到进入事件后再还原。退出专注也会保留此前已经开启的整窗全屏。
- 切换前检查输入法组词。查找框未打开时，[manuscript.ts](src/state/manuscript.ts) 通过[编辑器](src/workspace/Editor.tsx)恢复插入点。普通输入和富文本编辑共用正文状态。窗口变高无需重建章节或新增一次编辑历史。
- [交互测试](tests/nsh/WritingScreen.test.tsx)和[窗口模拟](tests/nsh/WritingScreenProbe.tsx)覆盖窄窗、跨章、输入法、请求异常与延迟事件。[桌面记录](evidence/nsh-213-round28/README.md)包含 macOS 两次全屏和两次还原的窗口尺寸、键盘输入及主副本回读。

## 手机预览与双向滚动

参考 [Nex](https://github.com/huacnlee/nex) 的 `src/overlays/FindBar.tsx` 与 `src/state/ui.ts`，把局部界面状态放在挂载的视图中，编辑器与面板通过应用实例交换位置。

- [WritingPanel](src/overlays/WritingPanel.tsx) 挂载 [Phone](src/overlays/Phone.tsx)。屏形和用户选定的宽度随书库保存，拖动中的尺寸和进度只在视图中存在。[PhoneFrame](src/overlays/PhoneFrame.tsx) 管理三种屏形的开孔、状态栏和分钟时钟，卸载时回收定时器。
- 预览按自然段去掉首尾空白，跳过空行，重复的段落各自保留。阅读字号和行高抵消界面缩放。每段按原始行高与实测高度之差修正下一段的起点，避免原生文本取整产生累积误差。主题色和书架封面共用 [skin.ts](src/core/skin.ts) 的混色计算。
- [RichDraft](src/workspace/RichDraft.ts) 在打开预览时保留多段编辑器和原有撤销栈。[Editor](src/workspace/Editor.tsx) 在侧栏关闭期间仍向 [readingScroll](src/state/readingScroll.ts) 报告位置。单段由外层滚动容器定位，多段由 [Typeset](src/workspace/Typeset.tsx) 调用 `setScrollOffset`。两边按各自可滚动高度换算位置，忽略程序发起的滚动回报。独立窗口只共享文稿和设置。
- [专项测试](tests/nsh/Phone.test.tsx)覆盖单段、多段、切章、面板开合、重排、滑块和重启。[写作位置](tests/nsh/WritingPosition.test.tsx)还检查同章滚动与持久化偏移。[验收记录](evidence/nsh-213-round29/README.md)含原版元素矩形和 NSH 控件读数。

## 敏感词与正文标记

沿用 Nex 的 `src/state/settings.ts` 与 `src/settings/GeneralPage.tsx` 的分工。数据和扫描计时在窗口实例中管理，设置页只处理输入、分类和提示。

- [词库](src/core/lexicon.ts)保留旧版空白、逗号、顿号分隔。单条添加需要保留分隔符时，`quotedTerms` 启用带引号的短语，并转义已有的字面引号。旧书库缺省为关闭。删除最后一个需要引号的词条后恢复旧格式。检查面板和[工作流质检](src/core/workflowQuality.ts)使用同一套按词计数规则。
- [检测状态](src/state/sensitive.ts)把词库、章对象和清空事件作为 `linkedSignal` 的重置条件。画线与状态栏共享结果，编辑期间仅在停笔 1.2 秒后发现新词。清空正文、离开写作台和切换章节会取消上一次定时。打开逐处检查时按当前稿件立即扫描。
- [富文本标记](src/workspace/RichDraft.ts)只在各文本节点内绘制临时波浪线。[单行原生输入](src/workspace/PlainSensitiveMarks.tsx)在同一滚动区内用不可交互的透明文字绘制下划线，保留输入法和撤销栈。每个词按不重叠的次数计数，绘制取所有重叠区间的并集。见[实测](evidence/nsh-213-round30/README.md)。

## 全库灵感与作品速记

沿用 Nex 的窗口状态与视图分工。每个窗口在 [application](src/state/application.ts) 创建一份 [quickNote](src/state/quickNote.ts)。首页、[素材页](src/state/inspiration.ts)和[写作侧栏](src/state/inspirationPanel.ts)各自维护编辑状态和筛选条件，共享书库对象与 [inspiration](src/core/inspiration.ts) 的标签、排序及更新规则。

- 旧库缺失 `Library.inspirations` 时补空集合。原作品的卡片与 `syncJot` 留在原处。聚合查询使用原对象，更新时按归属写入，防止同名作品串写。首页开始编辑时保存原对象和原文，若另一面板已改动同一条则另存为新灵感。
- [InspirationInput](src/overlays/InspirationInput.tsx)负责光标、输入法状态及候选键盘处理。原生候选按钮不抢输入框焦点。焦点移开或准备关窗时提交首页便签，素材卡片和右栏按 600 毫秒防抖。独立条目随主库、副本和增量清单保存。
- [原版格式转换](src/exchange/inspirations.ts)读取 ZIP 或 SQLite 的 `ew-local-inspirations`。编号仅在同一来源、同一批次内有效。重复追加同批作品时，[identity](src/core/identity.ts)为新副本重分配批次，灵感随之更新。导出同批原包时仅修改匹配的行，合并导出时对重号项分配新负编号。详见[复测](evidence/nsh-213-round31/README.md)。

## 章节历史与关窗

- 参考 Nex 的 `src/state/shell.ts` 将可选项与当前选择放在状态层。[导航](src/state/navigation.ts)把正在查看历史的章与编辑索引分开。[历史状态](src/state/chapterHistory.ts)持有书和章的引用，以版本号和时间排序，确认时复核正文、章名、格式、历史和写入权限。[历史界面](src/workspace/History.tsx)负责布局、拖动和差异行呈现。
- [文稿命令](src/state/manuscript.ts)在一次编辑内保存恢复前的稿件、应用选中版本并切换章节。即使已有同文手动快照也保留本次回退记录。主副文件的保存结果满足本次修订要求后才提示成功。工具栏、目录入口和受工作流保护章节共用同一操作路径。
- 保存快捷键与底栏按钮共用文稿保存命令。[关窗决策](src/state/closing.ts)在打断工作流前记录当前章及其写入状态，等待位置保存后复核再留版。窗口事件和退出请求共用[宿主桥](src/platform/closing.ts)里的在途决策。见[原生关窗、写入失败和重试](evidence/nsh-213-round32/README.md)。

## 正文快捷键与对话引用

- 参考 Nex 的 `src/state/commands.ts`，[窗口命令](src/state/commands.ts)核对当前面板、焦点和输入法状态。[正文](src/workspace/Editor.tsx)在取得焦点时绑定引用、撤销与重做。[取词窗](src/overlays/WordLibraryPicker.tsx)接管自己的方向键、回车与 Esc。
- [编辑历史](src/workspace/DraftHistory.ts)按章和文稿版本关联替换前的选区与插入后的光标，不将临时位置写入书库。原生文本控件重建时，正文视图在下一帧核对当前章、正文和焦点后恢复位置。
- [引用状态](src/state/miaobi.ts)保存章、标题、正文快照及起止位置。快捷键加入的全文与手动关联章节分别呈现。[纯函数](src/core/miaobi.ts)生成段落标签与提示词，发送前复核快照。[右栏状态](src/state/writingPanels.ts)只在当前书的妙笔打开时记录临时展开状态。见[原生操作及差异](evidence/nsh-213-round33/README.md)。

## 妙笔会话与历史浮层

- 采用 Nex 窗口状态和视图分工的做法。[会话状态](src/state/miaobi.ts)按书保存对话，分别记录打开侧栏时的显示顺序、当前会话和未发送问题。新建先进入空白状态，首次发送时才分配记录。改名更新时间，下一次载入再重排。删除确认以具体会话与消息为准，提交前重新核对所属关系。
- 每次请求绑定作品、会话和中断控制器。中断前只将已收到的部分写入发起会话，迟到结果必须通过同一组归属检查。取消远端授权会回退临时提问、会话和引用。[会话测试](tests/nsh/Miaobi.test.tsx)覆盖切换、取消、重新生成、草稿和恢复。
- [历史浮层](src/overlays/MiaobiHistory.tsx)使用 NSH Overlay 跟随工具栏按钮定位，删除确认在写作台窗口居中。[写作台](src/workspace/Workspace.tsx)把侧栏是否挂载与实际宽度分开计算，调整窗口时保留当前面板和浮层。见[实测](evidence/nsh-213-round34/README.md)。
