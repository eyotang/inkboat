import {
  defaults,
  typingEffects,
  sameJson,
  type Library,
} from "../core/library.ts";
import { typingSounds } from "../core/typingSound.ts";
import { validBaseline } from "../core/typewriter.ts";
import { validInk } from "../core/skin.ts";
import { validLineRatio, ratioHeight, fontStep } from "../core/paperLayout.ts";
import {
  previewWidth,
  panelWidth,
  type WritingTool,
} from "../core/writingPanels.ts";

type Preferences = Library["preferences"];
type Row = Record<string, unknown>;
const editorKey = "ew-writing-editor",
  localKey = "localWritingSettings";
const panels: Record<WritingTool, string> = {
  妙笔: "magic",
  预览: "preview",
  大纲: "outline",
  角色: "character",
  设定: "settings",
  时间线: "timeline",
  故事线: "storyline",
  词库: "words",
  灵感: "inspiration",
};
const screens: Record<string, string> = {
  刘海屏: "notch",
  灵动岛: "island",
  挖孔屏: "hole",
};
const alarms: Record<number, string> = {
  0: "off",
  10: "10s",
  20: "20s",
  60: "1m",
  300: "5m",
};
function parse(raw: unknown): Row | undefined {
  if (typeof raw !== "string") return;
  try {
    const v = JSON.parse(raw);
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
  } catch {}
}
function integer(n: unknown, min: number, max: number): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;
}
function feedback(row: Row, p: Partial<Preferences>) {
  const sound = typingSounds.find((s) => s.value === row.typingSound);
  const effect = typingEffects.find((s) => s.value === row.typingEffect);
  const alarm = Object.entries(alarms).find(
    ([, v]) => v === row.selfDestructMode,
  );
  if (sound) p.tone = sound.tone;
  if (effect) p.typingEffect = effect.value;
  if (alarm) p.challenge = Number(alarm[0]);
}
function read(editor: Row, local: Row) {
  const p: Partial<Preferences> = {};
  // The editor store drives the live preferences. Older backups sometimes
  // contain only the copy in sync_settings.
  feedback(local, p);
  feedback(editor, p);
  for (const key of [
    "focusMode",
    "entityHighlightEnabled",
    "fontBold",
  ] as const)
    if (typeof editor[key] === "boolean") p[key] = editor[key];
  if (typeof editor.quickPolishToolbarEnabled === "boolean")
    p.quickPolish = editor.quickPolishToolbarEnabled;
  if (typeof editor.isParagraphGap === "boolean")
    p.paragraphGap = editor.isParagraphGap;
  if (typeof editor.isFirstLineIndent === "boolean")
    p.firstLineIndent = editor.isFirstLineIndent;
  if (validInk(editor.fontColor)) p.fontColor = editor.fontColor;
  if (integer(editor.contentWidth, 30, 100))
    p.contentWidth = editor.contentWidth;
  if (integer(editor.fontSize, 12, 32)) p.fontSize = editor.fontSize;
  if (validLineRatio(editor.fontLineHeight))
    p.fontLineHeight = editor.fontLineHeight;
  if (
    editor.alignMode === "left" ||
    editor.alignMode === "center" ||
    editor.alignMode === "justify"
  )
    p.alignMode = editor.alignMode;
  if (
    editor.rulerStyle === "none" ||
    editor.rulerStyle === "solid" ||
    editor.rulerStyle === "dashed"
  ) {
    p.rulerStyle = editor.rulerStyle;
    p.grid = p.rulerStyle !== "none";
  }
  if (typeof editor.typewriterEnabled === "boolean")
    p.typewriter = editor.typewriterEnabled
      ? (validBaseline(editor.typewriterRatio) && editor.typewriterRatio) || 50
      : 0;
  if (integer(editor.mobilePreviewWidth, 320, 430))
    p.phoneWidth = previewWidth(editor.mobilePreviewWidth);
  const screen = Object.keys(screens).find(
    (k) => screens[k] === editor.mobilePreviewScreenType,
  );
  if (screen) p.shape = screen;
  if (integer(editor.rightPanelWidth, 360, 800))
    p.rightPanelWidth = panelWidth(editor.rightPanelWidth);
  const tool = (Object.keys(panels) as WritingTool[]).find(
    (k) => panels[k] === editor.rightPanelActiveTool,
  );
  if (tool || editor.rightPanelActiveTool === null) p.rightPanel = tool ?? "";
  if (typeof local.backupEnabled === "boolean")
    p.autoBackup = local.backupEnabled;
  if (integer(local.backupRetention, 1, 100)) p.copies = local.backupRetention;
  if (
    local.backupInterval === "10m" ||
    local.backupInterval === "20m" ||
    local.backupInterval === "30m"
  )
    p.minutes = parseInt(local.backupInterval, 10);
  return p;
}
export function applyEditorPreferences(
  p: Preferences,
  patch: Partial<Preferences>,
) {
  Object.assign(p, patch);
  if (patch.fontSize !== undefined || patch.fontLineHeight !== undefined) {
    p.fontLineHeight = p.fontLineHeight || defaults.fontLineHeight;
    p.lineHeight = ratioHeight(p.fontSize, p.fontLineHeight);
  }
}
function encode(p: Preferences) {
  const shared = {
    typingSound: typingSounds.find((s) => s.tone === p.tone)!.value,
    typingEffect: p.typingEffect,
    selfDestructMode: alarms[p.challenge],
  };
  return {
    editor: {
      ...shared,
      fontSize: p.fontSize,
      fontBold: p.fontBold,
      fontColor: p.fontColor,
      fontLineHeight: fontStep(p) / 10,
      contentWidth: p.contentWidth,
      isParagraphGap: p.paragraphGap,
      isFirstLineIndent: p.firstLineIndent,
      alignMode: p.alignMode,
      rulerStyle: p.rulerStyle,
      entityHighlightEnabled: p.entityHighlightEnabled,
      quickPolishToolbarEnabled: p.quickPolish,
      focusMode: p.focusMode,
      typewriterEnabled: !!p.typewriter,
      typewriterRatio: p.typewriter || 50,
      rightPanelWidth: p.rightPanelWidth,
      rightPanelActiveTool: p.rightPanel ? panels[p.rightPanel] : null,
      mobilePreviewWidth: p.phoneWidth,
      mobilePreviewScreenType: screens[p.shape],
    },
    local: {
      backupEnabled: p.autoBackup,
      backupRetention: p.copies,
      backupInterval: p.minutes + "m",
    },
    shared,
  };
}
function diff(before: Row, after: Row) {
  return Object.fromEntries(
    Object.entries(after).filter(([k, v]) => before[k] !== v),
  );
}
export function editorPreferences(settings: Row, rows: Row[]) {
  const localRows = rows.filter((r) => r.key === localKey);
  const localRow = localRows[0];
  const editor = parse(settings[editorKey]),
    local = parse(localRow?.value);
  const patch = read(editor ?? {}, localRows.length === 1 ? (local ?? {}) : {});
  function save(p: Preferences, complete = false) {
    const original = { ...defaults };
    applyEditorPreferences(original, patch);
    const before = encode(original),
      after = encode(p);
    // A user-initiated full backup must also reset stale values on
    // the destination when the source is back on its defaults.
    const changes = diff(complete ? {} : before.editor, after.editor);
    // Disabling follow mode must not clear the last chosen baseline.
    if (!p.typewriter) delete changes.typewriterRatio;
    else if (!original.typewriter) changes.typewriterRatio = p.typewriter;
    const changed = Object.keys(changes).length > 0;
    if (changed) {
      if (settings[editorKey] !== undefined && !editor)
        throw Error("原包编辑器偏好异常，已取消写回");
      settings[editorKey] = JSON.stringify({ ...editor, ...changes });
    }
    const backup = diff(complete ? {} : before.local, after.local);
    if (complete || localRow)
      Object.assign(backup, diff(complete ? {} : before.shared, after.shared));
    if (Object.keys(backup).length) {
      if (localRows.length > 1 || (localRow && !local))
        throw Error("原包本地写作设置异常，已取消写回");
      const value = JSON.stringify({ ...local, ...backup });
      if (localRow) localRow.value = value;
      else rows.push({ key: localKey, value });
    }
    return changed;
  }
  return { patch, save };
}

// One batch may contain the complete Pinia state and another just the
// preferences changed in InkBoat. Only merge non-conflicting properties.
export function mergePreferenceJson(left: string, right: string) {
  if (left === right) return left;
  const a = parse(left),
    b = parse(right);
  if (!a || !b) throw Error("写作设置冲突");
  for (const [key, value] of Object.entries(b)) {
    if (Object.hasOwn(a, key) && !sameJson(a[key], value))
      throw Error("写作设置冲突");
  }
  return JSON.stringify({ ...a, ...b });
}
