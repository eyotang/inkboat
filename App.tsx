import { importArchive, exportArchive, archiveScope, digest } from "./archive";
import { parseOutline, runLocal, type Run, type Task } from "./workflow";
import {
  RichEditor,
  createRichEditor,
  StarterKit,
  type RichNodeJSON,
} from "nsh/base";
import { cleanup } from "nsh";
import {
  qimao,
  charts,
  summarize,
  rankCsv,
  type Chart,
  type RankingRow,
} from "./online";
import { legacy, readTransfer, compatible } from "./legacy";
import { Picker, computed } from "nsh";
import { monthGrid, activity } from "./calendar";
import horizontal from "./assets/brand/inkboat-horizontal.svg";
import horizontalDark from "./assets/brand/inkboat-horizontal-reverse.svg";
import small from "./assets/brand/inkboat-mark-small.svg";
import smallDark from "./assets/brand/inkboat-mark-small-reverse.svg";
import process from "process";
import { readFile, writeFile, rename, mkdir } from "fs/promises";
import { stats, ranking, clickWave } from "./tools";
import {
  Image,
  colorScheme,
  mount,
  signal,
  Sound,
  windowSize,
  Text,
  View,
  Scroll,
  Storage,
} from "nsh";
import { Window, revealPath } from "nsh/desktop";
import { Button, Input, TextView } from "nsh/base";
import {
  initial,
  decode,
  chapter,
  book,
  count,
  snapshot,
  sameJson,
  restore,
  replace,
  write,
  move,
  createVolume,
  volumeOrder,
} from "./library";

