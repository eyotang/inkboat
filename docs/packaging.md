# 桌面打包与验收

按 Metra 的原生构建矩阵分配三类主机，Ubuntu 与 Omarchy 共享 Linux x64 环境。砚舟使用 NSH 0.10.1、Node.js 26、Rust/Cargo 和 Go 1.26。在仓库根目录运行，确保 `nsh` 在 PATH 中。下载与 SHA-256 见 [desktop.yml](../.github/workflows/desktop.yml)。构建前可用 `node scripts/package-native.mjs --target all --plan` 查看实际版本的文件名。

| 主机 | 构建命令 | 产物和安装 |
| --- | --- | --- |
| Apple Silicon Mac | `node scripts/package-native.mjs --target macos` | 打开 DMG 将「InkBoat.app」（中文显示为「砚舟」）拖到 Applications，或解压 ZIP |
| Windows x64 | `node scripts/package-native.mjs --target windows` | 运行安装 EXE，或解压整个便携 ZIP 后打开「砚舟.exe」 |
| Ubuntu 24.04 x64 | `node scripts/package-native.mjs --target ubuntu` | 运行 `sudo apt install ./release-assets/*-ubuntu-amd64.deb`，从应用菜单或 `inkboat` 启动 |
| Linux x64 | `INKBOAT_REQUIRE_PIPEWIRE=1 node scripts/package-native.mjs --target omarchy` | 在 Omarchy 上解压 tar.gz，进入解压目录执行 `sh install.sh`，从启动器打开砚舟 |

默认写入 `release-assets/`。已有同名包时改用 `--output <新目录>`。在目标主机用相同命令加 `--verify` 验证文件与摘要。将三台主机上的产物与对应的 `.sha256` 放在同一目录后执行以下命令。

```sh
node scripts/package-native.mjs --target all --verify --output release-assets
```

打包可对照本机 Metra 的 [原生打包](../../Metra/scripts/package-native.mjs)、[Omarchy 打包](../../Metra/scripts/package-omarchy.mjs)和[构建矩阵](../../Metra/.github/workflows/ci.yml)。砚舟不依赖 Metra 或 Tauri。版本发布、失败恢复与发布后检查按[发布清单](releasing.md)执行。

### 旧版书库迁移

从 1.0.3 起，应用标识使用 `local.inkboat.nsh`。升级前请先从旧版导出完整备份。macOS 上，在替换旧应用前退出砚舟，在源码根目录运行 `bash scripts/migrate-macos.sh`。脚本从旧版 InkBoat.app 读取数据目录标识，复制并核对书库，保留原目录。应用仍在运行、目录含符号链接或目标已经存在时会停止。旧应用已移走时，可把旧应用包的路径作为参数传入。其他系统需在新版本中导入备份。

### macOS 首次安装

确认安装包来自砚舟发布页，并核对同名 `.sha256` 文件。打开 DMG 或解压 ZIP，将「InkBoat.app」（中文显示为「砚舟」）拖入「应用程序」。本版未经 Apple 公证。若首次打开时系统因隔离标记阻止启动，确认信任该版本后，在「终端」运行以下命令，再打开砚舟。

```sh
xattr -dr com.apple.quarantine "/Applications/InkBoat.app"
```

此命令仅移除砚舟应用包的隔离标记。若校验不符或系统提示存在恶意软件，请停止安装。

## 平台依赖

- macOS 需要 Xcode 命令行工具、Rust 和 Cargo。[原生脚本](../scripts/package-macos.sh)从本机读取 Pi 1.3.0 和 Node 22.21.1，也可设置 `INKBOAT_PI_ROOT`。CI 从已校验的砚舟 v1.0.13 macOS ZIP提取同一运行时。使用临时签名，未经 Apple 公证。仅构建 arm64。
- Windows 需要 Inno Setup 6，NSH 生成安装脚本并调用 ISCC。按用户安装，当前未签名。便携包必须保留 exe 旁的 nsh 目录。
- Ubuntu 使用 dpkg-deb，运行依赖 GTK 4.14+、WebKitGTK 6.0 和 sqlite3。Omarchy 需要 gtk4、webkitgtk-6.0、sqlite、glib2 和 alsa-lib，播放语音还需下述组件。Omarchy 是独立写作应用，使用桌面入口，在 `$XDG_DATA_HOME` 或默认的 `~/.local/share` 下安装。再次运行安装脚本可升级。用 `sh install.sh --uninstall` 移除程序和入口，保留应用数据。
- Win32 和 GTK 使用[桌面入口](../packaging/App.tsx)。没有 macOS 版的 Pi 子进程、AppKit 备份目录、跨进程锁、系统朗读和原生导出面板。Windows 缺少系统 sqlite3 导出通道。两者均不支持 macOS 的大文件外部写入通道。不要用真实书库进行跨平台迁移测试。

