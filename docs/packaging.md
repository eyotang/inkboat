# 桌面打包与验收

按 Metra 的原生构建矩阵分配三类主机，Ubuntu 与 Omarchy 共享 Linux x64 环境。砚舟使用 NSH 0.10.1 和 Node.js 26。在仓库根目录运行，确保 `nsh` 在 PATH 中。下载与 SHA-256 见 [desktop.yml](../.github/workflows/desktop.yml)。构建前可用 `node scripts/package-native.mjs --target all --plan` 查看实际版本的文件名。

| 主机 | 构建命令 | 产物和安装 |
| --- | --- | --- |
| Apple Silicon Mac | `node scripts/package-native.mjs --target macos` | 打开 DMG 将「InkBoat.app」（中文显示为「砚舟」）拖到 Applications，或解压 ZIP |
| Windows x64 | `node scripts/package-native.mjs --target windows` | 运行安装 EXE，或解压整个便携 ZIP 后打开「砚舟.exe」 |
| Ubuntu 24.04 x64 | `node scripts/package-native.mjs --target ubuntu` | 运行 `sudo apt install ./release-assets/*-ubuntu-amd64.deb`，从应用菜单或 `inkboat` 启动 |
| Linux x64 | `node scripts/package-native.mjs --target omarchy` | 在 Omarchy 上解压 tar.gz，进入解压目录执行 `sh install.sh`，从启动器打开砚舟 |

默认写入 `release-assets/`。已有同名包时改用 `--output <新目录>`。在目标主机用相同命令加 `--verify` 验证文件与摘要。将三台主机上的产物与对应的 `.sha256` 放在同一目录后执行以下命令。

```sh
node scripts/package-native.mjs --target all --verify --output release-assets
```

### 旧版书库迁移

从 1.0.3 起，应用标识使用 `local.inkboat.nsh`。升级前请先从旧版导出完整备份。macOS 上，在替换旧应用前退出砚舟，在源码根目录运行 `bash scripts/migrate-macos.sh`。脚本从旧版 InkBoat.app 读取数据目录标识，复制并核对书库，保留原目录。应用仍在运行、目录含符号链接或目标已经存在时会停止。旧应用已移走时，可把旧应用包的路径作为参数传入。其他系统需在新版本中导入备份。

### macOS 首次安装

确认安装包来自砚舟发布页，并核对同名 `.sha256` 文件。打开 DMG 或解压 ZIP，将「InkBoat.app」（中文显示为「砚舟」）拖入「应用程序」。本版未经 Apple 公证。若首次打开时系统因隔离标记阻止启动，确认信任该版本后，在「终端」运行以下命令，再打开砚舟。

```sh
xattr -dr com.apple.quarantine "/Applications/InkBoat.app"
```

此命令仅移除砚舟应用包的隔离标记。若校验不符或系统提示存在恶意软件，请停止安装。

## 平台依赖

- macOS 需要 Xcode 命令行工具、Rust 和 Cargo。[原生脚本](../scripts/package-macos.sh)从本机读取 Pi 1.3.0 和 Node 22.21.1，也可设置 `INKBOAT_PI_ROOT`。CI 从已校验的砚舟 v1.0.0 包提取同一运行时。使用临时签名，未经 Apple 公证。仅构建 arm64。
- Windows 需要 Inno Setup 6，NSH 生成安装脚本并调用 ISCC。按用户安装，当前未签名。便携包必须保留 exe 旁的 nsh 目录。
- Ubuntu 使用 dpkg-deb，运行依赖 GTK 4.14+、WebKitGTK 6.0 和 sqlite3。Omarchy 需要 gtk4、webkitgtk-6.0 和 sqlite。Omarchy 是独立写作应用，使用桌面入口，在 `$XDG_DATA_HOME` 或默认的 `~/.local/share` 下安装。再次运行安装脚本可升级。用 `sh install.sh --uninstall` 移除程序和入口，保留应用数据。
- Win32 和 GTK 使用[桌面入口](../packaging/App.tsx)。没有 macOS 版的 Pi 子进程、AppKit 备份目录、跨进程锁、系统朗读和原生导出面板。Windows 缺少系统 sqlite3 导出通道。两者均不支持 macOS 的大文件外部写入通道。不要用真实书库进行跨平台迁移测试。

## 验收与发布

工作流允许手动触发、验证分支推送和版本标签触发。标签必须等于 `v` 加应用版本。源码和工具链分开获取，每台主机验证产物后上传，汇总任务检查六份文件及其摘要。macOS 检查签名、ZIP 和磁盘映像，Windows 执行静默安装与启动、检查便携包，Linux 安装 DEB、检查动态库及桌面入口，并在 Xvfb 下启动两个包。Omarchy 还需在真实会话验证启动器、字体、输入法、缩放、重启及卸载后数据保留。

推送版本标签时，若存在 `docs/releases/<标签>.md`，工作流会在汇总通过后创建 GitHub Release 草稿，校验六个包及六份摘要的远端哈希，等待手动发布。没有说明文件时仅上传 Actions 产物。GitHub Release 可能改写中文文件名。正式上传使用 `InkBoat` 前缀和唯一的平台与架构后缀，保留中文显示标签，并重新核对服务器文件名与摘要。工作流不会修改已有 Release。
