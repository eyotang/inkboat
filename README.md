# 砚舟 InkBoat

桌面写作原型，使用 [NSH 0.10.1](https://github.com/longbridge/nsh/releases/tag/v0.10.1) 的 TSX、signal 和原生 Input。参考官方 [Storage 示例](https://github.com/longbridge/nsh/blob/v0.10.1/examples/gallery/demos/Storage.tsx) 和 [测试示例](https://github.com/longbridge/nsh/blob/v0.10.1/examples/tasks/App.test.tsx)。

在 inkboat 目录运行 nsh run。本机可用 .tools/nsh/bin/nsh run。其他机器需独立安装 NSH。验证用 nsh build、nsh check、nsh test App.test.tsx 和 node --test *.spec.mjs（Node 26）。

## 写作与恢复

目录切换作品章节，直接编辑名称、设定与正文。全书搜索筛选章名和正文，本章替换按字面匹配。工具面板可改当前章所属卷、按同名卷分组排序、同卷移动章节、查看 Markdown 预览、开启打字音和生成离线提示词。写作记录按本地日期累加正文净增加的非空白字符，榜单按本机作品字数排序。

沿用改名前的 local.easywriting.nsh 和 library.v1。编辑非空正文时按至少一分钟间隔留存旧正文，另有手动快照和替换前快照，通常保留十份。恢复上版会将当前正文放到历史末尾。主记录缺失或损坏时尝试读取副本，双损坏时禁止写入。NSH Storage 共 5 MB，副本超限时桌面版尝试在应用数据目录写入 inkboat-recovery.json，主记录仍受配额限制。出现保存失败时请立即从工具面板复制 JSON 到安全位置。

## 合成数据迁移与备份

关闭旧程序后仅使用完整一致的 SQLite 副本。按原仓 src-tauri/src/desktop_storage.rs 和 src/storage/writing-storage.ts 的记录格式读取。

1. node migrate.mjs source.sqlite new.json 以只读方式读取未删除作品、卷序、章节、正文和历史，保留原始正文 contentJson 到 rich 字段。缺卷、缺正文、多用户歧义、冲突或预览稿会中止。新文件校验后发布，拒绝覆盖。
2. 打开工具，粘贴 JSON，点击追加导入。重复追加会创建副本。导出 JSON 后需手动复制文本保存为文件。
3. node export.mjs new.json new.txt 导出纯文本，拒绝覆盖。不要将数据库或稿件放入 Git。

## 边界

尚无 SQLite 回写、空卷和完整元数据迁移、TipTap 富文本编辑、定时文件备份、完整月历、模型调用和在线平台榜单。rich 仅为迁移时的原始快照。没有授予网络权限。音效未试听。仅以合成数据验证，不能保证断电时未确认的编辑不丢失。百万字测试包括无文件目录的测试宿主对副本失败的提示，以及隔离 macOS 宿主的文件回退与已保存数据重启验证。