### 桌面灵感录音

两套桌面打包入口均注入 `inkboat-voice`。普通 `App.tsx` 是不带录音模块的便携入口。录音无需网络，也无需向网页授予麦克风权限。

- macOS 用 AVFoundation 申请录音权限，Audio Queue 从默认输入设备取样。[打包脚本](../scripts/package-macos.sh)在最终签名前写入并校验 `NSMicrophoneUsageDescription`。没有用途说明时模块拒绝请求权限。
- Windows 用 WinMM 的 WAVE_MAPPER 录制默认输入。若打不开，请检查系统隐私设置中的桌面应用麦克风权限、默认设备和占用情况。
- Ubuntu 与 Omarchy 用 ALSA 的 `default` 采集端。构建需要 ALSA 开发文件，Ubuntu 24.04 的运行依赖为 `libasound2t64`，Omarchy 需要 `alsa-lib`。使用 PipeWire 或 PulseAudio 时，系统需将 ALSA 默认输入路由到可用麦克风。

在「灵感素材」中点击「麦克风录音」才会申请权限和打开设备。附件上限 4 MiB 包含 WAV 文件头，最长约 2 分 11 秒。停止或达到上限只生成本书草稿，取消和中断丢弃本次采样。已有导入附件时先保存或移除，避免覆盖。

### Linux 灵感语音

Linux 正式构建需要 `pkg-config`、ALSA 开发文件和 PipeWire 0.3.65 以上开发文件（Ubuntu 24.04 使用 `libasound2-dev` 和 `libpipewire-0.3-dev`）。原生矩阵在编译 inkboat-voice 时核对实际 rustc 参数。两个包均须编入 `inkboat_pw`，Omarchy 还须编入 `inkboat_require_pw` 并通过输出和观测接口的链接检查。Omarchy 构建与加 `--verify` 核包均使用表中的环境变量。Ubuntu 构建请移除该变量，设成 0 也会开启严格模式。核包检查版本和摘要，不能单凭核包确认编译选项或实际出声。

在 Ubuntu 24.04，录音和标准 PCM 直出直接链接 ALSA。DEB 将 `libasound2t64` 列为 Pre-Depends，使旧更新器执行 `dpkg -i` 时在缺少该库的情况下先拒绝解包，保留旧版。安装或补齐依赖请使用表中的 apt 命令。若系统关闭了推荐依赖，请另核 `libpipewire-0.3-0t64`、`libgstreamer-plugins-base1.0-0` 和下列插件。

等速编码音频通过 appsink 和 `libgstapp-1.0.so.0` 向本次播放的 PipeWire 流送样。请核对 `libpipewire-0.3.so.0`、用户会话及查看自身连接的权限。Omarchy 严格包若无法建立自持输出或确认观测能力，会提示检查运行库或连接观测，不会切回自动输出。Ubuntu 兼容包可在送样前改用自动输出，或在观测不可用时继续播放，此时不能据此确认断链监测有效。变速朗读仍用自动输出。验证本流时，先连接、撤下全部目标再接回，核对“当前无音频输出”出现、撤下及停止可用。没有同代路由证据时不能根据静音判断断链。

Omarchy 需提供 `libpipewire`、`gstreamer`、`gst-plugins-base` 和 `gst-plugins-good`。Ubuntu 的 DEB 在 Recommends 中列出 `gstreamer1.0-tools`、`gstreamer1.0-plugins-base` 和 `gstreamer1.0-plugins-good`。PDF 和扫描件另需 Poppler、Tesseract 中英文语言包，旧 DOC 另需 Antiword。dpkg -i 不会补装推荐包，通过安装验收后仍需分别核验识别和音频。安装前可在 Omarchy 解包目录运行下方命令，仅核对插件，不会安装程序或系统包。正常安装也会检查并提示，插件缺失仍可使用文字功能。安装脚本在替换旧版前用 ldd 检查启动所需的动态库，检查失败或缺库时保留原版。

```sh
sh install.sh --check-audio
```

