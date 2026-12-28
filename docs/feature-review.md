# 砚舟 1.0.16 隔离复验

仅使用合成数据。Linux x64 依赖 Node 26、NSH 0.10.1、GTK4、WebKitGTK 6 和音频支持。仓库 CI 的 nsh-linux-x86_64.tar.gz SHA-256 为 2db39dbf996459f477d34d7ab95e730ec4af1902965fd0b6cb9ea34bc1a18ed6。使用受信任的本地 SDK 和缓存。无须登录或安装到正式系统。

在源码根目录执行 `node scripts/offline-review.mjs`，程序打印全新目录，使用桌面布局、独立应用标识和空 HOME，禁用网络和更新。仅生成复验目录可加 `--stage`。要复查落盘，先关闭该实例，进入打印的目录，在同一个终端执行以下命令。

```sh
export HOME="$PWD/home" CFFIXED_USER_HOME="$PWD/home" XDG_DATA_HOME="$PWD/home/data" XDG_CONFIG_HOME="$PWD/home/config" XDG_CACHE_HOME="$PWD/home/cache"
nsh run --target linux
```

原生包另需 Go 1.26、Rust/Cargo 和 .github/workflows/native-build.yml 所列开发包。使用独立输出目录 `node scripts/package-native.mjs --target omarchy --output .tools/review-omarchy`，完成后同命令追加 `--verify`。正常包会启用更新器，仅限断网且隔离的测试用户，不在主账户安装或执行安装脚本。

## 01 灵感收集

- 用独立标签「船灯」和正文「海风」复核旧稿。仅改字并重启，检查本书与共享筛选、写作侧栏、收回、单条分享预览。原先由正文第一个井号生成的标签，随该井号的修改或删除更新。另存的不同标签单独显示，两个标签均可筛选。点「修改独立标签」可单独保存、取消或移除，不改正文。已经被旧版删除且没有副本的标签无法推断。
- 普通单条包仍为 `inkboat-note/1`。有独立标签时使用 `inkboat-note/2`，只多传一个已展示的标签字段。接收端需要新版砚舟或重新导出的离线采集页，旧端会拒绝新格式。手机和桌面均可在转存前移除独立标签。再次导入时核对标签和正文，同文不同标签分别保存。

- 打开「灵感素材」，切到「只看本书」起草带图灵感。回首页再进，复核草稿、图片与筛选范围仍在，点「保存灵感」。切换乙书，确认搜索、侧栏、标签及速记均不展示该内容。回到甲书可编辑。写作侧栏新增仅归本书。「查看全库灵感」只改变列表。保存始终归当前作品。未保存草稿按作品实例在本次运行中保留，退出应用前请先保存。
- 首页加号和失焦速记会标示作品，默认仅本书可见。空书架首次保存会创建提示中的作品。点击「分享此条」核对内容，选择「确认共享到全库」才会创建独立副本。修改原件不影响共享副本。切换作品、切换筛选、改动内容或离开再进入后，需要重新确认。旧版已经写进全库的条目无法判断原始意图，不会自动改写，请自行核对。
- 单个 PNG、JPEG、WebP、WAV、MP3、.inknote 可拖到输入框下面的虚线区。若系统只提供路径或文件不可读，按提示点选文件。请核查文件路径没有变成便签文字。
- 从打印目录的 samples 添加 pixel.png、tone.wav，分别保存并重启查看和播放。附件限 4 MiB，PNG/JPEG/WebP 或 PCM WAV/MP3。原件按内容摘要单独保存，跨设备请用灵感包，旧格式纯文字导出不会搬运附件。
- 用「跨端分享」导入 bad.inknote 后再试 sample.inknote，确认仅预填草稿、保存后去重。卡片「分享此条」确认后仅导出该条文字和原附件，明文可能含定位信息。用导出的手机采集页离线打开包，编辑或录音后传回。麦克风需授权和浏览器支持，不支持时改选系统录音。手机页面无云同步，关闭前需保存文件。
- 自动化运行 `node --test tests/{inspiration,sparkMedia,sparkDependencies,desktopPackaging}.spec.mjs` 和 `for t in Inspiration InspirationPanel QuickNote SparkMedia SparkScope; do nsh test tests/nsh/$t.test.tsx || exit; done`。

## 02 记忆整理

「Agent 写作 → 记忆」可按作者偏好、指定作品事实手动新增、搜索、改写、核对和删除。点「立即整理」「每小时」或「每天」，本机检查同一范围、同一章节生效点内的重复和失效章节，点「核对这条」逐条处理。定时默认关闭，应用运行时每分钟检查是否到期，关闭期间的漏查在重启补做。建议仅记录编号和版本，旧建议不会覆盖编辑。切换到当前作品后可选「AI 辅助整理」另开对话，检查本机预览后取消，勿使用真实模型。自动化使用合成响应验证回传和修改确认。

