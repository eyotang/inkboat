# 砚舟首轮源码核对（改动前）
原版 src/router/index.ts 路由和 layouts/components/Sidebar.vue 动态菜单分开计，隐藏路由并非侧栏常驻。以下为静态证据，未以真实稿件启动。
|原入口|砚舟路径|状态|证据|
|---|---|---|---|
|首页、我的作品|书架→新建作品、继续写作|部分|App.tsx 180–424|
|写作→正文、目录、新章|继续写作→目录→新建章节|可用|tests/nsh/App.test.tsx|
|写作→替换、版本|替换→本章替换、历史→恢复上版|部分|App.tsx 576–630|
|写作→排版、撤销重做 Cmd/Ctrl Z/Y|原生输入，未验证快捷键|部分，富文本缺失|WritingEditor.vue 2386、App.tsx draft|
|参考面板、灵感素材|设定仅笔记|缺失|views/Inspiration、library.ts|
|码字统计|工具→每日新增|部分|tools.ts stats|
|榜单风向|无|缺失|qimao_rank_http.rs，本机字数榜不计|
|模型管理、Agent写作、工作流建书及历史、提示词管理|无|缺失|model_gateway.rs、pi_host.rs，离线提示不计|
|竞品拆书、拆解工作台|无|缺失|pi_breakdown.rs|
|听书、问题反馈|无|缺失|views/Listen、Feedback|
|设置→外观、写作|系统深浅色、工具→打字音|部分|AppearancePane、WritingPane|
|设置→概览、菜单、缓存、听书、桌宠、敏感词、微信|无|缺失|SettingsCenter/panes|
|同步备份、恢复、旧库|工具→导出 JSON、追加导入|部分，SQLite 仅命令行，主记录限额|SyncPane、full_backup.rs、scripts/migrate.mjs、App.tsx 99–165|