[Arch 的 gst-plugins-good 文件清单](https://archlinux.org/packages/extra/x86_64/gst-plugins-good/files/)包含 [wavparse](https://gstreamer.freedesktop.org/documentation/wavparse/index.html) 与 [MP3 解码器](https://gstreamer.freedesktop.org/documentation/mpg123/index.html)。Linux 规范 16 kHz 单声道 PCM16LE WAV 使用内存直出，无需 wavparse。其余语音和云端朗读由桌面包的 inkboat-voice 将字节交给 GIO 内存流，再经 GStreamer 的 giostreamsrc 和 decodebin 播放。使用无扩展开发入口时请切到带桥桌面包。若播放管线解析器明确报告缺少 autoaudiosink，请补齐 gst-plugins-good 并重启。若无法确定原因，播放失败后才会调用 `/usr/bin/gst-inspect-1.0` 作辅助检查。该检查和 `sh install.sh --check-audio` 都覆盖 giostreamsrc、decodebin、audioconvert、audioresample、volume 和 autoaudiosink。安装脚本另查 appsink。自检还检查 WAV 的 wavparse、MP3 的 mpegaudioparse 及 mpg123audiodec 或 avdec_mp3。应用内只追加当前格式的检查。命令行自检依赖 timeout，工具不可用或超时会单独提示。检查使用固定插件名，不传文件和内容。检查进程与播放器可见的插件可能不同，检查结果仅用于排错，不会拦截播放或自动安装插件。补齐组件后重新打开砚舟并试听。若检查通过但听不到声音，请分别检查 PipeWire 或 PulseAudio 输出、应用静音与设备选择。插件检查不能替代实际出声验收。

试听或播放时，只有当前语音显示启动状态和停止按钮。启动后 5 秒内没有正向进度且未自然结束，或播放途中连续 20 秒进度没有前进，将停止该次播放并提示重试。持续前进的长音频没有总时长限制。失败后的插件诊断最多等待 1.2 秒，检查超时不代表缺少插件。验收时请分别检查缺插件、通过自定义路径加载插件、长音频、手动停止和两张卡切换。

试听、已存语音和合成朗读不再写出临时音频。macOS 打包版用 AVAudioPlayer 的数据初始化接口，Windows 打包版用 WinRT 内存流，Linux 桌面包使用上述直出或 GIO 内存流。Linux 无扩展入口保留导入和保存，播放需使用带语音桥的桌面包。macOS 无扩展入口保留导入和保存，播放时提示改用[带语音桥的开发入口](DEVELOPMENT.md#运行与打包)。请用合成输入分别验收播放进度、停止、切换、长音频与冷启播放。播放器销毁回执只反映播放器的处理结果，无法单独确认物理端点状态。

旧版没有为临时音频留下可靠的归属凭据。启动检查仅提示可能遗留的副本，不按路径删除文件或标记。应用数据目录顶层超过 24 小时的 `speech-<UUIDv4>.mp3` 或 `.wav` 仍按原大小、格式和活跃标记规则识别。没有提示也不能证明目录无残留。复验请使用新建私有目录和合成样本。


## 验收与发布

工作流允许手动触发、验证分支推送和版本标签触发。标签必须等于 `v` 加应用版本。源码和工具链分开获取，每台主机编译内置的更新模块并验证产物后上传，汇总任务检查六份文件及其摘要。macOS 检查签名、ZIP 和磁盘映像，Windows 执行静默安装与启动、检查便携包，Linux 安装 DEB、检查动态库及桌面入口，并在 Xvfb 下启动两个包。Omarchy 还需在真实会话验证启动器、字体、输入法、缩放、重启及卸载后数据保留。

推送版本标签时，若存在 `docs/releases/<标签>.md`，工作流会在汇总通过后创建 GitHub Release 草稿，校验六个包、六份摘要和两份签名更新文件的远端哈希，等待手动发布。没有说明文件时仅上传 Actions 产物。GitHub Release 可能改写中文文件名。正式上传使用 `InkBoat` 前缀和唯一的平台与架构后缀，保留中文显示标签，并重新核对服务器文件名与摘要。工作流不会修改已有 Release。

## 应用内更新

应用安装包从 `macos/App.tsx` 或 `packaging/App.tsx` 注入 [NSH 原生模块](../ext/inkboat-updater/src/lib.rs)。打包时 Cargo 用本机 Go 编译内嵌助手，运行时无需 Go 或 Node。GTK 构建机还需要 GTK 4 和 WebKitGTK 6 的开发包，依赖清单见工作流。开发入口没有安装权限，只能查询发行说明与离线比较版本。

- 标签工作流按 [签名脚本](../scripts/sign-updates.mjs) 生成 `latest.json` 和 64 字节的 `latest.json.sig`。清单使用 UTF-8，Ed25519 对文件原始字节签名。私钥由仓库 Secret `INKBOAT_UPDATE_PRIVATE_KEY` 提供，格式为 PKCS#8 PEM。客户端仅嵌入 [SPKI 公钥](../ext/inkboat-updater/helper/update.pub)。公钥不匹配、文件或摘要异常时禁止发布。修改公钥前应先安排旧版本的信任迁移。不要向分支构建提供签名私钥。
- 先在三台主机各自构建，汇总后执行 `node scripts/package-native.mjs --target all --verify`。需要本地演练时在安全环境注入上述密钥变量，确认标签对应的发行说明存在，再执行 `node scripts/sign-updates.mjs`。不要把密钥写入脚本、命令参数或日志。同一版本的签名与附件必须成套更新。
- 公开更新入口为 `https://app-update.bensetang.workers.dev/inkboat/latest.json`。桌面助手最多等待镜像 5 秒，读取失败时改用 GitHub Releases 的 `latest/download/latest.json`。发现新版才从固定的 `eyotang/inkboat/releases/download/v<版本>/` 下载签名，验签后显示说明。安装包地址只由已校验的版本、平台和文件名构造。下载前重新检查版本，一旦清单改变或验签失败立即停止。
- 客户端匿名读取公开文件，不调用 GitHub API。开发入口仅从镜像读取说明，不提供安装。
- 桌面端书库就绪 3 秒后启动调度，最迟在启动 15 秒后尝试。SQLite 保存更新模式、最近成功时间、重试进度和提醒记录。常规检查间隔 24 小时，唤醒和重新激活仅补查到期任务。检查卡住 45 秒后取消，失败按 1、2、4、6 小时退避，成功后重置。后台检查默认自动下载，侧栏标记，安装必须由用户确认。仅提醒模式不自动下载，手动模式暂停全部后台请求。
- 如需对旧版本提前提醒，可在发版时添加 `docs/releases/v<版本>.nudge.json`，例如 `{"id":"fix-17","minVersion":"1.0.15","maxVersion":"1.0.16"}`。至少指定一个版本边界，包含端点。签名脚本把提醒放入现有清单，无需调整 Worker。客户端每 30 分钟只读镜像，启动、唤醒或激活时最短间隔 5 分钟。命中区间的新 ID 只触发一次提前检查，不能指定下载地址，也不能绕过签名。重试退避期间暂停轮询。
- 已知断网时跳过请求。恢复联网并稳定 30 秒后补查到期或失败的任务，5 分钟内不重复提前重试。NSH 未报告网络类型时，Linux 和 Windows 在离线或失败期间每 10 秒查询本机 IPv4 / IPv6 路由。存在路由不代表服务可达，连接失败仍按退避策略处理。
- 发布正式版后，用本机已登录的 GitHub CLI 执行[同步脚本](../scripts/sync-update-feed.sh)。脚本重新读取当前稳定版，核对签名、版本、GitHub 附件摘要和四个平台的更新文件。只将原始 `latest.json` 同步到 `eyotang/app-update` 的 `inkboat/latest.json`，与其他应用冲突时重新拉取并重试。同内容不提交，草稿和预发布版不触发。
- 使用本机 GitHub 授权，不在 GitHub Actions 增加跨仓库密钥。运行 `bash scripts/sync-update-feed.sh <app-update 的独立干净检出目录>`，需要 Node.js 26 和 jq。检查 app-update 部署结果，并用 `curl -fsS https://app-update.bensetang.workers.dev/inkboat/latest.json | cmp - release-assets/latest.json` 核对公网内容。
- 验签后按系统选择 macOS arm64 ZIP、Windows x64 安装 EXE、Ubuntu amd64 DEB 或 Omarchy x64 tar.gz。下载后核验字节数与 SHA-256。macOS 还会检查应用包签名、标识和版本，在原目录暂存替换，启动命令失败尝试回退。此签名机制不替代 Apple 公证或 Windows 代码签名。Windows 便携版保留手动升级方式。Ubuntu 依赖 pkexec 和 dpkg，Omarchy 只更新带安装标记的用户目录。
- 用户确认安装时先走关闭检查，写入并回读书库快照，刷新 SQLite 并记录目标版本。只有收到安装指令且主进程已退出时助手才安装。下次启动按实际版本显示结果。旧版没有更新模块，首次需手动安装。不要使用真实书库做升级测试。
- 运行 `nsh test tests/nsh/Updater.test.tsx`、`node --test tests/updateSigning.spec.mjs` 和在 `ext/inkboat-updater/helper` 中运行 `go test ./...`。正式验收还应从已安装旧版检查新版本，验证签名失败、取消、磁盘写入失败、管理员拒绝授权、重启版本及书库保留。Omarchy 必须单独实机验收。

### 临时产物配额不足时重建标签

如果 Actions 无法上传临时产物，且该版本还没有 Release 或草稿，可从 main 手动运行 [标签重建工作流](../.github/workflows/release-retry.yml)。工作流只接受当前版本已合入 main 的标签，除工作流和本文外，源码必须完全一致。三台主机均检出标签对应的提交，复用[原生构建矩阵](../.github/workflows/native-build.yml)，将验证过的文件直传未发布的草稿。汇总任务下载六份安装包和摘要，通过校验后签署更新清单并复核远端哈希。失败时保留草稿供检查，不覆盖已有文件。正常分支构建仍只上传 Actions 产物。正式发布仍需授权。
