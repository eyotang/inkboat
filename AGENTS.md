# 砚舟工程约定

- 保持 NSH 和 Nex 分层，依赖方向与组合入口见 [ARCHITECTURE.md](ARCHITECTURE.md)。macOS 应用包为 `InkBoat.app`，中文显示名称为「砚舟」，下载文件使用 `InkBoat-版本-平台-架构` 命名，macOS 安装说明须包含校验提示和针对「InkBoat.app」的 `xattr` 命令。现有应用 ID 与数据目录保持兼容。
- 修改打包、安装、版本、图标或发布流程时，先读[桌面打包与验收](docs/packaging.md)。参考 Metra 的 [原生打包](../Metra/scripts/package-native.mjs)、[Omarchy 打包](../Metra/scripts/package-omarchy.mjs)和[构建矩阵](../Metra/.github/workflows/ci.yml)。这些相邻仓库链接仅供本机对照，砚舟的构建不依赖 Metra 或 Tauri。
- 四个平台均在交付范围内。macOS arm64 生成 DMG 和 ZIP，Windows x64 生成安装 EXE 和便携 ZIP，Ubuntu amd64 生成 DEB，Omarchy x64 生成含用户安装脚本的 tar.gz。每个文件都附 SHA-256。
- [统一命令](scripts/package-native.mjs)从 [release.ts](src/core/release.ts)读取版本。按[工作流](.github/workflows/desktop.yml)在匹配的主机上构建。不得把 macOS 文件改名冒充其他平台包，不得把仅在 Ubuntu 上验证过的结果写成 Omarchy 实机验收。
- 发版前核对版本标签、原生架构、安装与启动记录，在合并六份产物的目录执行 `node scripts/package-native.mjs --target all --verify`。明确注明签名、公证和平台功能差异。不要将签名密钥、用户书库、构建缓存、安装包提交到 Git。分支构建仅上传 Actions 产物。有同名发布说明的版本标签会在验证通过后创建草稿。正式发布 Release 需用户授权。

## 测试

- Node 测试放在 `tests/*.spec.mjs`，运行 `node --test tests/*.spec.mjs`。NSH 界面测试和模拟窗口放在 `tests/nsh/`，运行 `bash scripts/test-nsh.sh`。原生测试模板放在 `tests/`，不在根目录新增测试文件。

## 顶部 Toast

- 保存、复制、删除等操作的短反馈统一调用 [app.toast.show](src/state/toasts.ts)，传入稳定的功能 ID、消息和可选的 `success` 或 `warning`。已有响应式消息可用 `app.toast.bind` 绑定。避免在底栏、侧栏或按钮旁重复显示同一提示。
- [ToastHost](src/overlays/ToastHost.tsx) 在窗口顶部居中显示，距顶 16px，间距 8px，最多同时显示三条。相同 ID 的消息更新内容并重新计时。普通和成功提示显示 3 秒，警告显示 5 秒。沿用独立计时的旧提示由原模块负责关闭。
- 普通页面复用[工作区](src/workspace/Workspace.tsx)的提示层。需要反馈的 NSH Dialog 在内部挂载 `<ToastHost app={app} modal />`，由最上层弹窗显示。提示不抢焦点、不拦截点击、不挤占页面布局。普通、成功和警告提示的边框统一跟随当前主题的 `inputBorder`，切换主题时同步更新。遵循系统减少动态效果设置。
- 需要用户决定的操作使用 [TopPrompt](src/ui/TopPrompt.tsx) 顶部确认框。持续任务进度、需处理的表单错误和保存失败的恢复操作保留在上下文中。模型配置保存、测试、拉取和刷新使用顶部 Toast 反馈结果，操作和测试详情留在页内，不弹出额外对话框。提示不得包含密钥、正文或模型回复。菜单和输入建议跟随操作位置。
- 修改提示行为时运行[设置中心测试](tests/nsh/SettingsCenter.test.tsx)，用 [Mac 原生预览](scripts/native-settings.mjs) 检查弹窗内外的层级、堆叠和操作穿透。

## 开发验收

- 置前后核实开发版有实际窗口、窗口未最小化且位于可见屏幕内。若仅剩宿主进程而没有窗口，重启对应开发会话并再次核实。
- 每次完成功能或界面修改并通过相关检查后，主动打开包含最新改动的砚舟桌面开发版，置于前台供用户验收。已运行时先确认已加载最新代码，再将窗口置前。使用独立的开发数据目录，保留正式版和用户书库。除非用户另有要求，不启动浏览器预览。

## 提交与推送

- 每次推送前按功能模块整理尚未推送的提交，同一功能的实现、测试和文档合并提交，避免中间修补和无关提交。保留已推送的历史。

- 自更新与签名遵循[应用内更新](docs/packaging.md#应用内更新)。发布草稿需核验六份安装产物、六份摘要和签名清单 `latest.json`、`latest.json.sig`。禁止在仓库、应用、日志或分支产物中存放私钥和下载令牌。
