import { ratioHeight, storedRatio, validLineRatio } from "../core/paperLayout";
import { signal } from "nsh";
import { defaults } from "../core/library";
import type { ApplicationState } from "./application";

// Only staged preferences belong here. Listening, dictionary edits and other
// immediate actions can run while this snapshot is open.
const managed = [
  "theme",
  "paperTone",
  "skin",
  "scale",
  "fontSize",
  "lineHeight",
  "fontLineHeight",
  "alignMode",
  "contentWidth",
  "entityHighlightEnabled",
  "quickPolish",
  "typingEffect",
  "tone",
  "challenge",
  "typewriter",
  "desktopExtras",
  "hiddenHome",
  "hiddenMenus",
  "wordCountMode",
  "spaces",
  "archiveDir",
  "autoBackup",
  "minutes",
  "copies",
] as const;
type Key = (typeof managed)[number];
type Stored = Pick<typeof defaults, Key>;
type Draft = Stored & {
  fontId: string;
  restoreWritingPosition: boolean;
  uiFontSize: number;
  lineRatio: number;
};
function snapshot(
  p: Stored,
  fontId: string,
  restoreWritingPosition: boolean,
): Draft {
  const values = Object.fromEntries(managed.map((k) => [k, p[k]])) as Stored;
  return {
    ...values,
    hiddenHome: [...p.hiddenHome],
    fontId,
    restoreWritingPosition,
    uiFontSize: Math.round((p.scale || 1) * 14),
    lineRatio:
      storedRatio(p) || Math.round((p.lineHeight * 20) / p.fontSize) / 20,
  };
}
const equal = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

export function createSettingsDraft(app: ApplicationState) {
  const { fonts, session } = app,
    position = app.paper.position,
    original = session.data().preferences;
  const initial = snapshot(original, fonts.selected(), position.enabled());
  const value = signal(initial),
    saving = signal(false),
    message = signal("");
  let retryLibrary = false;
  let fontTouched = false,
    positionTouched = false;
  const ready = Promise.all([fonts.ready, position.drain()]).then(() => {
    value.set({
      ...value(),
      ...(!fontTouched ? { fontId: fonts.selected() } : {}),
      ...(!positionTouched
        ? { restoreWritingPosition: position.enabled() }
        : {}),
    });
  });
  function change(patch: Partial<Draft>) {
    if (saving()) return;
    const next = { ...value(), ...patch };
    if ("fontId" in patch) fontTouched = true;
    if ("restoreWritingPosition" in patch) positionTouched = true;
    if ("uiFontSize" in patch) next.scale = next.uiFontSize / 14;
    if ("fontSize" in patch || "lineRatio" in patch) {
      next.fontLineHeight = validLineRatio(next.lineRatio) ? next.lineRatio : 0;
      next.lineHeight = Math.min(
        96,
        Math.max(next.fontSize + 4, ratioHeight(next.fontSize, next.lineRatio)),
      );
    }
    if ("wordCountMode" in patch) next.spaces = false;
    message.set("");
    value.set(next);
  }
  function reset() {
    if (saving()) return;
    fontTouched = positionTouched = true;
    value.set(
      snapshot(
        { ...defaults, theme: "light", scale: 1, quickPolish: true },
        "",
        true,
      ),
    );
    message.set("");
  }
  async function importFont(
    file: NonNullable<Awaited<ReturnType<typeof fonts.pickImport>>>,
    name?: string,
  ) {
    if (saving()) return false;
    const id = await fonts.importFile(file, name);
    if (!id) return false;
    change({ fontId: id });
    app.toast.show("fontAdded", fonts.message(), "success");
    return true;
  }
  function close() {
    if (!saving()) app.navigation.settingsOpen.set(false);
  }
  async function save() {
    if (saving()) return false;
    saving.set(true);
    message.set("");
    await ready;
    const before = fonts.selected(),
      enabled = position.enabled(),
      next = value();
    const keys = managed.filter((k) => !equal(initial[k], next[k]));
    const previous = snapshot(original, before, enabled);
    const current = () =>
      session.ready() && session.data().preferences === original;
    let applied = false,
      fontChanged = false,
      positionChanged = false;
    try {
      if (!current()) throw Error("书库已更换，请重新打开设置");
      if (keys.includes("archiveDir")) {
        try {
          await app.backups.folders.prepare(next.archiveDir);
        } catch {
          throw Error("备份目录不可用，请检查目录设置");
        }
      }
      if (fontTouched && before !== next.fontId) {
        if (!(await fonts.select(next.fontId)))
          throw Error("字体切换失败，请重新选择");
        fontChanged = true;
      }
      if (positionTouched && enabled !== next.restoreWritingPosition) {
        if (!(await position.persistEnabled(next.restoreWritingPosition)))
          throw Error(position.warning());
        positionChanged = true;
      }
      if (
        !current() ||
        keys.some(
          (k) =>
            !equal(original[k], initial[k]) && !equal(original[k], next[k]),
        )
      )
        throw Error("设置已在别处更新，请重新打开设置");
      if (keys.length) {
        session.edit(() =>
          Object.assign(
            original,
            Object.fromEntries(keys.map((k) => [k, next[k]])),
          ),
        );
        applied = true;
      } else if (retryLibrary) {
        session.repo.save(JSON.stringify(session.data()));
      }
      if (applied || retryLibrary) {
        const result = await session.repo.drain();
        retryLibrary = result.primary !== "saved" || result.copy === "failed";
        if (result.primary !== "saved" || !current())
          throw Error("设置保存失败，请检查存储空间后重试");
        if (keys.includes("archiveDir")) app.backups.folders.clear();
        if (result.copy === "failed") {
          Object.assign(initial, next);
          message.set("设置已保存，安全副本写入失败，请检查存储空间");
          return false;
        }
      }
      app.navigation.settingsOpen.set(false);
      app.toast.show("settingsSaved", "设置已保存", "success");
      return true;
    } catch (error) {
      if (applied && current()) {
        session.edit(() => {
          for (const k of keys)
            if (equal(original[k], next[k]))
              Object.assign(original, { [k]: previous[k] });
        });
        const reverted = await session.repo.drain();
        retryLibrary =
          reverted.primary !== "saved" || reverted.copy === "failed";
      }
      const restoredPosition =
        !positionChanged || (await position.persistEnabled(enabled));
      const restored = !fontChanged || (await fonts.select(before));
      message.set(
        !restoredPosition
          ? "保存失败，写作位置开关未能恢复，请重新保存"
          : retryLibrary
            ? "书库写入未完成，请检查存储空间并重试"
            : !restored
              ? "保存失败，原字体恢复失败，请重新选择"
              : error instanceof Error
                ? error.message
                : "设置保存失败",
      );
      return false;
    } finally {
      saving.set(false);
    }
  }
  return { value, change, importFont, reset, close, save, saving, message };
}
