# 砚舟工程约定

- 保持 NSH 和 Nex 分层，依赖方向与组合入口见 [ARCHITECTURE.md](ARCHITECTURE.md)。macOS 应用包为 `InkBoat.app`，中文显示名称为「砚舟」，下载文件使用 `InkBoat-版本-平台-架构` 命名，macOS 安装说明须包含校验提示和针对「InkBoat.app」的 `xattr` 命令。现有应用 ID 与数据目录保持兼容。
- 修改打包、安装、版本、图标或发布流程时，先读[桌面打包与验收](docs/packaging.md)。参考 Metra 的 [原生打包](../Metra/scripts/package-native.mjs)、[Omarchy 打包](../Metra/scripts/package-omarchy.mjs)和[构建矩阵](../Metra/.github/workflows/ci.yml)。这些相邻仓库链接仅供本机对照，砚舟的构建不依赖 Metra 或 Tauri。
- 四个平台均在交付范围内。macOS arm64 生成 DMG 和 ZIP，Windows x64 生成安装 EXE 和便携 ZIP，Ubuntu amd64 生成 DEB，Omarchy x64 生成含用户安装脚本的 tar.gz。每个文件都附 SHA-256。
- [统一命令](scripts/package-native.mjs)从 [release.ts](src/core/release.ts)读取版本。按[工作流](.github/workflows/desktop.yml)在匹配的主机上构建。不得把 macOS 文件改名冒充其他平台包，不得把仅在 Ubuntu 上验证过的结果写成 Omarchy 实机验收。
- 发版前核对版本标签、原生架构、安装与启动记录，在合并六份产物的目录执行 `node scripts/package-native.mjs --target all --verify`。明确注明签名、公证和平台功能差异。不要将签名密钥、用户书库、构建缓存、安装包提交到 Git。分支构建仅上传 Actions 产物。有同名发布说明的版本标签会在验证通过后创建草稿。正式发布 Release 需用户授权。

## 测试与提示

- Node 测试放在 `tests/*.spec.mjs`，运行 `node --test tests/*.spec.mjs`。NSH 界面测试和模拟窗口放在 `tests/nsh/`，运行 `bash scripts/test-nsh.sh`。原生测试模板放在 `tests/`，不在根目录新增测试文件。
- 提示与确认框使用 [TopPrompt](src/ui/TopPrompt.tsx) 从顶部居中出现，短消息在写作台顶部依次排列。模型测试、配置与刷新在页内完成。菜单和输入建议跟随操作位置。