const dark = () => colorScheme() === "dark";
function Action(p: { label: string; run: () => void }) {
  return (
    <Button class="py-2 px-1" onPress={() => p.run()}>
      <Text class="text-sm text-[#504c44] dark:text-[#d8d6ca]">{p.label}</Text>
    </Button>
  );
}
function splitTitle(title: string) {
  const match =
    /^(第[零〇一二三四五六七八九十百千万两0-9]+章)[ 　]+(.*)$/u.exec(title);
  return match
    ? { number: match[1], name: match[2] }
    : { number: "", name: title };
}
function Typeset(p: {
  target: ReturnType<typeof chapter>;
  save: (change: () => void) => void;
  close: () => void;
}) {
  const target = p.target;
  const doc: RichNodeJSON = {
    type: "doc",
    content: target.body.split("\n").map((text) => ({
      type: "paragraph",
      content: text ? [{ type: "text", text }] : [],
    })),
  };
  const session = createRichEditor({
    extensions: [StarterKit.configure({ trailingNode: false })],
    doc: target.formatted?.body === target.body ? target.formatted.doc : doc,
  });
  let previous = session.getJSON();
  cleanup(() => session.dispose());
  function save() {
    const body = session.textBetween(undefined, undefined, "\n");
    const formatted = { body, doc: session.getJSON() };
    if (sameJson(previous, formatted.doc)) return;
    previous = formatted.doc;
    if (
      sameJson(formatted, target.formatted) ||
      (!body && !target.body && !target.formatted)
    )
      return;
    p.save(() => {
      write(target, body);
      target.formatted = formatted;
      target.rich = formatted.doc;
    });
  }
  return (
    <View class="flex-1">
      <View class="flex-row gap-2">
        <Action
          label="粗体"
          run={() => session.run({ command: "toggleMark", name: "bold" })}
        />
        <Action
          label="斜体"
          run={() => session.run({ command: "toggleMark", name: "italic" })}
        />
        <Action
          label="标题"
          run={() =>
            session.run({
              command: "setBlockType",
              name: "heading",
              attrs: { level: 2 },
            })
          }
        />
        <Action
          label="正文"
          run={() =>
            session.run({ command: "setBlockType", name: "paragraph" })
          }
        />
        <Action label="撤销" run={() => session.run({ command: "undo" })} />
        <Action label="重做" run={() => session.run({ command: "redo" })} />
        <Action
          label="完成排版"
          run={() => {
            save();
            p.close();
          }}
        />
      </View>
      <RichEditor class="flex-1" editor={session} onChange={save} />
    </View>
  );
}
function App() {
  const key = "library.v1";
  const data = signal(initial()),
    status = signal("正在读取"),
    ready = signal(false);
  const version = signal("");
  const query = signal(""),
    replacement = signal("");
  const b = () => data().books[data().index];
  const emptyDrafts = new WeakMap<
    ReturnType<typeof book>,
    ReturnType<typeof chapter>
  >();
  const c = () => {
    const owner = b();
    if (owner.chapters.length) return owner.chapters[owner.index];
    let draft = emptyDrafts.get(owner);
    if (!draft) {
      draft = chapter(1);
      draft.volume = owner.volumeNames?.[0] ?? draft.volume;
      emptyDrafts.set(owner, draft);
    }
    return draft;
  };
  const typesetting = signal<ReturnType<typeof chapter> | null>(null);
  const richVisible = computed<boolean>(
    () => !!typesetting() && typesetting() === c(),
  );
  const panel = signal(false),
    drawer = signal(false),
    buffer = signal(""),
    message = signal("");
  const shelf = signal(true);
  const wide = () => windowSize().width >= 1100;
  const section = signal("");
  const visible = () => drawer() || (!drawerClosed() && wide());
  const drawerClosed = signal(false);
  const total = (x: ReturnType<typeof book>) =>
    x.chapters.reduce((n, y) => n + count(y.body), 0);
  function enter() {
    shelf.set(false);
    section.set("");
    panel.set(false);
    drawer.set(false);
    query.set("");
  }
  function toggle(name: string) {
    drawer.set(false);
    typesetting.set(null);
    section.set(section() === name ? "" : name);
    panel.set(false);
  }
  const failed = () => status().includes("失败") || status().includes("禁止");

  let sound: Sound | undefined;
  let revision = 0;
  let completion: number | undefined;
  function append() {
    if (!ready()) return;
    try {
      const imported = readTransfer(buffer());
      edit(() => {
        data().index = data().books.length;
        data().books.push(...imported.books);
      });
      message.set("已追加作品，未覆盖原稿");
    } catch {
      message.set("格式错误，未导入");
    }
  }
  const month = signal(new Date()),
    currentOnly = signal(false);
  const grid = computed<ReturnType<typeof monthGrid>>(() =>
    monthGrid(data(), month(), currentOnly()),
  );
  function shift(delta: number) {
    month.set(new Date(month().getFullYear(), month().getMonth() + delta, 1));
  }
  const model = signal(""),
    idea = signal(""),
    workflowStatus = signal("");
  const proposal = signal<{ name: string; titles: string[] } | null>(null);
  const activeRun = signal<Run | null>(null);
  let generating = false;
  function review(r: Run | null) {
    if (r && !b().runs?.includes(r)) return;
    activeRun.set(r);
    workflowStatus.set(r?.output ?? "");
    try {
      proposal.set(
        r?.task === "章纲" && !r.applied ? parseOutline(r.output) : null,
      );
    } catch {
      proposal.set(null);
      workflowStatus.set("无法解析保存的章纲");
    }
  }
  async function generate(task: Task = "章纲") {
    if (generating || !ready()) return;
    generating = true;
    const owner = b();
    review(null);
    workflowStatus.set("生成中");
    try {
      const result = await runLocal(model(), idea(), task);
      if (task === "章纲") parseOutline(result.output);
      if (!ready() || !data().books.includes(owner)) throw Error();
      edit(() => {
        owner.runs ??= [];
        owner.runs.unshift(result);
      });
      if (owner === b()) review(result);
      else workflowStatus.set("已保存在发起作品的工作流历史中");
    } catch {
      workflowStatus.set(
        "未能生成，请检查本机 Ollama、已下载的本地模型、输入及返回格式",
      );
    } finally {
      generating = false;
    }
  }
  function acceptText(notes: boolean) {
    const run = activeRun();
    if (!run || run.applied || !b().runs?.includes(run) || !ready()) return;
    edit(() => {
      if (notes) b().notes = [b().notes, run.output].filter(Boolean).join("\n");
      else {
        snapshot(c());
        write(
          c(),
          [c().body, run.output].filter(Boolean).join("\n"),
          new Date(),
          true,
        );
      }
      run.applied = true;
    });
    review(null);
    panel.set(false);
  }
  function adopt() {
    const result = proposal();
    const run = activeRun();
    if (!result || !ready() || !run || run.applied || !b().runs?.includes(run))
      return;
    edit(() => {
      run.applied = true;
      data().index =
        data().books.push({
          ...book(1),
          name: result.name,
          chapters: result.titles.map((title, i) => ({
            ...chapter(i + 1),
            title,
          })),
        }) - 1;
    });
    review(null);
    enter();
  }
  const ranks = signal(""),
    rankTitle = signal("七猫大热榜"),
    rankPage = signal(1),
    female = signal(false);
  const chart = signal<Chart>(1);
  const currentRows = signal<RankingRow[]>([]);
  async function exportRanks() {
    if (!process.dataDir || !currentRows().length) return;
    const path =
      process.dataDir +
      "/qimao-" +
      chart() +
      "-" +
      rankPage() +
      "-" +
      Date.now() +
      ".csv";
    try {
      await atomic(path, rankCsv(currentRows()));
      ranks.set(ranks() + "\n已导出 " + path);
      try {
        await revealPath(path);
      } catch {}
    } catch {
      ranks.set(ranks() + "\n导出失败");
    }
  }
  let requestId = 0;
  async function loadRanks(girl: boolean, page: number, kind: Chart = chart()) {
    if (page < 1 || page > 5) return;
    chart.set(kind);
    currentRows.set([]);
    female.set(girl);
    rankPage.set(page);
    rankTitle.set(
      "七猫" +
        charts[kind] +
        " · " +
        (girl ? "女频" : "男频") +
        " · 第 " +
        page +
        " 页",
    );
    const id = ++requestId;
    ranks.set("正在读取");
    try {
      const result = await qimao(girl, page, kind);
      const path =
        process.dataDir +
        "/rank-" +
        kind +
        "-" +
        Number(girl) +
        "-" +
        page +
        ".json";
      let previous: RankingRow[] = [];
      if (process.dataDir)
        try {
          const rows = JSON.parse(await readFile(path, "utf8"));
          if (Array.isArray(rows) && rows.every((r) => r?.id)) previous = rows;
        } catch {}
      if (id !== requestId) return;
      currentRows.set(result);
      ranks.set(summarize(result, previous));
      if (process.dataDir)
        try {
          await atomic(path, JSON.stringify(result));
        } catch {
          if (id === requestId) ranks.set(ranks() + "\n本次记录未缓存");
        }
    } catch {
      if (id === requestId) ranks.set("七猫读取失败，请重试");
    }
  }
  const volumeInput = signal(""),
    volumeStatus = signal("");
  function addVolume() {
    edit(() => {
      if (!createVolume(b(), volumeInput())) {
        volumeStatus.set("请输入未使用的卷名");
        return;
      }
      volumeStatus.set("已建立空卷");
      volumeInput.set("");
    });
  }
  const replaceRequest = signal("");
  const replacementToken = () =>
    JSON.stringify([revision, data().index, query(), replacement()]);
  function replaceBook() {
    if (!query()) return;
    if (replaceRequest() !== replacementToken()) {
      replaceRequest.set(replacementToken());
      return;
    }
    replaceRequest.set("");
    edit(() => {
      for (const item of b().chapters) replace(item, query(), replacement());
    });
  }
  const emptyVolumes = () =>
    (b().volumeNames ?? []).filter(
      (v) => !b().chapters.some((ch) => ch.volume === v),
    );
  async function exportBook(txt: boolean) {
    try {
      const payload = compatible(b());
      const raw = txt
        ? [
            payload.book.title,
            ...payload.volumes.flatMap((v) => [
              v.title,
              ...payload.chapters
                .filter((ch) => ch.volumeId === String(v.id))
                .flatMap((ch) => [ch.title, ch.textContent]),
            ]),
          ].join("\n\n")
        : JSON.stringify(payload);
      if (!process.dataDir) {
        buffer.set(raw);
        message.set("请复制下方内容保存");
        return;
      }
      const path =
        process.dataDir + "/book-" + Date.now() + (txt ? ".txt" : ".json");
      await atomic(path, raw);
      message.set("已导出 " + path);
      try {
        await revealPath(path);
      } catch {}
    } catch {
      message.set("导出失败");
    }
  }
  const staged = signal<ReturnType<typeof importArchive> | null>(null);
  const confirmReplace = signal(false);
  const zipMessage = signal("");
  const archivePath = (hash: string) => {
    if (!process.dataDir || !/^[0-9a-f]{64}$/.test(hash)) throw Error();
    return process.dataDir + "/source-" + hash + ".zip";
  };
  let zipBusy = false;
  async function stageZip() {
    if (!ready() || zipBusy) return;
    zipBusy = true;
    staged.set(null);
    confirmReplace.set(false);
    zipMessage.set("");
    try {
      const [picked] = await Picker.pickFiles();
      if (!picked) return;
      if (!picked.file || !process.dataDir) throw Error();
      const bytes = new Uint8Array(await picked.file.arrayBuffer());
      const parsed = importArchive(bytes, Date.now() + "-" + Math.random());
      const path = archivePath(parsed.source);
      await atomic(path, bytes);
      if (digest(await readFile(path)) !== parsed.source) throw Error();
      staged.set(parsed);
      zipMessage.set(
        "校验通过 · " +
          parsed.data.books.length +
          " 部作品 · " +
          parsed.entries +
          " 个文件",
      );
    } catch {
      zipMessage.set(
        "未恢复。请检查文件目录、包版本、校验清单、附件和正文冲突。",
      );
    } finally {
      zipBusy = false;
    }
  }
  const previousPath = signal("");
  const zipJournal = "zip.restore.pending";
  async function stagePrevious() {
    if (!ready() || zipBusy || !previousPath()) return;
    zipBusy = true;
    staged.set(null);
    confirmReplace.set(false);
    try {
      const previous = decode(await readFile(previousPath(), "utf8"));
      staged.set({ data: previous, source: "", entries: 0 });
      zipMessage.set(
        "已读取覆盖前快照 · " +
          previous.books.length +
          " 部作品。选择覆盖恢复或追加。",
      );
    } catch {
      zipMessage.set("原库快照不可读，未更改作品");
    } finally {
      zipBusy = false;
    }
  }
  async function restoreZip(replaceAll: boolean) {
    const pick = staged();
    if (!pick || !ready() || zipBusy || !process.dataDir) return;
    if (replaceAll && !confirmReplace()) {
      confirmReplace.set(true);
      return;
    }
    zipBusy = true;
    let safety = "";
    let priorStatus = "";
    zipMessage.set("正在校验并准备恢复，请勿退出");
    try {
      const before = JSON.stringify(data()),
        id = revision;
      if (pick.source) {
        const archive = await readFile(archivePath(pick.source));
        if (digest(archive) !== pick.source) throw Error();
      }
      if (replaceAll) {
        safety = process.dataDir + "/before-restore-" + Date.now() + ".json";
        await atomic(safety, before);
        if ((await readFile(safety, "utf8")) !== before) throw Error();
      }
      if (id !== revision) throw Error();
      const next =
        replaceAll && !pick.source
          ? decode(JSON.stringify(pick.data))
          : decode(before);
      next.index = replaceAll ? pick.data.index : next.books.length;
      next.books = replaceAll
        ? pick.data.books
        : next.books.concat(pick.data.books);
      const raw = JSON.stringify(next);
      ready.set(false);
      await primary;
      await pending;
      clearTimeout(completion);
      priorStatus = status();
      status.set("正在提交恢复");
      zipMessage.set("正在提交恢复，请勿退出");
      // Bind the old state before publishing. The main file rename is the commit point.
      if ((await Storage.getItem(key)) !== "@file")
        await atomic(mainPath, before);
      await Storage.setItem(key, "@file");
      if (safety) {
        await Storage.setItem("zip.previous", safety);
        previousPath.set(safety);
      }
      await Storage.setItem(zipJournal, "1");
      try {
        await atomic(mainPath, raw);
      } catch (error) {
        if ((await readFile(mainPath, "utf8")) !== raw) throw error;
      }
      data.set(next);
      const applied = ++revision;
      staged.set(null);
      confirmReplace.set(false);
      status.set("已提交，正在写入副本");
      try {
        await saveCopy(raw, applied);
        status.set("已保存");
      } catch {
        status.set("已保存 · 副本写入失败");
      }
      zipMessage.set(
        "作品已恢复" + (safety ? "，原库快照 " + safety : "，原有作品已保留"),
      );
    } catch {
      confirmReplace.set(false);
      if (priorStatus)
        status.set(priorStatus === "保存中" ? "已保存" : priorStatus);
      zipMessage.set("恢复未提交，原作品仍保留。请检查空间后重试。");
    } finally {
      ready.set(true);
      zipBusy = false;
    }
  }
  async function saveZip() {
    if (!ready() || zipBusy || !process.dataDir) return;
    zipBusy = true;
    try {
      const copy = decode(JSON.stringify(data()));
      const source = copy.books[copy.index].archive?.source;
      const bytes = exportArchive(
        copy,
        source ? await readFile(archivePath(source)) : undefined,
      );
      const path = process.dataDir + "/inkboat-" + Date.now() + ".zip";
      await atomic(path, bytes);
      if (digest(await readFile(path)) !== digest(bytes)) throw Error();
      zipMessage.set(
        "已导出 " + archiveScope(copy).length + " 部作品 · " + path,
      );
      try {
        await revealPath(path);
      } catch {}
    } catch {
      zipMessage.set("导出失败，检查原包是否完整、可用空间及作品关联");
    } finally {
      zipBusy = false;
    }
  }
  let importing = false;
  async function pickLibrary() {
    if (!ready() || importing) return;
    importing = true;
    try {
      const [picked] = await Picker.pickFiles();
      if (!picked) return;
      buffer.set("");
      if (!picked.file) throw Error();
      if (/\.json$/i.test(picked.name)) {
        const raw = await picked.file.text();
        readTransfer(raw);
        buffer.set(raw);
      } else {
        if (!process.dataDir) throw Error();
        const source =
          "legacy-" +
          Date.now() +
          "-" +
          Math.random().toString(36).slice(2) +
          ".sqlite";
        const path = process.dataDir + "/" + source;
        await mkdir(process.dataDir, { recursive: true });
        await writeFile(path, new Uint8Array(await picked.file.arrayBuffer()));
        const imported = await legacy(async (sql) => {
          const out = await process.run("/usr/bin/sqlite3", [
            "-init",
            "/dev/null",
            "-safe",
            "-readonly",
            "-json",
            path,
            "PRAGMA trusted_schema=OFF;" + sql,
          ]);
          if (out.code !== 0) throw Error();
          return JSON.parse(out.stdout.trim() || "[]");
        }, source);
        buffer.set(JSON.stringify(imported));
      }
      message.set("已解析，请点追加导入确认");
    } catch {
      message.set("读取失败，请检查库完整性、冲突、多版本或文件大小");
    } finally {
      importing = false;
    }
  }
  const mainPath = process.dataDir + "/inkboat-library.json";
  const timedPath = (slot: number) =>
    process.dataDir + "/inkboat-auto-" + slot + ".json";
  async function atomic(path: string, raw: string | Uint8Array) {
    await mkdir(process.dataDir!, { recursive: true });
    await writeFile(path + ".tmp", raw);
    await rename(path + ".tmp", path);
  }
  let primary = Promise.resolve(),
    archived = 0;
  const backupStatus = signal("");
  const prefs = () => data().preferences;
  const progress = computed<ReturnType<typeof activity>>(() =>
    activity(data(), currentOnly()),
  );
  const copiesInput = signal(""),
    dailyInput = signal(""),
    monthlyInput = signal("");
  let lastBackup = Date.now();
  function configure() {
    const copies = Number(copiesInput() || prefs().copies);
    const daily = Number(dailyInput() || prefs().daily);
    const monthly = Number(monthlyInput() || prefs().monthly);
    if (
      ![copies, daily, monthly].every(
        (n) => Number.isSafeInteger(n) && n > 0,
      ) ||
      copies > 100
    ) {
      backupStatus.set("请输入正整数，备份份数最多 100");
      return;
    }
    edit(() => Object.assign(prefs(), { copies, daily, monthly }));
    backupStatus.set("设置已应用，缩减轮换范围不会删除旧文件");
  }
  let saving = false;
  async function archive(manual = false) {
    if (!ready() || saving || (!manual && archived === revision)) return;
    saving = true;
    const id = revision;
    try {
      if (!process.dataDir) throw Error();
      const cursor = Number((await Storage.getItem("archive.cursor")) ?? 0);
      const slot =
        Number.isSafeInteger(cursor) && cursor >= 0
          ? cursor % prefs().copies
          : 0;
      await atomic(timedPath(slot), JSON.stringify(data()));
      await Storage.setItem("archive.cursor", String(slot + 1));
      lastBackup = Date.now();
      archived = id;
      backupStatus.set(
        "文件备份 " + (slot + 1) + " · " + new Date().toLocaleString(),
      );
    } catch {
      backupStatus.set("文件备份失败");
    } finally {
      saving = false;
    }
  }
  if (process.dataDir) {
    const timer = setInterval(() => {
      if (Date.now() - lastBackup >= prefs().minutes * 60000) archive();
    }, 60000);
    cleanup(() => clearInterval(timer));
  }
  const slotInput = signal("");
  async function loadSlot() {
    try {
      buffer.set("");
      const n = Number(slotInput());
      if (!Number.isInteger(n) || n < 1 || n > 100 || !process.dataDir)
        throw Error();
      const raw = await readFile(timedPath(n - 1), "utf8");
      const copy = decode(raw);
      buffer.set(raw);
      message.set("已读取 " + copy.books.length + " 部作品，点击追加导入恢复");
    } catch {
      message.set("备份编号无效、文件不存在或已损坏");
    }
  }
  const backupPath = process.dataDir + "/inkboat-recovery.json";
  async function readCopy() {
    const copy = await Storage.getItem(key + ".backup");
    if (copy === "@file" && process.dataDir)
      return readFile(backupPath, "utf8");
    return copy;
  }
  let pending = Promise.resolve();
  async function saveCopy(raw: string, id: number) {
    if (!process.dataDir) return Storage.setItem(key + ".backup", raw);
    await atomic(backupPath, raw);
    if (id !== revision) return;
    await Storage.setItem(key + ".backup", "@file");
    // A ZIP commit waits on the same copy queue. Only the latest successful
    // revision may clear the journal, including copies from a manual retry.
    if (
      id === revision &&
      (await Storage.getItem(zipJournal)) === "1" &&
      id === revision
    )
      await Storage.removeItem(zipJournal);
  }
  Storage.getItem(key)
    .then(async (raw) => {
      try {
        if (raw === "@file") raw = await readFile(mainPath, "utf8");
        if (raw == null) {
          const backup = await readCopy();
          if (backup != null) throw Error();
        }
        data.set(decode(raw));
      } catch {
        const copy = await readCopy();
        if (!copy) throw Error();
        data.set(decode(copy));
        if (process.dataDir) {
          try {
            await atomic(mainPath, copy);
            await Storage.setItem(key, "@file");
          } catch {
            ready.set(true);
            status.set("已恢复备份 · 主文件修复失败，请重试保存");
            return;
          }
        }
        ready.set(true);
        status.set("已恢复备份");
        return;
      }
      if (process.dataDir) {
        const previous = await Storage.getItem("zip.previous");
        if (
          previous?.startsWith(process.dataDir + "/before-restore-") &&
          /^before-restore-\d+\.json$/.test(
            previous.slice(process.dataDir.length + 1),
          )
        )
          previousPath.set(previous);
        if (raw != null && (await Storage.getItem(zipJournal)) === "1") {
          try {
            await saveCopy(raw, revision);
          } catch {
            ready.set(true);
            status.set("已保存 · 副本写入失败");
            return;
          }
        }
      }
      ready.set(true);
      status.set(raw == null ? "尚未写入" : "已保存");
    })
    .catch(() => status.set("读取失败，已禁止写入"));
  function edit(change: () => void) {
    if (!ready()) return;
    const owner = b();
    const draft = owner.chapters.length ? null : c();
    change();
    if (
      draft &&
      !owner.chapters.length &&
      (draft.body ||
        draft.title !== "第1章" ||
        draft.volume !== (owner.volumeNames?.[0] ?? "第一卷"))
    ) {
      owner.chapters.push(draft);
      emptyDrafts.delete(owner);
    }
    data.set({ ...data() });
    const id = ++revision;
    clearTimeout(completion);
    status.set("保存中");
    const raw = JSON.stringify(data());
    primary = primary
      .then(async () => {
        if (id !== revision) return;
        if (!process.dataDir) return Storage.setItem(key, raw);
        await atomic(mainPath, raw);
        await Storage.setItem(key, "@file");
      })
      .then(
        () => {
          if (id === revision) {
            completion = setTimeout(() => {
              if (id === revision) status.set("已保存");
            }, 220);
            pending = pending
              .then(async () => {
                if (id === revision) await saveCopy(raw, id);
              })
              .catch(() => {
                if (id === revision) {
                  clearTimeout(completion);
                  status.set("已保存 · 副本写入失败");
                }
              });
          }
        },
        () => {
          if (id === revision) status.set("保存失败，请复制备份");
        },
      );
  }
  const matches = () =>
    b()
      .chapters.map((item, i) => ({ item, i }))
      .filter(
        ({ item }) =>
          item.title.includes(query()) || item.body.includes(query()),
      );

  return (
    <View class="flex-1 bg-[#fcfbf7] dark:bg-[#122526]">
      <View class="flex-row items-center px-3 h-14 border-b border-[#e8e5dc] dark:border-[#365252] gap-1">
        {shelf() ? (
          <Image
            accessibilityLabel="砚舟"
            src={dark() ? horizontalDark : horizontal}
            style={{ width: (40 * 3330) / 1254, height: 40 }}
          />
        ) : (
          <View class="flex-row gap-1 items-center">
            <Button
              class="flex-row items-center gap-1 py-2"
              onPress={() => shelf.set(true)}
            >
              <Image
                src={dark() ? smallDark : small}
                style={{
                  width:
                    windowSize().width < 640
                      ? 16
                      : windowSize().width < 1100
                        ? 20
                        : 24,
                  height:
                    windowSize().width < 640
                      ? 16
                      : windowSize().width < 1100
                        ? 20
                        : 24,
                }}
              />
              <Text class="text-sm text-[#504c44] dark:text-[#d8d6ca]">
                书架
              </Text>
            </Button>
            <Action
              label="目录"
              run={() => {
                if (wide()) {
                  drawer.set(false);
                  drawerClosed.set(!drawerClosed());
                } else drawer.set(!drawer());
              }}
            />
          </View>
        )}
        <View class="flex-1" />
        {shelf() ? (
          <Action
            label="新建作品"
            run={() => {
              edit(() => {
                data().index =
                  data().books.push(book(data().books.length + 1)) - 1;
              });
              enter();
              section.set("设定");
            }}
          />
        ) : (
          <View class="flex-row gap-2">
            <Action label="设定" run={() => toggle("设定")} />
            <Action label="替换" run={() => toggle("替换")} />
            <Action label="历史" run={() => toggle("历史")} />
            <Action
              label="工具"
              run={() => {
                drawer.set(false);
                typesetting.set(null);
                panel.set(!panel());
                section.set("");
              }}
            />
          </View>
        )}
      </View>
      {!process.dataDir && failed() && ready() ? (
        <Text class="bg-[#a42f23] p-2 text-white">
          无文件目录，主库和副本共用 5 MB。请通过工具导出
          JSON，退出前复制到安全位置。
        </Text>
      ) : null}
      {failed() ? (
        <View class="flex-row">
          <Text class="bg-[#a42f23] p-2 text-white font-bold">{status()}</Text>
          {ready() ? (
            <Action label="重试保存" run={() => edit(() => {})} />
          ) : null}
        </View>
      ) : null}
      {shelf() ? (
        <Scroll class="flex-1">
          <View
            style={{
              width: Math.min(850, windowSize().width - 64),
              alignSelf: "center",
              paddingTop: 56,
            }}
          >
            <View class="flex-row items-center gap-3">
              <View class="w-5 h-[2px] bg-[#ac3929]" />
              <Text class="text-[#a33323] dark:text-[#d8d6ca] text-sm">
                上次写到
              </Text>
            </View>
            <View class="mt-6 flex-row items-center gap-4">
              <View class="flex-1 gap-3">
                <Text
                  style={{
                    fontFamily: "Songti SC",
                    fontSize: 38,
                    color: dark() ? "#faf7ef" : "#221f19",
                  }}
                >
                  {b().name || "未命名作品"}
                </Text>
                <Text class="text-base text-[#4f4a40] dark:text-[#d8d6ca]">
                  {c().title || "未命名章节"}
                </Text>
              </View>
              <Button class="bg-[#a63324] px-6 py-3 rounded-sm" onPress={enter}>
                <Text class="text-white text-base">继续写作</Text>
              </Button>
            </View>
            <Text class="text-sm text-[#797366] dark:text-[#d8d6ca] mt-5">
              {b().chapters.length} 章　·　{total(b())} 字
            </Text>
            <View class="mt-14 pb-3 border-b border-[#d8d3c8] dark:border-[#365252] flex-row items-center">
              <Text class="text-lg flex-1 dark:text-[#faf7ef]">其他作品</Text>
              <Text class="text-xs text-[#777166] dark:text-[#d8d6ca]">
                共 {data().books.length - 1} 部
              </Text>
            </View>
            <Each
              of={data()
                .books.map((item, i) => ({ item, i }))
                .filter((x) => x.i !== data().index)}
            >
              {(row) => (
                <Button
                  class="flex-row py-5 items-center gap-4 border-b border-[#eae6dd] dark:border-[#365252]"
                  onPress={() => {
                    edit(() => {
                      data().index = row().i;
                    });
                    enter();
                  }}
                >
                  <Text
                    style={{
                      fontFamily: "Songti SC",
                      fontSize: 21,
                      color: dark() ? "#faf7ef" : "#221f19",
                      flex: 1,
                    }}
                  >
                    {row().item.name || "未命名作品"}
                  </Text>
                  <Text class="flex-1 text-sm text-[#716b61] dark:text-[#d8d6ca]">
                    {row().item.chapters[row().item.index]?.title ?? "暂无章节"}
                  </Text>
                  <Text class="text-sm text-[#716b61] dark:text-[#d8d6ca]">
                    {total(row().item)} 字
                  </Text>
                </Button>
              )}
            </Each>
          </View>
        </Scroll>
      ) : (
        <View class="flex-1 flex-row">
          <View
            class={
              visible()
                ? wide()
                  ? "w-[206px] bg-[#f5f3ec] dark:bg-[#193031] px-5 py-6 gap-4"
                  : "flex-1 px-6 py-5 gap-4"
                : "hidden"
            }
          >
            <Text
              class="dark:text-[#faf7ef]"
              style={{ fontFamily: "Songti SC", fontSize: 22 }}
            >
              {b().name}
            </Text>
            <Input
              placeholder="全书搜索"
              value={query()}
              onChange={(e) => query.set(e.value)}
            />
            <Scroll class="flex-1">
              <Each of={matches()}>
                {(row) => (
                  <View>
                    {row().i === 0 ||
                    b().chapters[row().i - 1]?.volume !== row().item.volume ||
                    query() ? (
                      <Text class="text-xs text-[#797368] dark:text-[#d8d6ca] mt-2">
                        {row().item.volume}
                      </Text>
                    ) : null}
                    <Button
                      testID={"chapter-" + row().i}
                      class="py-3"
                      onPress={() => {
                        edit(() => {
                          b().index = row().i;
                        });
                        drawer.set(false);
                        section.set("");
                        panel.set(false);
                      }}
                    >
                      <View class="flex-row gap-2">
                        {splitTitle(row().item.title).number ? (
                          <Text
                            style={{
                              fontSize: 14,
                              lineHeight: 23,
                              color:
                                row().i === b().index
                                  ? dark()
                                    ? "#ff7353"
                                    : "#ae3624"
                                  : dark()
                                    ? "#faf7ef"
                                    : "#514d44",
                            }}
                          >
                            {splitTitle(row().item.title).number}
                          </Text>
                        ) : null}
                        <Text
                          class="flex-1"
                          style={{
                            fontSize: 14,
                            lineHeight: 23,
                            color:
                              row().i === b().index
                                ? dark()
                                  ? "#ff7353"
                                  : "#ae3624"
                                : dark()
                                  ? "#faf7ef"
                                  : "#514d44",
                          }}
                        >
                          {splitTitle(row().item.title).name}
                        </Text>
                      </View>
                    </Button>
                  </View>
                )}
              </Each>
            </Scroll>

            <Action
              label="新建章节"
              run={() =>
                edit(() => {
                  const next = chapter(b().chapters.length + 1);
                  next.volume = c().volume;
                  if (b().chapters.length) b().index++;
                  b().chapters.splice(b().index, 0, next);
                  query.set("");
                  drawer.set(false);
                })
              }
            />

            {!wide() ? (
              <Action
                label="返回写作"
                run={() => {
                  drawer.set(false);
                  drawerClosed.set(true);
                }}
              />
            ) : null}
          </View>
          <View class={visible() && !wide() ? "hidden" : "flex-1 items-center"}>
            <View
              class="flex-1 py-5 gap-3"
              style={{
                width: Math.min(
                  726,
                  windowSize().width - (visible() ? 206 : 0) - 48,
                ),
              }}
            >
              {richVisible() ? (
                <Typeset
                  target={c()}
                  save={edit}
                  close={() => typesetting.set(null)}
                />
              ) : panel() ? (
                <Scroll class="flex-1">
                  <View class="gap-3">
                    <Text class="dark:text-[#faf7ef]">
                      当前章所属卷 · 同名归组
                    </Text>
                    <Action
                      label="富文本排版"
                      run={() => {
                        panel.set(false);
                        typesetting.set(c());
                      }}
                    />
                    <Text class="dark:text-[#faf7ef]">
                      普通编辑保留标题、段落和行内标记。复杂节点请在排版模式修改，转纯文本前自动留版。
                    </Text>
                    <View class="flex-row gap-2">
                      <Input
                        class="flex-1 h-9 dark:text-[#faf7ef]"
                        placeholder="新卷名"
                        testID="volumeName"
                        value={volumeInput()}
                        onChange={(e) => volumeInput.set(e.value)}
                      />
                      <Action label="新建空卷" run={addVolume} />
                    </View>
                    <Text class="dark:text-[#faf7ef]">{volumeStatus()}</Text>
                    {emptyVolumes().map((v) => (
                      <Action
                        label={"在空卷新建章节 · " + v}
                        run={() =>
                          edit(() => {
                            b().chapters.push({
                              ...chapter(b().chapters.length + 1),
                              volume: v,
                            });
                            const added = b().chapters.at(-1)!;
                            const order = volumeOrder(b());
                            b().chapters.sort(
                              (a, b) =>
                                order.indexOf(a.volume) -
                                order.indexOf(b.volume),
                            );
                            b().index = b().chapters.indexOf(added);
                            panel.set(false);
                          })
                        }
                      />
                    ))}
                    <Input
                      value={c().volume}
                      onChange={(e) =>
                        edit(() => {
                          c().volume = e.value;
                        })
                      }
                    />
                    <View class="flex-row gap-2">
                      <Action
                        label="卷上移"
                        run={() => edit(() => move(b(), -1, true))}
                      />
                      <Action
                        label="卷下移"
                        run={() => edit(() => move(b(), 1, true))}
                      />
                    </View>
                    <View class="flex-row gap-2">
                      <Action
                        label="章上移"
                        run={() => edit(() => move(b(), -1))}
                      />
                      <Action
                        label="章下移"
                        run={() => edit(() => move(b(), 1))}
                      />
                    </View>
                    <Action
                      label="切换打字音"
                      run={async () => {
                        try {
                          sound = sound
                            ? undefined
                            : await Sound.load(clickWave());
                          message.set(sound ? "音效开启" : "音效关闭");
                        } catch {
                          message.set("无法加载音效");
                        }
                      }}
                    />
                    <Text class="dark:text-[#faf7ef]">
                      请选择已关闭且完整的 SQLite
                      独立副本。原库副本会保留在本机应用目录。
                    </Text>
                    <Text class="dark:text-[#faf7ef]">
                      易作 ZIP ·
                      仅本机。原包会保存在应用目录，附件和设置随同批作品导出，可能包含私密密钥。导入不启用配置。
                    </Text>
                    <View class="flex-row gap-2">
                      <Action label="选择易作 ZIP" run={stageZip} />
                      <Action
                        label={
                          b().archive ? "导出同批 ZIP" : "导出本地作品 ZIP"
                        }
                        run={saveZip}
                      />
                    </View>
                    <Text class="dark:text-[#faf7ef]">{zipMessage()}</Text>
                    {previousPath() ? (
                      <Action label="读取覆盖前快照" run={stagePrevious} />
                    ) : null}
                    {staged() ? (
                      <View class="gap-1">
                        <Action
                          label="追加包内作品"
                          run={() => restoreZip(false)}
                        />
                        <Action
                          label={
                            confirmReplace()
                              ? "确认覆盖全部作品并留存原库"
                              : "覆盖恢复作品"
                          }
                          run={() => restoreZip(true)}
                        />
                        <Action
                          label="取消恢复"
                          run={() => {
                            if (!zipBusy) {
                              staged.set(null);
                              zipMessage.set("");
                            }
                          }}
                        />
                      </View>
                    ) : null}
                    <Action label="选择旧库或 JSON" run={pickLibrary} />
                    <View class="flex-row gap-2">
                      <Action
                        label="导出易作单书 JSON"
                        run={() => exportBook(false)}
                      />
                      <Action
                        label="导出本书 TXT"
                        run={() => exportBook(true)}
                      />
                    </View>
                    <Text class="dark:text-[#faf7ef]">{message()}</Text>
                    <View class="flex-row gap-2">
                      <Action
                        label="导出 JSON"
                        run={() => buffer.set(JSON.stringify(data()))}
                      />
                      <Action label="追加导入" run={append} />
                    </View>
                    <Input
                      multiline
                      class="dark:text-[#faf7ef] h-32 bg-white dark:bg-[#20393a]"
                      testID="transfer"
                      placeholder="粘贴 JSON 或复制备份"
                      value={buffer()}
                      onChange={(e) => buffer.set(e.value)}
                    />
                    <Action
                      label="生成续写提示词（离线）"
                      run={() =>
                        buffer.set(
                          "根据设定：" +
                            b().notes +
                            "，接续以下章节，先列冲突再写下文。\n" +
                            c().body,
                        )
                      }
                    />
                    <Text class="dark:text-[#faf7ef]">写作日历 · 每日新增</Text>
                    <View class="flex-row gap-3">
                      <Action label="上月" run={() => shift(-1)} />
                      <Action label="本月" run={() => month.set(new Date())} />
                      <Action label="下月" run={() => shift(1)} />
                      <Action
                        label={currentOnly() ? "范围 · 本书" : "范围 · 全部"}
                        run={() => currentOnly.set(!currentOnly())}
                      />
                    </View>
                    <Text class="dark:text-[#faf7ef]">{grid().title}</Text>
                    <Text class="dark:text-[#faf7ef]">
                      本月模型采纳 {grid().ai} 字 · 其他输入 {grid().other}{" "}
                      字（含粘贴和旧记录）
                    </Text>
                    <View class="flex-row">
                      {"一二三四五六日".split("").map((day) => (
                        <Text class="flex-1 dark:text-[#faf7ef]">{day}</Text>
                      ))}
                    </View>
                    {grid().weeks.map((week) => (
                      <View class="flex-row">
                        {week.map((d) => (
                          <View class="flex-1">
                            <Text class="dark:text-[#faf7ef]">
                              {d ? String(d) : ""}
                            </Text>
                            <Text class="text-xs text-[#548780]">
                              {d && grid().totals[d - 1]
                                ? "+" + grid().totals[d - 1]
                                : ""}
                            </Text>
                          </View>
                        ))}
                      </View>
                    ))}
                    <Text class="dark:text-[#faf7ef]">
                      今日 {progress().today} / {prefs().daily} 字 · 连续{" "}
                      {progress().streak} 天 · 所选月{" "}
                      {grid().totals.reduce((a, b) => a + b, 0)} /{" "}
                      {prefs().monthly} 字
                    </Text>
                    <Text class="dark:text-[#faf7ef]">
                      近七日新增（最右为今日）
                    </Text>
                    <View class="flex-row items-end gap-2">
                      {progress().week.map((n) => (
                        <View class="flex-1">
                          <Text class="dark:text-[#faf7ef] text-xs">{n}</Text>
                          <View
                            class="bg-[#548780]"
                            style={{
                              height: Math.max(1, (64 * n) / progress().max),
                            }}
                          />
                        </View>
                      ))}
                    </View>
                    <View class="flex-row gap-2">
                      <Input
                        class="flex-1 h-9 dark:text-[#faf7ef]"
                        value={dailyInput()}
                        placeholder="日目标"
                        onChange={(e) => dailyInput.set(e.value)}
                      />
                      <Input
                        class="flex-1 h-9 dark:text-[#faf7ef]"
                        value={monthlyInput()}
                        placeholder="月目标"
                        onChange={(e) => monthlyInput.set(e.value)}
                      />
                    </View>
                    <Text class="dark:text-[#faf7ef]">
                      每 {prefs().minutes} 分钟备份变更 · 轮换 {prefs().copies}{" "}
                      份
                    </Text>
                    <View class="flex-row gap-2">
                      {[10, 20, 30].map((m) => (
                        <Action
                          label={m + " 分钟"}
                          run={() =>
                            edit(() => {
                              prefs().minutes = m;
                            })
                          }
                        />
                      ))}
                    </View>
                    <View class="flex-row gap-2">
                      <Input
                        class="flex-1 h-9 dark:text-[#faf7ef]"
                        value={copiesInput()}
                        placeholder="备份份数 1–100"
                        onChange={(e) => copiesInput.set(e.value)}
                      />
                      <Action label="应用目标和份数" run={configure} />
                    </View>
                    <Text class="dark:text-[#faf7ef]">{backupStatus()}</Text>
                    <Action label="立即备份" run={() => archive(true)} />
                    <Input
                      value={slotInput()}
                      placeholder="备份编号 1–100"
                      onChange={(e) => slotInput.set(e.value)}
                    />
                    <Action label="读取文件备份" run={loadSlot} />
                    <Text class="dark:text-[#faf7ef]">{stats(data())}</Text>
                    <Text class="dark:text-[#faf7ef]">
                      工作流建书及改稿 · 仅向本机 Ollama
                      发送手动填写的输入。请使用本地模型，结果及用量保存在本书历史。
                    </Text>
                    <Input
                      placeholder="本地模型名"
                      value={model()}
                      onChange={(e) => model.set(e.value)}
                    />
                    <Input
                      placeholder="构思、章纲、待改片段或自定义指令"
                      multiline
                      class="h-24 dark:text-[#faf7ef]"
                      value={idea()}
                      onChange={(e) => idea.set(e.value)}
                    />
                    <Action label="生成书名和章纲" run={() => generate()} />
                    {(
                      [
                        ["正文", "设定", "润色"],
                        ["扩写", "纠错", "取名"],
                        ["简介", "拆解", "自定义"],
                      ] as Task[][]
                    ).map((line) => (
                      <View class="flex-row gap-3">
                        {line.map((t) => (
                          <Action label={t} run={() => generate(t)} />
                        ))}
                      </View>
                    ))}
                    <Text class="dark:text-[#faf7ef]">{workflowStatus()}</Text>
                    {proposal() ? (
                      <Action label="按章纲新建作品" run={adopt} />
                    ) : null}
                    {activeRun() &&
                    !activeRun()?.applied &&
                    !proposal() &&
                    b().runs?.includes(activeRun()!) ? (
                      <View class="flex-row gap-2">
                        <Action
                          label="追加本章"
                          run={() => acceptText(false)}
                        />
                        <Action label="追加设定" run={() => acceptText(true)} />
                        <Action label="放弃采纳" run={() => review(null)} />
                      </View>
                    ) : null}
                    <Text class="dark:text-[#faf7ef]">
                      本书工作流历史 · 输入 / 输出 token
                    </Text>
                    {(b().runs ?? []).map((r) => (
                      <Action
                        label={
                          r.task +
                          " · " +
                          r.model +
                          " · " +
                          r.inputTokens +
                          " / " +
                          r.outputTokens +
                          (r.applied ? " 已采纳" : " 待查看") +
                          " · " +
                          new Date(r.time).toLocaleString()
                        }
                        run={() => review(r)}
                      />
                    ))}
                    <Text class="dark:text-[#faf7ef]">{rankTitle()}</Text>
                    <View class="flex-row gap-2">
                      <Action
                        label="读取男频"
                        run={() => loadRanks(false, 1)}
                      />
                      <Action label="读取女频" run={() => loadRanks(true, 1)} />
                      <Action
                        label="上一页"
                        run={() => loadRanks(female(), rankPage() - 1)}
                      />
                      <Action
                        label="下一页"
                        run={() => loadRanks(female(), rankPage() + 1)}
                      />
                    </View>
                    <View class="flex-row gap-2">
                      {([1, 2, 4] as Chart[]).map((k) => (
                        <Action
                          label={charts[k]}
                          run={() => loadRanks(female(), 1, k)}
                        />
                      ))}
                      {currentRows().length ? (
                        <Action label="本页 CSV" run={exportRanks} />
                      ) : null}
                    </View>
                    <Text class="dark:text-[#faf7ef]">{ranks()}</Text>
                    <Text class="dark:text-[#faf7ef]">本地作品字数榜</Text>
                    <Text class="dark:text-[#faf7ef]">{ranking(data())}</Text>
                    <Text class="dark:text-[#faf7ef]">Markdown 预览</Text>
                    <TextView markdown={c().body} />
                  </View>
                </Scroll>
              ) : (
                <View class="flex-1">
                  {section() === "设定" ? (
                    <View class="gap-2 pb-4">
                      <Text class="dark:text-[#faf7ef]">作品名</Text>
                      <Input
                        class="h-9"
                        placeholder="作品名"
                        value={b().name}
                        onChange={(e) =>
                          edit(() => {
                            b().name = e.value;
                          })
                        }
                      />
                      <Text class="dark:text-[#faf7ef]">完整章题</Text>
                      <Input
                        placeholder="含章号的章题"
                        value={c().title}
                        onChange={(e) =>
                          edit(() => {
                            c().title = e.value;
                          })
                        }
                      />
                      <Text class="dark:text-[#faf7ef]">作品设定</Text>
                      <Input
                        class="dark:text-[#faf7ef] h-24 bg-white dark:bg-[#20393a] p-2"
                        multiline
                        placeholder="人物与大纲"
                        value={b().notes}
                        onChange={(e) =>
                          edit(() => {
                            b().notes = e.value;
                          })
                        }
                      />
                    </View>
                  ) : null}
                  {section() === "替换" ? (
                    <View class="gap-2">
                      <Input
                        class="dark:text-[#faf7ef] h-9 border-b border-[#aaa397]"
                        testID="find"
                        placeholder="查找正文"
                        value={query()}
                        onChange={(e) => query.set(e.value)}
                      />
                      <View class="flex-row gap-2 items-center flex-wrap">
                        <Input
                          class="dark:text-[#faf7ef] flex-1 h-9 border-b border-[#aaa397]"
                          testID="replacement"
                          placeholder="替换为"
                          value={replacement()}
                          onChange={(e) => replacement.set(e.value)}
                        />
                        <Action
                          label="本章替换"
                          run={() =>
                            edit(() => replace(c(), query(), replacement()))
                          }
                        />
                        {query() ? (
                          <Action
                            label={
                              replaceRequest() === replacementToken()
                                ? "确认替换 " +
                                  b().chapters.filter((x) =>
                                    x.body.includes(query()),
                                  ).length +
                                  " 章"
                                : "全书替换"
                            }
                            run={replaceBook}
                          />
                        ) : null}
                      </View>
                    </View>
                  ) : null}
                  {section() === "历史" ? (
                    <View>
                      <View class="flex-row gap-4 items-center">
                        <Text class="dark:text-[#faf7ef]">
                          已留存 {c().history.length} 版
                        </Text>
                        <Action
                          label="留存版本"
                          run={() => edit(() => snapshot(c()))}
                        />
                        <Action
                          label="恢复上版"
                          run={() => edit(() => restore(c(), 0))}
                        />
                      </View>
                      <View class="flex-row items-center gap-2">
                        <Input
                          testID="versionIndex"
                          class="flex-1 h-9 dark:text-[#faf7ef]"
                          placeholder="版本序号，1 为最新"
                          value={version()}
                          onChange={(e) => version.set(e.value)}
                        />
                        <Action
                          label="恢复所选版本"
                          run={() =>
                            edit(() => restore(c(), Number(version()) - 1))
                          }
                        />
                      </View>
                      <Text class="dark:text-[#faf7ef]">
                        {c().history[Number(version()) - 1]?.slice(0, 60) ?? ""}
                      </Text>
                    </View>
                  ) : null}
                  <Text class="text-xs text-[#81796d] dark:text-[#d8d6ca] mt-3 mb-3">
                    {b().name}　 /　 {c().volume}
                  </Text>
                  <View class="flex-row gap-4">
                    {splitTitle(c().title).number ? (
                      <Text
                        style={{
                          fontFamily: "Songti SC",
                          fontSize: wide() ? 26 : 21,
                          lineHeight: 33,
                          color: dark() ? "#faf7ef" : "#211e19",
                        }}
                      >
                        {splitTitle(c().title).number}
                      </Text>
                    ) : null}
                    <Input
                      style={{
                        flex: 1,
                        fontFamily: "Songti SC",
                        fontSize: wide() ? 26 : 21,
                        color: dark() ? "#faf7ef" : "#211e19",
                        height: 68,
                        lineHeight: 33,
                      }}
                      multiline
                      testID="chapterTitle"
                      placeholder="章节名"
                      value={splitTitle(c().title).name}
                      onChange={(e) =>
                        edit(() => {
                          const prefix = splitTitle(c().title).number;
                          c().title = prefix
                            ? prefix + "　" + e.value
                            : e.value;
                        })
                      }
                    />
                  </View>
                  <Input
                    class="flex-1"
                    style={{
                      fontSize: 19,
                      lineHeight: 34,
                      color: dark() ? "#faf7ef" : "#282621",
                    }}
                    multiline
                    testID="draft"
                    placeholder="开始写作"
                    value={c().body}
                    onChange={(e) =>
                      edit(() => {
                        write(c(), e.value);
                        sound?.play();
                      })
                    }
                  />
                </View>
              )}
              <View class="flex-row items-center">
                <Text class="text-xs text-[#827c70] dark:text-[#d8d6ca]">
                  本章 {count(c().body)} 字 · 全书{" "}
                  {b().chapters.reduce((n, x) => n + count(x.body), 0)} 字
                </Text>
                <View class="flex-1" />
              </View>
            </View>
          </View>
        </View>
      )}
      {!failed() ? (
        <Text class="absolute bottom-5 right-4 text-xs text-[#777166] dark:text-[#d8d6ca]">
          {status()}
        </Text>
      ) : null}
    </View>
  );
}
mount(() => <Window id="main">{App}</Window>);