`node --test tests/{agent-memory,memoryReview}.spec.mjs` 和 `nsh test tests/nsh/PiMemory.test.tsx`。

## 03 写作资源

「Agent 写作 → 写作资源」用名称、标签、正文或出处检索。甲书创建作品私有资源，确认乙书同库查不到、看不到、导出不含该资源。切回甲书允许查找和引用，停用后仍可查看和恢复。作者私有资源仍为作者跨书使用。选中本书资料、共享灵感后返回对话核对引用和输入预览，取消或发送后撤销当轮选择。只带入明确引用的文字，不发送灵感附件。

`node --test tests/{piResources,resourceTools}.spec.mjs` 和 `nsh test tests/nsh/PiResources.test.tsx`。

## 04 拆书与本机识别

「竞品拆书 → 选择文件」或拖入本地文档。TXT、Markdown、DOCX、EPUB 保留原有 50 MB 限制。PDF、扫描图片（PNG、JPEG、WebP）、旧 DOC 限 8 MiB。大文件请拆分。Linux 可执行文件位于 /usr/bin，PDF 需要 Poppler 的 pdftotext 和 pdftoppm，扫描页及图片需要 Tesseract 和 chi_sim、eng 语言包，旧 DOC 需要 antiword。macOS 隔离复验脚本在有 Swift 编译器时使用 PDFKit 与 Vision，常规入口使用 Homebrew 的 Poppler 和 Tesseract，旧 DOC 走系统 textutil。Windows 暂请先转 TXT 或 DOCX。

自动模式保留 PDF 文字层，仅识别空文本页。图文混排、有页码或文字乱码时可启用「PDF 整页识别」。核对识别页数、无文本页和「查看章节预览」的上下页。OCR 可能误读字形，建议在发起拆解前校对。取消或损坏文件不产生部分项目，重复正文沿用已有拆书项目。测试只用合成文件，识别前后均不调用在线 OCR。

在「校对识别文字」中核对页号、OCR 或文字层和原件。混合 PDF 首先定位到扫描页，上一段可回看前页。图片可对照原图，PDF 需同时打开原文件。短行可能是装饰图、页码或正文，逐行预览后再决定是否移除。合并汉字间空格也只预览本段，核对后点「应用到本段」。可撤销上一次调整、手改或还原本段。未应用的预览不写入，手改或换段会退出预览。只有「确认导入正文」才创建项目。识别原文仅在此次校对中保留，导入后请保留原文件以便复核。

`node --test tests/{ocrProof,studyScan,documents,studyImport,studyFingerprint,studyConcurrency,desktopPackaging}.spec.mjs` 和 `for t in Proofing OCRReview ReferenceImport StudyWorkbench Studio; do nsh test tests/nsh/$t.test.tsx || exit; done`。

## 05 书籍检索

从首页「书籍检索」或全局搜索进入。使用 samples/catalog.json 核对导入预览，取消后重试。输入书名「港」、作者「林」只显示北港，清空后可见两条。导入及收藏保存在本地书库内，所有作品可查。手动「加入本书参考」只把选中的书目及来源与版权说明写入界面标示的那部作品。重启复查，移除书目不删除已写入的参考卡。

导入 JSON 需为 UTF-8、1 MiB 内，每批 1 至 500 条，去重后本地最多保留 1000 条。年份可省略。请仅提供获授权的书目，来源与许可按提供方声明显示。示例仅为合成数据。

```json
{"format":"inkboat-catalog/1","books":[{"title":"北港","author":"林岚","year":"2025","source":"测试目录","rights":"合成条目"}]}
```

「查询开放书目」先核对书名、作者和页码，选择「仅查本地」即可退出。只有确认后才会调用 [Open Library 检索接口](https://openlibrary.org/dev/docs/api/search)，每页 12 条，最多查询 50 页，按[使用规范](https://openlibrary.org/developers/api)限制频率。最近 10 次成功结果仅在当前页内缓存 5 分钟，清空条件或离开页面即清除。仅展示书目，来源页需用户主动打开。作品的阅读与使用许可需另行核实。离线复验版禁用联网和外链，自动化仅使用合成响应。

`node --test tests/{bookSearch,home,shell,library}.spec.mjs` 和 `for t in BookSearch HomeRoutes Home GlobalSearch Shell BookShelf ShelfFlow; do nsh test tests/nsh/$t.test.tsx || exit; done`。
