# 开发检查与验收

## 测试

- Node 测试放在 `tests/*.spec.mjs`，运行 `node --test tests/*.spec.mjs`。NSH 界面测试和模拟窗口放在 `tests/nsh/`，运行 `bash scripts/test-nsh.sh`。原生测试模板放在 `tests/`，不在根目录新增测试文件。

### 本地录音的合成测试

在空白临时工作区用 Node 26、NSH 0.10.1 和当前主机的 Rust 工具链运行以下检查。测试不需要真实书库、麦克风或扬声器。

```sh
node --test --test-concurrency=1 tests/sparkRecording.spec.mjs tests/sparkMedia.spec.mjs tests/voicePlayback.spec.mjs
cargo test --locked -j 1 --manifest-path ext/inkboat-voice/Cargo.toml
nsh test tests/nsh/Recording.test.tsx
nsh test tests/nsh/SparkScope.test.tsx
```

Rust 在工作线程边界注入采样，覆盖会话释放、过期授权、无输入超时和容量限制。[NSH 夹具](../tests/nsh/RecordingHarness.tsx)注入先静音、再轻声、再强声、最后回到静音的合成 PCM，播放器只记录收到的音频摘要。重开测试核对保存前后的摘要。Node 还在独立进程中读取临时附件，验证文件内容及损坏检测。这些检查不验证系统授权、实际设备和扬声器出声。

## 顶部 Toast

- 保存、复制、删除等操作的短反馈统一调用 [app.toast.show](../src/state/toasts.ts)，传入稳定的功能 ID、消息和可选的 `success` 或 `warning`。已有响应式消息可用 `app.toast.bind` 绑定。避免在底栏、侧栏或按钮旁重复显示同一提示。
- [ToastHost](../src/overlays/ToastHost.tsx) 在窗口顶部居中显示，距顶 16px，间距 8px，最多同时显示三条。相同 ID 的消息更新内容并重新计时。普通和成功提示显示 3 秒，警告显示 5 秒。沿用独立计时的旧提示由原模块负责关闭。
- 普通页面复用[工作区](../src/workspace/Workspace.tsx)的提示层。需要反馈的 NSH Dialog 在内部挂载 `<ToastHost app={app} modal />`，由最上层弹窗显示。提示不抢焦点、不拦截点击、不挤占页面布局。普通、成功和警告提示的边框统一跟随当前主题的 `inputBorder`，切换主题时同步更新。遵循系统减少动态效果设置。
- 需要用户决定的操作使用 [TopPrompt](../src/ui/TopPrompt.tsx) 顶部确认框。持续任务进度、需处理的表单错误和保存失败的恢复操作保留在上下文中。模型配置保存、测试、拉取和刷新使用顶部 Toast 反馈结果，操作和测试详情留在页内，不弹出额外对话框。提示不得包含密钥、正文或模型回复。菜单和输入建议跟随操作位置。
- 修改提示行为时运行[设置中心测试](../tests/nsh/SettingsCenter.test.tsx)，用 [Mac 原生预览](../scripts/native-settings.mjs) 检查弹窗内外的层级、堆叠和操作穿透。

## 开发验收

- 置前后核实开发版有实际窗口、窗口未最小化且位于可见屏幕内。若仅剩宿主进程而没有窗口，重启对应开发会话并再次核实。
- 每次完成功能或界面修改并通过相关检查后，主动打开包含最新改动的砚舟桌面开发版，置于前台供用户验收。已运行时先确认已加载最新代码，再将窗口置前。使用独立的开发数据目录，保留正式版和用户书库。除非用户另有要求，不启动浏览器预览。
