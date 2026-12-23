import { TopDialog } from "../ui/TopPrompt";
import { RestoreResult } from "./RestoreResult";
import type { RestoreReport } from "../state/exchange";
import { ArchivePreview } from "./ArchivePreview";
import { FolderPreview } from "./FolderPreview";
import { launch } from "../state/commands";
import { View, Text, Scroll, signal, windowSize } from "nsh";
import { Button, Input, Select } from "nsh/base";
import {
  CenterCard,
  CenterTheme,
  centerSerif as serif,
  type CenterProps,
} from "../settings/CenterParts";
import { validFolder } from "../core/folders";
import { Glyph, type IconName } from "../ui/Glyph";
import { feedback } from "../ui/Action";

function SyncButton(p: {
  label: string;
  icon?: IconName;
  primary?: boolean;
  disabled?: boolean;
  run: () => void;
  id?: string;
}) {
  const c = CenterTheme();
  const color = () => (p.primary ? "#fffefa" : c().ink);
  return (
    <Button
      accessibilityLabel={p.label}
      testID={p.id}
      disabled={p.disabled}
      onPress={() => p.run()}
      class={
        "flex-row gap-2 items-center justify-center rounded-md h-[38px] border px-5 hover:opacity-80" +
        feedback
      }
      style={{
        backgroundColor: p.primary ? c().fill : c().control,
        borderColor: p.primary ? c().fill : c().edge,
        opacity: p.disabled ? 0.54 : 1,
      }}
    >
      {p.icon ? <Glyph name={p.icon} size={14} color={color()} /> : null}
      <Text class="text-sm font-bold" style={{ ...serif, color: color() }}>
        {p.label}
      </Text>
    </Button>
  );
}
const options = [10, 20, 30, 0].map((n) => ({
  value: String(n),
  title: n ? "每 " + n + " 分钟" : "关闭自动备份",
}));
const row = "flex-row flex-wrap gap-2.5 items-center justify-end";
function BackupLimits(p: CenterProps) {
  const { draft, width } = p;
  const c = CenterTheme(),
    v = draft.value;
  const copies = signal<string | null>(null);
  function change(n: number) {
    copies.set(null);
    if (n >= 1 && n <= 100) draft.change({ copies: n });
  }
  const input = (value: string) => {
    if (!/^\d{0,3}$/.test(value)) return;
    const n = Number(value);
    if (!value) copies.set("");
    else change(Math.min(100, Math.max(1, n)));
  };
  const step = (n: number) => (
    <Button
      accessibilityLabel={n < 0 ? "减少保留份数" : "增加保留份数"}
      testID={n < 0 ? "sync-less" : "sync-more"}
      disabled={n < 0 ? v().copies <= 1 : v().copies >= 100}
      class={
        "h-[34px] w-6 items-center justify-center hover:opacity-80" + feedback
      }
      style={{
        backgroundColor: c().subtle,
        borderColor: c().border,
        borderRightWidth: n < 0 ? 1 : 0,
        borderLeftWidth: n > 0 ? 1 : 0,
      }}
      onPress={() => change(v().copies + n)}
    >
      <Text style={{ color: c().muted }}>{n < 0 ? "−" : "+"}</Text>
    </Button>
  );
  const label = (s: string) => (
    <Text class="text-xs leading-4" style={{ ...serif, color: c().ink }}>
      {s}
    </Text>
  );
  const box = () => ({ borderColor: c().edge, backgroundColor: c().control });
  return (
    <View class={width() < 355 ? "gap-3" : "flex-row gap-3"}>
      <View
        class="gap-1.5"
        style={{ flexGrow: 1.93, flexBasis: width() < 355 ? undefined : 0 }}
      >
        {label("自动备份频率")}
        <View class="h-9 border rounded-md" style={box()}>
          <Select
            accessibilityLabel="自动备份频率"
            cover={false}
            align="start"
            placement="bottom"
            items={options}
            value={v().autoBackup ? String(v().minutes) : "0"}
            onChange={(e) => {
              if (e.value)
                draft.change(
                  e.value === "0"
                    ? { autoBackup: false }
                    : { autoBackup: true, minutes: Number(e.value) },
                );
            }}
            popupClass="p-1 rounded-lg border border-[#cec6bc] bg-[#fffefa] dark:bg-[#352f29] dark:border-[#776e62] shadow-lg"
            popupStyle={{ minWidth: Math.max(140, ((width() - 54) * 2) / 3) }}
            itemClass="flex-row items-center h-8 px-3 rounded text-sm text-[#302820] dark:text-[#faf7ef] focus:bg-[#f3e6de] dark:focus:bg-[#594531] selected:font-bold"
            trigger={
              <View
                testID="sync-frequency"
                class="h-[34px] px-2 flex-row gap-2 items-center"
              >
                <Text
                  class="flex-1 text-xs"
                  style={{ ...serif, color: c().ink }}
                >
                  {v().autoBackup
                    ? "每 " + v().minutes + " 分钟"
                    : "关闭自动备份"}
                </Text>
                <Glyph name="down" size={11} color={c().muted} />
              </View>
            }
          />
        </View>
      </View>
      <View
        class="gap-1.5"
        style={{
          flexGrow: 1,
          flexBasis: width() < 355 ? undefined : 0,
          minWidth: 120,
        }}
      >
        {label("保留份数")}
        <View
          class="h-9 w-[120px] rounded-md border flex-row items-center"
          style={box()}
        >
          {step(-1)}
          <Input
            testID="sync-copies"
            accessibilityLabel="保留份数"
            value={copies() ?? String(v().copies)}
            maxLength={3}
            class="flex-1 text-center text-xs"
            style={{ color: c().ink }}
            onChange={(e) => input(e.value)}
            onBlur={() => copies.set(null)}
            onSubmit={() => copies.set(null)}
          />
          {step(1)}
        </View>
      </View>
    </View>
  );
}

export function CenterSync(p: CenterProps) {
  const { app, draft, width } = p,
    { backups: b, session, incremental: inc, exchange: x } = app,
    { folders: f } = b,
    recovery = x.folderRestore,
    c = CenterTheme(),
    v = draft.value;
  const desktop = session.hasFiles;
  const dirty = () => v().archiveDir !== b.prefs().archiveDir;
  const busy = signal(false),
    report = signal<RestoreReport | null>(null),
    restartFailed = signal(false),
    keepZip = signal(true),
    replaceAll = signal(true),
    dialog = signal<"" | "folder" | "restore" | "zip" | "full" | "save">(""),
    info = signal(""),
    folder = signal(""),
    error = signal(""),
    number = signal(""),
    extra = signal(false);
  const blocked = () =>
    busy() || draft.saving() || !session.ready() || b.archiving() || inc.busy();
  const disabled = () => blocked() || !desktop;
  const unavailable = () => disabled() || dirty();
  const note = (text: string, alert = false) => (
    <Text
      class="text-xs leading-[18px]"
      style={{ ...serif, color: alert ? c().accent : c().muted }}
    >
      {text}
    </Text>
  );
  const filename = () => folder().trim().toLowerCase();
  function applyFolder() {
    if (filename() && !validFolder(filename())) {
      error.set("目录名限 1–32 个中文、英文字母、数字、横线或下划线");
      return;
    }
    draft.change({ archiveDir: filename() });
    close();
  }
  function close() {
    if (busy() || report()) return;
    if (dialog() === "restore" || dialog() === "zip" || dialog() === "full")
      x.cancelZip();
    if (dialog() === "save") x.cancelMerge();
    recovery.clear();
    error.set("");
    dialog.set("");
  }
  async function run(action: () => Promise<void>) {
    if (disabled()) return;
    info.set("");
    error.set("");
    if (!app.closing.flush()) {
      (dialog() ? error : info).set("请先保存或取消当前编辑");
      return;
    }
    busy.set(true);
    try {
      await action();
    } catch {
      error.set("操作未完成，请检查文件及备份目录");
      if (!dialog()) info.set(error());
    } finally {
      busy.set(false);
    }
  }
  function restore() {
    if (unavailable()) return;
    x.cancelZip();
    number.set(inc.number() || "1");
    dialog.set("restore");
    f.clear();
    void run(f.list);
  }
  function pickFolder() {
    void run(async () => {
      try {
        await recovery.pick();
      } catch (e) {
        error.set(
          e instanceof Error && e.message
            ? e.message
            : "扫描失败，请检查目录权限或分批选择单本作品",
        );
      }
    });
  }
  function read(n: number, incremental = false) {
    if (unavailable()) return;
    void run(() => x.stageLocal(() => b.readSnapshot(n, incremental)));
  }
  function commit(replace: boolean) {
    if (!x.staged() || (dialog() === "restore" && (replace || dirty()))) return;
    void run(async () => {
      const result = await x.restoreZip(
        replace,
        dialog() === "full" && keepZip(),
      );
      if (!x.staged()) {
        app.navigation.message.set(x.zipMessage());
        if (result && dialog() === "full") report.set(result);
        else draft.close();
      }
    });
  }
  async function finishRestore() {
    if (!report() || busy() || app.closing.busy()) return;
    if (!app.closing.restart) {
      draft.close();
      return;
    }
    busy.set(true);
    error.set("");
    try {
      if (await app.closing.restart()) {
        draft.close();
      } else {
        error.set(app.closing.warning() || "保存尚未完成，请稍后重试。");
        app.closing.cancel();
        restartFailed.set(true);
      }
    } catch {
      restartFailed.set(true);
      error.set("未能重新启动。请关闭应用后手动打开，已恢复的数据仍然保留。");
    } finally {
      busy.set(false);
    }
  }
  function zip() {
    void run(async () => {
      await x.saveZip(x.batches().length > 1, false, true);
      if (x.confirmMerge() || x.confirmRoles()) dialog.set("save");
      else {
        dialog.set("");
        info.set(x.zipMessage() || "请先新建或导入作品");
      }
    });
  }
  const title = () =>
    dialog() === "folder"
      ? "修改备份目录"
      : dialog() === "restore"
        ? "恢复备份"
        : dialog() === "save"
          ? "确认一键备份"
          : "一键恢复";
  const label = (s: string) => (
    <Text class="text-sm font-bold" style={{ ...serif, color: c().ink }}>
      {s}
    </Text>
  );
  const field = () => ({
    ...serif,
    color: c().ink,
    borderColor: c().edge,
    backgroundColor: c().control,
  });
  const narrow = () => width() < 625;
  return (
    <View testID="settings-sync-content" class="gap-6">
      <CenterCard title="" minHeight={135}>
        <View class={narrow() ? "gap-3" : "flex-row items-center gap-5"}>
          <View
            class="flex-row items-center gap-[22px]"
            style={{ flexGrow: 1 }}
          >
            {width() > 390 ? (
              <View
                class="w-[62px] h-[62px] rounded-full items-center justify-center"
                style={{ backgroundColor: c().fill + "18" }}
              >
                <Glyph name="hardDrive" size={20} color={c().accent} />
              </View>
            ) : null}
            <View class="gap-1">
              {note("保存方式")}
              <Text
                class="text-xl font-bold leading-[26px]"
                style={{ ...serif, color: c().ink }}
              >
                全部内容保存在本机
              </Text>
              {note("最近本地备份：" + b.lastBackupLabel())}
              {note("当前设备：" + (desktop ? "桌面客户端" : "浏览器"))}
            </View>
          </View>
          <View
            style={{
              width: narrow() ? undefined : (width() - 46) * 0.4,
              paddingTop: narrow() ? 0 : 10,
            }}
          >
            {note(
              "正文边写边存本机，关闭窗口时检查保存状态。异常退出后可从本机副本恢复。",
            )}
          </View>
        </View>
      </CenterCard>
      <CenterCard title="本地备份" icon="database">
        <View class="gap-3 mt-3.5">
          <View class="gap-1.5">
            <Text
              class="text-xs leading-4"
              style={{ ...serif, color: c().ink }}
            >
              备份目录
            </Text>
            <View
              class="min-h-9 border rounded-md px-2.5 py-1.5 justify-center"
              style={{ borderColor: c().edge, backgroundColor: c().control }}
            >
              <Text class="text-xs" style={{ ...serif, color: c().ink }}>
                {f.location(v().archiveDir) || "桌面客户端支持目录管理"}
              </Text>
            </View>
          </View>
          <BackupLimits {...p} />
          {note(
            b.chapterFiles
              ? "书库快照保留历史版本。「砚舟备份」子目录另存" +
                  (app.navigation.shelf() ? "各书" : "当前作品") +
                  "变化的章节和参考资料，按保留份数清理未被修改的旧稿。"
              : "备份内容：本机书库中的章节正文、历史版本及各书的参考数据（大纲/角色/设定/时间线/故事线）。",
          )}
          {dirty()
            ? note("备份目录已修改，请先保存设置再使用新目录。", true)
            : null}
          <View class={row}>
            {f.canPick ? (
              <SyncButton
                label="修改目录"
                icon="folderSolid"
                disabled={disabled()}
                run={() =>
                  void run(async () => {
                    const selected = await f.pick(v().archiveDir);
                    if (selected && app.navigation.settingsOpen())
                      draft.change({ archiveDir: selected });
                  })
                }
              />
            ) : null}
            <SyncButton
              label={f.canPick ? "应用内目录" : "修改目录"}
              icon={f.canPick ? undefined : "folderSolid"}
              disabled={disabled()}
              run={() => {
                folder.set(f.external(v().archiveDir) ? "" : v().archiveDir);
                info.set("");
                dialog.set("folder");
              }}
            />
            <SyncButton
              label="打开目录"
              icon="folderOpen"
              disabled={unavailable()}
              run={() =>
                void run(async () => {
                  f.status.set("");
                  await f.reveal();
                  info.set(f.status());
                })
              }
            />
            <SyncButton
              label={b.archiving() ? "备份中…" : "立即备份"}
              id="sync-now"
              primary
              icon="cloudArrowUp"
              disabled={unavailable()}
              run={() =>
                void run(async () => {
                  await b.archive(
                    true,
                    app.navigation.shelf()
                      ? undefined
                      : session.b().localBookId,
                  );
                  info.set(b.backupStatus());
                })
              }
            />
            <SyncButton
              label="恢复备份"
              icon="rotateLeft"
              disabled={unavailable()}
              run={restore}
            />
          </View>
          {info() ? note(info(), true) : null}
        </View>
      </CenterCard>
      <CenterCard title="一键备份与恢复" icon="boxArchive">
        <View class="mt-2.5 gap-2.5">
          {note(
            "把全部作品打成一个 .zip 文件，包含正文、章节版本历史、参考资料、拆书项目、AI 调用记录、码字统计、章节编辑位置、导入的字体、提示词与技能文档和兼容的设置。当前仅保存在内存的密钥不会导出。",
          )}
          {note(
            "恢复时可选“完整覆盖”或“合并到现有数据”。原包可能含明文 API Key，请妥善保管。",
          )}
          <View class={row}>
            <SyncButton
              label="一键备份"
              icon="fileZipper"
              primary
              disabled={disabled()}
              run={zip}
            />
            <SyncButton
              label="一键恢复"
              icon="rotateLeft"
              disabled={disabled()}
              run={() => {
                x.cancelZip();
                keepZip.set(true);
                replaceAll.set(true);
                dialog.set("full");
              }}
            />
          </View>
        </View>
      </CenterCard>
      <CenterCard title="增量备份" icon="database">
        <View class="gap-3 mt-3">
          {note(
            b.chapterFiles
              ? "仅写入变化的章节和参考资料。可在「恢复备份」选择砚舟备份目录，或按编号校验砚舟增量清单。"
              : "按章保存变化。恢复前校验各章内容及清单，保留现有作品。缩减轮换份数不会删除旧文件。",
          )}
          <View class={row}>
            <SyncButton
              label="增量备份"
              disabled={unavailable()}
              run={() =>
                void run(async () => {
                  await inc.save();
                  extra.set(true);
                })
              }
            />
            <SyncButton
              label="校验增量"
              disabled={unavailable()}
              run={restore}
            />
            {session.previousPath() ? (
              <SyncButton
                label="恢复覆盖前快照"
                disabled={disabled()}
                run={() => {
                  dialog.set("zip");
                  void run(x.stagePrevious);
                }}
              />
            ) : null}
          </View>
          {extra() ? note(inc.message()) : null}
        </View>
      </CenterCard>
      {dialog() ? (
        <TopDialog
          open
          accessibilityLabel={title()}
          closeOnBackdropPress={false}
          closeOnEscape={!busy() && !report()}
          onOpenChange={(e) => {
            if (!e.open) close();
          }}
          class="rounded-lg border shadow-xl p-5 gap-4"
          backdropClass="bg-[#20191466]"
          style={{
            width: Math.min(
              dialog() === "full"
                ? 640
                : dialog() === "restore" && recovery.supported
                  ? 720
                  : 565,
              windowSize().width - 32,
            ),
            maxHeight: windowSize().height - 36,
            backgroundColor: c().surface,
            borderColor: c().border,
          }}
        >
          {label(title())}
          {report() ? (
            <RestoreResult report={report()!} restart={!!app.closing.restart} />
          ) : dialog() === "full" ? (
            <ArchivePreview
              state={x}
              busy={blocked}
              replace={replaceAll}
              safety={keepZip}
              destination={() =>
                session.untouched()
                  ? ""
                  : f.location(b.prefs().archiveDir) || "目录不可用，请重新选择"
              }
              toggle={() => {
                keepZip.set(!keepZip());
                x.resetRestoreChoice();
              }}
              mode={(v) => {
                replaceAll.set(v);
                x.resetRestoreChoice();
              }}
              pick={() => void run(() => x.stageZip())}
            />
          ) : dialog() === "restore" && recovery.preview() ? (
            <FolderPreview state={recovery} busy={blocked} />
          ) : dialog() === "folder" ? (
            <View class="gap-3">
              {note(
                "输入本机备份子目录名，留空使用默认目录。保存设置时创建目录，原有文件保留在原目录。",
              )}
              <Input
                testID="sync-directory"
                class="h-9 rounded-md px-3 border"
                style={field()}
                value={folder()}
                onChange={(e) => {
                  folder.set(e.value);
                  error.set("");
                }}
                onSubmit={applyFolder}
                placeholder="默认目录"
              />
              {filename() && !validFolder(filename())
                ? null
                : note(f.location(filename()))}
            </View>
          ) : dialog() === "save" ? (
            note(x.zipMessage())
          ) : (
            <View class="gap-3">
              {x.staged() ? (
                <View class="gap-3">
                  {note(x.zipMessage())}
                  <Scroll
                    style={{
                      height: Math.min(
                        176,
                        25 *
                          (x.staged()!.data.books.length +
                            (x.staged()!.fontTransfer?.rows.length ?? 0)),
                      ),
                    }}
                  >
                    {x.staged()!.data.books.map((book) => (
                      <Text
                        class="text-sm leading-6 line-clamp-1"
                        style={{ ...serif, color: c().ink }}
                      >
                        {book.name + " · " + book.chapters.length + " 章"}
                      </Text>
                    ))}
                    {x.staged()!.fontTransfer?.rows.map((face) => (
                      <Text
                        class="text-sm leading-6 line-clamp-1"
                        style={{ ...serif, color: c().muted }}
                      >
                        {"字体 · " +
                          face.label +
                          (face.id === x.staged()!.fontTransfer?.selected
                            ? "（正文）"
                            : "")}
                      </Text>
                    ))}
                  </Scroll>
                  {note(
                    x.confirmReplace()
                      ? "完整覆盖将替换当前书库和导入字体列表，提交前会创建快照。"
                      : "追加或合并将保留原稿，重名作品会作为独立副本导入。",
                  )}
                  {note("成功恢复后将关闭设置，未保存的设置会被放弃。", true)}
                </View>
              ) : dialog() === "restore" ? (
                <View class="gap-3">
                  {recovery.supported ? (
                    <View class="flex-row items-center gap-3">
                      <View class="flex-1">
                        {note(
                          "选择「砚舟备份」文件夹或其中某本作品的文件夹，扫描后确认恢复。",
                        )}
                      </View>
                      <SyncButton
                        label={busy() ? "读取中…" : "选择目录"}
                        id="folder-pick"
                        disabled={blocked()}
                        run={pickFolder}
                      />
                    </View>
                  ) : null}
                  {note(f.status() || "正在读取备份目录…")}
                  {f.rows().length ? (
                    <Scroll
                      style={{ height: Math.min(215, 44 * f.rows().length) }}
                    >
                      {f.rows().map((r) => (
                        <Button
                          testID={
                            (r.incremental ? "sync-inc-read-" : "sync-read-") +
                            r.slot
                          }
                          class="flex-row h-11 items-center gap-2 border-b hover:bg-[#94796912]"
                          style={{ borderColor: c().border }}
                          disabled={blocked()}
                          onPress={() => read(r.slot, r.incremental)}
                        >
                          <Text
                            class="flex-1 text-sm"
                            style={{ ...serif, color: c().ink }}
                          >
                            {(r.incremental ? "增量清单 " : "书库 ") +
                              r.slot +
                              " · " +
                              new Date(r.time).toLocaleString("zh-CN")}
                          </Text>
                          {note(
                            (r.incremental ? "清单 " : "") +
                              Math.ceil(r.size / 1024) +
                              " KB",
                          )}
                          {label("读取校验")}
                        </Button>
                      ))}
                    </Scroll>
                  ) : null}
                  <View class="flex-row flex-wrap items-center gap-3">
                    {label("增量编号")}
                    <Input
                      class="h-9 w-20 rounded-md px-3 border"
                      testID="sync-increment"
                      style={field()}
                      value={number()}
                      onChange={(e) => number.set(e.value)}
                      maxLength={3}
                    />
                    <SyncButton
                      label="读取增量"
                      disabled={blocked()}
                      run={() => read(Number(number()), true)}
                    />
                  </View>
                  {x.zipMessage() ? note(x.zipMessage(), true) : null}
                </View>
              ) : (
                note(
                  x.zipMessage() || (busy() ? "正在校验…" : "未选择备份文件"),
                )
              )}
            </View>
          )}
          {error() ? note(error(), true) : null}
          <View class={row}>
            {!report() ? (
              <SyncButton
                id="sync-dismiss"
                label="取消"
                disabled={busy()}
                run={close}
              />
            ) : restartFailed() ? (
              <SyncButton
                label="返回工作台"
                disabled={busy()}
                run={() => draft.close()}
              />
            ) : null}
            {report() ? (
              <SyncButton
                id="sync-finish"
                primary
                icon={app.closing.restart ? "rotateRight" : undefined}
                label={
                  busy()
                    ? "正在保存…"
                    : app.closing.restart
                      ? "重新启动应用"
                      : "完成"
                }
                disabled={busy() || app.closing.busy()}
                run={() => void finishRestore()}
              />
            ) : dialog() === "full" ? (
              <SyncButton
                primary
                label={
                  busy() && x.staged()
                    ? "恢复中…"
                    : x.confirmReplace()
                      ? "确认完整覆盖"
                      : "开始恢复"
                }
                disabled={blocked() || !x.staged()?.source}
                run={() => commit(replaceAll())}
              />
            ) : dialog() === "restore" && recovery.preview() ? (
              <View class={row}>
                {recovery.done().length ? (
                  <SyncButton
                    label="查看作品"
                    disabled={blocked()}
                    run={() => {
                      close();
                      draft.close();
                      launch(app, "我的作品", true);
                    }}
                  />
                ) : !recovery.confirm() ? (
                  <SyncButton
                    label="选择目录"
                    disabled={blocked()}
                    run={pickFolder}
                  />
                ) : null}
                <SyncButton
                  primary
                  id="folder-restore"
                  label={
                    busy()
                      ? "处理中…"
                      : recovery.confirm()
                        ? "确认恢复"
                        : "恢复所选"
                  }
                  disabled={blocked() || !recovery.selected().length}
                  run={() => void run(recovery.restore)}
                />
              </View>
            ) : dialog() === "folder" ? (
              <SyncButton
                label="使用此目录"
                primary
                disabled={blocked()}
                run={applyFolder}
              />
            ) : dialog() === "save" ? (
              <SyncButton
                label="确认备份"
                primary
                disabled={blocked()}
                run={zip}
              />
            ) : x.staged() ? (
              <View class={row}>
                {dialog() === "zip" ? (
                  <SyncButton
                    label={x.confirmReplace() ? "确认完整覆盖" : "完整覆盖"}
                    disabled={blocked()}
                    run={() => commit(true)}
                  />
                ) : null}
                <SyncButton
                  label={dialog() === "zip" ? "合并到现有数据" : "追加恢复"}
                  disabled={blocked()}
                  primary
                  run={() => commit(false)}
                />
              </View>
            ) : null}
          </View>
        </TopDialog>
      ) : null}
    </View>
  );
}
