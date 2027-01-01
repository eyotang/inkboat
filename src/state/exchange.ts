import type {rankTransfer} from "./rankTransfer";
import type {createRecords} from "./records";
import type {modelSlots} from "./modelSlots";
import type {ModelBank} from "../core/modelBank";
import type {createReading} from "./reading";
import {importedVisits} from "../exchange/listeningArchive";
import type {createCustomSkin} from "./customSkin";
import type {createPromptFiles} from "./promptFiles";
import { publishSafety } from "../persistence/safetyZip";
import type {createFonts} from "./fonts";
import { createFolderRestore } from "./folderRestore";
import { applyInterfacePreferences } from "../exchange/interfacePreferences";
import {exportBookJson} from "../exchange/bookTransfer";
import { importedPositions } from "../exchange/archivePositions";
import type { createWritingPosition } from "./writingPosition";
import { applyEditorPreferences } from "../exchange/editorPreferences";
import { needsRoleNotice } from "../core/relations";
import { pickDatabase, saveDatabase } from "./database";
import { readDatabase } from "../exchange/database";
import { appendLibrary } from "../core/identity";
import { combineArchives } from "../exchange/combine";
import { UnsavedRevision } from "../persistence/repository";
import { textLibrary } from "../core/desk";
import { colorScheme, signal } from "nsh";
import { decode } from "../core/library";
import {
  importArchive,
  exportArchive,
  archiveScope,
  digest,
} from "../exchange/archive";
import { readTransfer, singleBook, legacy } from "../exchange/legacy";
import type { Desktop } from "../persistence/ports";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
export type RestoreReport = ReturnType<typeof importArchive>["items"] & {
  replace: boolean;
  fonts: number;
  listening: number;
  modelCount?: number;
  callCount?: number;
  studyCount?:number;
  rankCount?:number;
  safetyPath: string;
  warnings: string[];
};

export function createExchange(
  { data, b, ready, edit, repo, previousPath, provenance, untouched, canChangeBook }: Session,
  { message, buffer }: Navigation,
  disk: Desktop,
  positions: ReturnType<typeof createWritingPosition>,
  fonts: ReturnType<typeof createFonts>,
  promptFiles: ReturnType<typeof createPromptFiles>,
  skin: ReturnType<typeof createCustomSkin>,
  reading: ReturnType<typeof createReading>,
  slots:ReturnType<typeof modelSlots>,
  clearKeys:()=>void,
  records:ReturnType<typeof createRecords>,
  rankings:ReturnType<typeof rankTransfer>,
) {
  const { dataDir, atomic } = disk;
  async function append() {
    if (!ready()) return;
    try {
      if (!canChangeBook()) return;
      const imported = readTransfer(buffer());
      edit(() => {
        appendLibrary(data(), imported);
      });
      await provenance.audit(data());
      message.set("已追加作品，未覆盖原稿");
    } catch {
      message.set("格式错误，未导入");
    }
  }
  async function exportBook(txt: boolean) {
    if (!ready() || untouched()) return;
    try {
      if (!txt && provenance.pending(b()).length) {
        message.set("导出已阻止 · 请先核对旧卡来源");
        return;
      }
      let raw: string;
      if (txt) {
        const payload = singleBook(b());
        raw = [
          payload.book.title,
          ...payload.volumes.flatMap((v) => [
            v.title,
            ...payload.chapters
              .filter((ch) => ch.volumeId === String(v.id))
              .flatMap((ch) => [ch.title, ch.textContent]),
          ]),
        ].join("\n\n");
      } else raw = exportBookJson(b());
      if (!dataDir) {
        buffer.set(raw);
        message.set("请复制下方内容保存");
        return;
      }
      const path = dataDir + "/book-" + Date.now() + (txt ? ".txt" : ".json");
      await atomic(path, raw);
      message.set("已导出 " + path);
      try {
        await disk.reveal(path);
      } catch {}
    } catch {
      message.set("导出失败");
    }
  }
  type Parsed = ReturnType<typeof importArchive>;
  type Selection = Pick<Parsed, "data" | "source" | "entries"> &
    Partial<Parsed> & { filename?: string; previousModels?:ModelBank; previousCalls?:Awaited<ReturnType<typeof records.previous>>; previousListening?: Awaited<ReturnType<typeof reading.previous>> };
  const staged = signal<Selection | null>(null);
  const confirmReplace = signal(false);
  const previewSummary = signal("");
  const zipMessage = signal("");
  const archivePath = (hash: string) => {
    if (!dataDir || !/^[0-9a-f]{64}$/.test(hash)) throw Error();
    return dataDir + "/source-" + hash + ".zip";
  };
  const restoringArchive = signal(false);
  let zipBusy = false;
  async function stageZip(
    kind: "zip" | "database" | "folder" = "zip",
    stored?: string,
  ) {
    if (!ready() || zipBusy) return;
    zipBusy = true;
    mergeRequest.set(-1);
    roleRequest.set("");
    databaseRequest.set("");
    const previous = staged(), previousMessage = zipMessage();
    staged.set(null);
    confirmReplace.set(false);
    zipMessage.set("");
    try {
      let bytes: Uint8Array, filename = "",
        notice = "";
      if (kind === "zip") {
        const picked = await disk.pick();
        if (!picked) {
          if (previous?.filename) {
            staged.set(previous);
            zipMessage.set(previousMessage);
          }
          return;
        }
        if (!picked.file || !dataDir) throw Error();
        filename = picked.name;
        bytes = new Uint8Array(await picked.file.arrayBuffer());
      } else {
        const db = stored
          ? await readDatabase((sql) => disk.query(stored, sql))
          : await pickDatabase(disk, kind === "folder");
        if (!db) return;
        bytes = db.bytes;
        notice =
          " · " +
          db.records +
          " 条资料和设置，另有 " +
          db.skipped +
          " 条备份范围外记录仅保留在原库副本" +
          (db.blank
            ? " · " + db.blank + " 章尚无稿件，按目录的零字章节载入"
            : "");
      }
      const parsed = importArchive(bytes, Date.now() + "-" + Math.random());
      const path = archivePath(parsed.source);
      await atomic(path, bytes);
      if (digest(await disk.readBytes(path)) !== parsed.source) throw Error();
      staged.set({...parsed,filename});
      zipMessage.set(
        "校验通过 · " +
          parsed.items.books +
          " 部作品 · " +
          parsed.entries +
          " 个文件" +
          (parsed.documents.managed ? " · 识别到 "+parsed.documents.managed+" 份场景提示词" : "")+
          (Object.keys(parsed.documents.docs).length ? " · 合并保留同名文件，覆盖将替换提示词并移出多余文档" : "")+
          (parsed.fontTransfer?.rows.length ? " · 将导入 "+parsed.fontTransfer.rows.length+" 款字体，合并时同一字体保留本机名称" : "")+
          (parsed.fontTransfer?.skipped ? " · "+parsed.fontTransfer.skipped+" 个旧格式字体仅保留在原包" : "")+
          (parsed.editor ? " · 合并或覆盖将应用备份中的写作偏好，保留本机备份目录" : "") +
          (parsed.ui?.font !== undefined ? " · 界面字号 " + parsed.ui.font + "px" : "") +
          (parsed.ui?.hidden ? (parsed.ui.hidden.length ? " · 侧栏将隐藏：" + parsed.ui.hidden.join("、") : " · 侧栏将显示全部砚舟入口") : "") +
          (parsed.ranks?" · 榜单历史 "+parsed.ranks.count+" 份，合并保留本机同日同榜记录"+(parsed.ranks.settings?.mode==="auto"?"，含自动抓取偏好":""):"")+
          (parsed.studyCount?" · 拆书项目 "+parsed.studyCount+" 个，合并保留本机同编号项目":"")+
          (parsed.studyWarnings.length?" · "+parsed.studyWarnings.join(" "):"")+
          (parsed.calls?.skipped ? " · "+parsed.calls.skipped+" 条无类型记录仅保留在来源包" : "")+
          (parsed.calls ? " · AI 调用记录 "+parsed.calls.rows.length+" 条"+(parsed.calls.rows.some(r=>r.ledger?.text)?"，含输入输出预览":"")+"，合并保留本机同编号记录" : "")+
          (parsed.models ? " · 文字模型 "+parsed.models.bank.text.length+" 个，图像模型 "+(parsed.models.bank.images.profiles.length-1+Number(!!parsed.models.bank.images.sdConfigured))+" 个，合并保留本机默认选择，密钥需重新填写" : "") +
          (parsed.models?.skipped ? " · "+parsed.models.skipped+" 个不支持或重复的模型仅保留在来源包" : "") +
          (parsed.listening.visits.length ? " · 听书记录 "+parsed.listening.visits.length+" 本" : "") +
          (parsed.listening.playback ? " · 将应用听书设置" : "") +
          (parsed.listening.speech ? " · 可导入 "+parsed.listening.speech.profiles.length+" 套语音配置，同编号合并保留本机值，密钥需重新填写" : "") +
          (parsed.archivePositions ? " · 将读取书中各章的编辑位置" : "") +
          (parsed.restoreWritingPosition !== undefined ? " · “回到上次编辑位置”将" + (parsed.restoreWritingPosition ? "开启" : "关闭") : "") +
          (parsed.editor?.autoBackup === false ? " · 自动备份将关闭" : "") +
          (parsed.targets
            ? " · 每日目标：古法 " + parsed.targets.otherDaily + " 字，AI " +
              parsed.targets.modelDaily + " 字（覆盖时恢复，合并时保留当前目标）"
            : "") +
          notice,
      );
      previewSummary.set(zipMessage());
    } catch (error) {
      if(error instanceof Error&&/^(拆书|拆解|AI 调用记录|模型配置|字体|提示词)/.test(error.message)){
        zipMessage.set("未恢复 · "+error.message+"，未更改书库");
        return;
      }
      if (kind !== "zip") {
        const reason =
          error instanceof Error && /^[\u4e00-\u9fff]/.test(error.message)
            ? error.message
            : "请确认版本、单个文件大小与文件夹内文件数";
        zipMessage.set("未恢复 · " + reason + "。原作品已保留。");
        return;
      }
      if (
        error instanceof Error &&
        error.message.startsWith("时间线关联章节")
      ) {
        zipMessage.set(
          "未恢复 · " +
            error.message +
            "。请在原批次核对时间线事件与章节归属，原库未改变。",
        );
        return;
      }
      if (error instanceof Error && error.message.startsWith("时间线连线")) {
        zipMessage.set("未恢复 · " + error.message + "。原库未改变。");
        return;
      }
      if (error instanceof Error && error.message.startsWith("设定关联章节")) {
        zipMessage.set(
          "未恢复 · " +
            error.message +
            "。请在原批次核对设定与章节归属，原库未改变。",
        );
        return;
      }
      zipMessage.set(
        "未恢复。请检查文件目录、包版本、校验清单、附件和正文冲突。",
      );
    } finally {
      zipBusy = false;
    }
  }
  async function stagePrevious() {
    if (!previousPath()) return;
    return stageLocal(() => repo.readSnapshot(previousPath()), true);
  }
  async function stageLocal(read: () => Promise<string | ReturnType<typeof decode>>, previous = false) {
    if (!ready() || zipBusy) return;
    zipBusy = true;
    mergeRequest.set(-1);
    roleRequest.set("");
    databaseRequest.set("");
    staged.set(null);
    confirmReplace.set(false);
    try {
      const record = await read();
      const copy = typeof record === "string" ? decode(record) : record;
      staged.set({ data: copy, source: "", entries: 0, ranks:previous?await rankings.previous(previousPath()):undefined,previousCalls:previous?await records.previous(previousPath()):undefined,previousModels:previous?await slots.previous(previousPath()):undefined, previousListening: previous ? await reading.previous(previousPath()) : undefined, fontTransfer: previous ? await fonts.previous(previousPath()) : undefined });
      zipMessage.set(
        (previous ? "已读取覆盖前快照 · " : "备份校验通过 · ") +
          copy.books.length +
          (previous ? " 部作品。选择覆盖恢复或追加。" : " 部作品，可追加恢复。"),
      );
    } catch {
      zipMessage.set(previous ? "原库快照不可读，未更改作品" : "备份编号无效、文件不存在或已损坏，未导入");
    } finally {
      zipBusy = false;
    }
  }
  async function restoreZip(replaceAll: boolean, portable = false): Promise<RestoreReport | undefined> {
    const pick = staged();
    if (!pick || !ready() || zipBusy || skin.busy() || !dataDir) return;
    if (replaceAll && !confirmReplace()) {
      confirmReplace.set(true);
      return;
    }
    if (!canChangeBook()) return;
    zipBusy = true;
    let safety = "", savedPath = "";
    let finishFonts: Awaited<ReturnType<typeof fonts.prepare>> | undefined;
    zipMessage.set("正在校验并准备恢复，请勿退出");
    try {
      const before = JSON.stringify(data()),
        id = repo.current();
      if (pick.source) {
        const archive = await disk.readBytes(archivePath(pick.source));
        if (digest(archive) !== pick.source) throw Error();
      }

      if (replaceAll && portable && pick.source && !untouched()) {
        zipMessage.set("恢复前先做一次安全备份…");
        try {
          const copy = decode(before);
          if (data().books.some(book => provenance.issue(book))) throw Error();
          const {bytes,faces} = await encodeZip(copy,batches(copy).length > 1,true);
          if (faces?.skipped || importArchive(bytes,"verify").data.books.length !== copy.books.length) throw Error();
          savedPath = await publishSafety(disk, copy.preferences.archiveDir, bytes);
        } catch (e) {
          confirmReplace.set(false);
          zipMessage.set("安全备份失败，未覆盖书库。请检查备份目录、磁盘空间、背景图片、字体与来源包。" + (e instanceof Error && /^(本地设置|设置结构|偏好|写作设置|界面|编辑器|字体|提示词|服务记录|跨批|含未支持)/.test(e.message) ? " " + e.message : ""));
          return;
        }
      }
      if (replaceAll) {
        const previous = decode(before);
        const p = previous.preferences;
        if (p.skin === "自定义背景" && !p.skinFile) {
          const source = await skin.snapshot(p);
          if (source) p.skinFile = await skin.stage(source);
        }
        safety = await repo.snapshot(previous);
        await reading.remember(safety);
        await slots.remember(safety);
        await records.remember(safety);
        await rankings.remember(safety);
      }
      if (id !== repo.current()) throw Error();
      const next =
        replaceAll && !pick.source
          ? decode(JSON.stringify(pick.data))
          : decode(before);
      const incoming = decode(JSON.stringify(pick.data));
      let keptStudies=0;
      if(!replaceAll&&pick.studyCount){
        const known=new Set([...next.books,...next.trash.map(t=>t.book)].map(b=>b.studyProject?.id).filter(Boolean));
        incoming.books=incoming.books.filter(b=>{
          if(!b.studyProject||!known.has(b.studyProject.id))return true;
          keptStudies++;
          return false;
        });
        incoming.index=0;
      }
      if (!replaceAll) appendLibrary(next, incoming);
      else if (pick.source) {
        next.books = [];
        appendLibrary(next, incoming);
        next.index = incoming.index;
        if (pick.targets) Object.assign(next.preferences, pick.targets);
      }
      if (pick.source && pick.appearance) {
        const { patch, image } = pick.appearance;
        Object.assign(next.preferences, patch);
        if (patch.skin) delete next.preferences.skinFile;
        if (image && next.preferences.skin === "自定义背景")
          next.preferences.skinFile = await skin.stage(image);
      }
      if (pick.source) applyInterfacePreferences(next.preferences, pick.ui);
      if (pick.source && pick.editor) applyEditorPreferences(next.preferences, pick.editor);
      if (pick.source && pick.wordCountMode) {
        next.preferences.wordCountMode = pick.wordCountMode;
        next.preferences.spaces = false;
      }
      if (pick.listening?.playback) Object.assign(next.preferences,pick.listening.playback.preferences);
      const visits = pick.listening ? importedVisits(pick.listening,incoming.books,disk.fingerprint) : replaceAll ? pick.previousListening?.rows : undefined;
      const coordinates = pick.archivePositions
        ? importedPositions(pick.archivePositions, incoming.books, disk.fingerprint)
        : {};
      await provenance.audit(next);
      if (id !== repo.current()) throw Error();
      const finishPrompts = pick.source && pick.documents && Object.keys(pick.documents.docs).length
        ? await promptFiles.plan(pick.documents.docs,replaceAll,next.promptEdits)
        : !pick.source && replaceAll
          ? await promptFiles.plan({},true,next.promptEdits,data().promptEdits)
          : undefined;
      if (id !== repo.current()) throw Error();
      if (!canChangeBook()) return;
      const raw = repo.serialize(next);
      restoringArchive.set(true);
      ready.set(false);

      let addedFonts = 0;
      if(pick.fontTransfer && (pick.source || replaceAll)){
        await fonts.ready;
        const existing = new Set(fonts.imported().map(row => row.id));
        addedFonts = pick.fontTransfer.rows.filter(row => replaceAll || !existing.has(row.id)).length;
        zipMessage.set("正在校验与恢复字体，请勿退出");
        finishFonts=await fonts.prepare(pick.fontTransfer,replaceAll,raw,safety);
      }
      zipMessage.set("正在提交恢复，请勿退出");
      const committed = await repo.commit(repo.serialize(decode(before)), raw, safety, () => {
        skin.reset();
        data.set(next);
        if (safety) previousPath.set(safety);
        mergeRequest.set(-1);
        roleRequest.set("");
        databaseRequest.set("");
        staged.set(null);
        confirmReplace.set(false);
      }, next.preferences);
      const rankResult=pick.ranks?await rankings.restore(pick.ranks,replaceAll&&!pick.ranks.skipped).catch(()=>null):undefined;
      const calls=pick.calls?.skipped&&!pick.calls.rows.length?undefined:pick.calls?.rows??(replaceAll?pick.previousCalls:undefined);
      const ledger=calls?await records.restore(calls,replaceAll).catch(()=>null):undefined;
      const bank=pick.models?.bank??(replaceAll?pick.previousModels:undefined);
      const count=bank?bank.text.length+bank.images.profiles.length-1+Number(!!bank.images.sdConfigured):0;
      const skipBank=!!pick.models?.skipped&&!count;
      const kept=bank&&!skipBank?await slots.restore(bank,replaceAll).catch(()=>-1):0;
      if(bank&&!skipBank&&kept>=0)await clearKeys();
      const heard = !visits || await reading.restore(visits,replaceAll,pick.listening?.playback??pick.previousListening,pick.listening?.speech??pick.previousListening?.speech).then(()=>true,()=>false);
      const savedFonts = !finishFonts || await finishFonts(true);
      finishFonts=undefined;
      const prompts = await finishPrompts?.().catch(()=>({written:0,kept:0,failed:1,moved:0}));
      const saved = await positions.merge(coordinates, pick.restoreWritingPosition).catch(() => false);
      zipMessage.set(
        "作品已恢复" + (savedPath ? "，恢复前的安全备份：" + savedPath : safety ? "，原库快照 " + safety : "，原有作品已保留") +
          (rankResult===null?"，榜单未完整恢复，请核对本机历史":"")+
          (ledger===null?"，AI 调用记录未恢复":"")+
          (kept<0?"，模型设置未恢复，请检查模型管理":"") +
          (heard ? "" : "，听书记录未完整保存") +
          (prompts?.failed ? "，部分提示词文件未同步" : "") +
          (savedFonts ? "" : "，字体设置未能完整保存") +
          (saved ? "" : "，但本机编辑位置或开关未保存"),
      );
      if (pick.items) {
        const warnings: string[] = [...(pick.studyWarnings??[])];
        if(rankResult===null)warnings.push("榜单未完整恢复，请核对本机历史。");
        if(rankResult?.kept)warnings.push("保留本机同日同榜记录 "+rankResult.kept+" 份。");
        if(pick.ranks?.skipped)warnings.push(pick.ranks.skipped+" 条无法识别的榜单记录仅保留在来源包，榜单按合并方式恢复。");
        if(keptStudies)warnings.push("保留本机同编号拆书项目 "+keptStudies+" 个。");
        if(pick.calls?.skipped)warnings.push(pick.calls.skipped+" 条无类型记录仅保留在来源包。");
        if(ledger===null)warnings.push("AI 调用记录未恢复，请核对原记录。");
        if(ledger?.kept)warnings.push("保留本机同编号 AI 调用记录 "+ledger.kept+" 条。");
        if(pick.calls?.trimmed||ledger?.trimmed)warnings.push("AI 调用记录仅保留最近 1,000 条。");
        if(kept<0)warnings.push("模型设置未恢复，请在模型管理中核对原有选择。");
        else if(bank){
          if(kept)warnings.push("保留本机同编号或同接口的模型 "+kept+" 个。");
          if(count)warnings.push("模型配置不导入密钥，使用前请重新填写。");
          if(pick.models?.skipped)warnings.push(pick.models.skipped+" 个不支持或重复的模型仅保留在来源包。");
          if(pick.models?.unbound)warnings.push(pick.models.unbound+" 项默认选择指向停用或无效的模型，未应用。");
        }
        if (!heard) warnings.push("听书记录未完整保存。");
        const speech=pick.listening?.speech;
        if(speech?.skipped)warnings.push(speech.skipped+" 套停用、重复或不支持的语音配置仅保留在来源包中。");
        if(speech?.profiles.length)warnings.push("云端语音配置不导入密钥，使用前请重新填写。");
        if(speech?.requested&&!speech.enabled)warnings.push("原语音服务不可用，已切换到系统朗读。");
        if (pick.appearance?.missing) warnings.push("自定义背景缺失或格式不支持，已改用水墨云烟。");
        if (committed.copy === "failed") warnings.push("主文件已写入，副本写入失败。重启前将重试写入副本。");
        if (!savedFonts) warnings.push("字体设置未能完整保存，请重启后检查正文选择。");
        if (!saved) warnings.push("本机编辑位置或开关未保存。");
        if (pick.fontTransfer?.skipped) warnings.push(pick.fontTransfer.skipped + " 个旧格式字体仅保留在原包。");
        if (prompts?.failed) warnings.push(prompts.failed+" 个工作文件未同步，请核对提示词目录。");
        if (prompts?.moved) warnings.push(prompts.moved+" 个原有文档已移至提示词目录下的隐藏文件夹 .before-restore-*。");
        if (prompts?.kept) warnings.push("已保留本机同名提示词与技能文件 "+prompts.kept+" 个。");
        if (pick.documents?.skipped) warnings.push(pick.documents.skipped+" 个不支持的文件仅保留在原包。");
        return {...pick.items, rankCount:rankResult?.accepted, studyCount:(pick.studyCount??0)-keptStudies,callCount:ledger?.accepted, modelCount:kept>=0?count-kept:0, listening:heard ? visits?.length??0 : 0, prompts:prompts?.written??0, replace:replaceAll, fonts:addedFonts, safetyPath:savedPath, warnings};
      }
    } catch (error) {
      if(finishFonts)await finishFonts(false);
      confirmReplace.set(false);
      zipMessage.set(
        error instanceof Error && /^(字体|提示词)/.test(error.message) ? error.message+"，书库未更改" :
        error instanceof UnsavedRevision
          ? "恢复未提交，恢复前写入失败。请确认保存成功后重新恢复。"
          : "恢复未提交，原作品仍保留。请检查空间后重试。",
      );
    } finally {
      ready.set(true);
      restoringArchive.set(false);
      zipBusy = false;
    }
  }
  const mergeRequest = signal(-1),
    roleRequest = signal(""),
    databaseRequest = signal("");
  const roleKey = () =>
    [data().books[data().index].localBookId, repo.current()].join("/");
  const confirmRoles = () => roleRequest() === roleKey();
  const confirmDatabase = () => databaseRequest() === roleKey();
  function batches(library = data()) {
    const ids = new Map<string, number>();
    library.books.forEach((book, i) => {
      const key = book.archive
        ? JSON.stringify([book.archive.source, book.archive.batch])
        : "local";
      if (!ids.has(key)) ids.set(key, i);
    });
    return [...ids.values()];
  }
  const confirmMerge = () => {
    data();
    return mergeRequest() === repo.current();
  };
  async function encodeZip(copy: ReturnType<typeof decode>, all: boolean, completeSettings: boolean, includePrompts=completeSettings) {
      await positions.drain();
      const snapshot = positions.snapshot();
      if (completeSettings && copy.preferences.theme === "system")
        copy.preferences.theme = colorScheme() === "dark" ? "dark" : "light";
      const ranks=completeSettings?await rankings.snapshot():undefined;
      const calls=completeSettings?await records.snapshot():undefined;
      const models=completeSettings?await slots.snapshot():undefined;
      const listening = completeSettings ? await reading.snapshot() : undefined;
      const wallpaper = completeSettings ? await skin.snapshot(copy.preferences) : undefined;
      const faces = completeSettings ? await fonts.snapshot() : undefined;
      const documents = includePrompts ? await promptFiles.archive(copy.promptEdits) : undefined;
      const indices = all ? batches(copy) : [copy.index];
      const outputs: Uint8Array[] = [];
      const localNotes=indices.find(i=>!copy.books[i].archive)??(all || (completeSettings && copy.books.length === archiveScope(copy).length) ?indices[0]:-1);
      let size = 0;
      for (const index of indices) {
        const source = copy.books[index].archive?.source;
        const bytes = exportArchive(
          { ...copy, index },
          source ? await disk.readBytes(archivePath(source)) : undefined,
          index===localNotes,
          completeSettings,
          snapshot,
          faces,
          index === indices[0],
          documents,
          wallpaper,
          listening,
          models,
          calls,
          ranks,
        );
        size += bytes.length;
        if (size > 128 * 1024 * 1024) throw Error();
        outputs.push(bytes);
      }
      const bytes = all ? combineArchives(outputs) : outputs[0];
      return {bytes,faces,documents};
  }
  async function saveZip(all = false, database = false, completeSettings = all || database) {
    if (!ready() || zipBusy || !dataDir || untouched()) return;
    const issues = (all ? data().books : archiveScope(data()))
      .map((book) => provenance.issue(book))
      .filter(Boolean);
    if (issues.length) {
      const mapping = issues.find((issue) =>
        /时间线连线目标映射不完整|时间线关联章节/.test(issue),
      );
      zipMessage.set(
        "导出已阻止 · 请先核对旧卡来源。原稿与原 ZIP 已保留。" +
          (mapping ?? ""),
      );
      return;
    }
    const warn = (all ? data().books : archiveScope(data())).some((book) =>
      needsRoleNotice(book.cards),
    );
    const notice = warn
      ? "包含角色废稿或双向关系。旧版客户端会将废稿显示为在用角色，每对角色只显示一条无向关系。原 ZIP 中的砚舟扩展保留废稿状态和反向文字，旧版客户端另存可能丢失扩展，删除角色会清除关联，重建关系会丢失反向文字，请保留此包。如需兼容旧版客户端，请先恢复废稿角色并整理为单条连线。"
      : "";
    if (database && !confirmDatabase()) {
      mergeRequest.set(-1);
      roleRequest.set("");
      databaseRequest.set(roleKey());
      zipMessage.set(
        notice +
          "将为当前批次新建砚舟 SQLite 副本，包含备份中的资料、设置与私密密钥。请保管整个文件夹。",
      );
      return;
    }
    databaseRequest.set("");
    if (!database && !all && warn && !confirmRoles()) {
      mergeRequest.set(-1);
      roleRequest.set(roleKey());
      zipMessage.set(notice);
      return;
    }
    if (all && !confirmMerge()) {
      roleRequest.set("");
      mergeRequest.set(repo.current());
      zipMessage.set(
        notice +
          "将合并所有在用作品和各来源资料，含私密设置。冲突时取消导出，请确认。",
      );
      return;
    }
    mergeRequest.set(-1);
    roleRequest.set("");
    zipBusy = true;
    try {
      const copy = decode(JSON.stringify(data()));
      const {bytes, faces, documents} = await encodeZip(copy, all, completeSettings,completeSettings&&!database);
      const path = database
        ? await saveDatabase(disk, bytes)
        : dataDir + "/砚舟-" + Date.now() + ".zip";
      if (!database) {
        await atomic(path, bytes);
        if (digest(await disk.readBytes(path)) !== digest(bytes)) throw Error();
      }
      zipMessage.set(
        (database ? "SQLite 已逐行回读校验 · 已导出 " : "已导出 ") +
          (all ? copy.books.length : archiveScope(copy).length) +
          " 部作品 · " +
          (documents ? Object.keys(documents).length+" 份提示词与技能文档 · " : "")+
          (faces?.rows.length ? faces.rows.length+" 款本机字体 · " : "")+
          (faces?.skipped ? faces.skipped+" 款本机字体缺失或损坏，已跳过 · " : "")+
          path,
      );
      try {
        await disk.reveal(path);
      } catch {}
    } catch (error) {
      if (database) {
        const reason =
          error instanceof Error && /^[\u4e00-\u9fff]/.test(error.message)
            ? error.message
            : "请检查空间、原包和附件";
        zipMessage.set("SQLite 导出失败 · " + reason + "。原稿和原包已保留。");
        return;
      }
      if (
        error instanceof Error &&
        /时间线|角色|参考资料|设定归属|设定关联章节|提示词/.test(error.message)
      ) {
        zipMessage.set(
          "导出已阻止 · " +
            error.message +
            "。请先保留原 ZIP 和砚舟全库 JSON，再核对编号、分组与连线。",
        );
        return;
      }
      zipMessage.set(
        all
          ? "跨批导出失败，请分别导出。检查服务记录、设置和附件冲突、同批回收站及总大小。"
          : "导出失败，请检查原包、可用空间、作品关联，或先恢复同批回收站作品",
      );
    } finally {
      zipBusy = false;
    }
  }
  let importing = false;
  async function pickLibrary() {
    if (!ready() || importing) return;
    importing = true;
    try {
      const picked = await disk.pick();
      if (!picked) return;
      buffer.set("");
      if (!picked.file) throw Error();
      if (/\.txt$/i.test(picked.name)) {
        buffer.set(
          JSON.stringify(textLibrary(picked.name, await picked.file.text())),
        );
      } else if (/\.json$/i.test(picked.name)) {
        const raw = await picked.file.text();
        readTransfer(raw);
        buffer.set(raw);
      } else {
        if (!dataDir) throw Error();
        const source =
          "legacy-" +
          Date.now() +
          "-" +
          Math.random().toString(36).slice(2) +
          ".sqlite";
        const path = dataDir + "/" + source;

        const bytes = new Uint8Array(await picked.file.arrayBuffer());
        await atomic(path, bytes);
        if (digest(await disk.readBytes(path)) !== digest(bytes)) throw Error();
        if (
          (
            await disk.query(
              path,
              "SELECT name FROM sqlite_schema WHERE name='desktop_records' AND type='table'",
            )
          ).length
        ) {
          await stageZip("database", path);
          message.set(
            staged()
              ? "新版书库已校验，请在上方选择追加或恢复。"
              : zipMessage(),
          );
          return;
        }
        const imported = await legacy((sql) => disk.query(path, sql), source);
        buffer.set(JSON.stringify(imported));
      }
      message.set("已解析，请点追加导入确认");
    } catch {
      message.set("读取失败，请检查库完整性、冲突、多版本或文件大小");
    } finally {
      importing = false;
    }
  }

  function cancelZip() {
    if (!zipBusy) {
      mergeRequest.set(-1);
      roleRequest.set("");
      databaseRequest.set("");
      staged.set(null);
      zipMessage.set("");
      confirmReplace.set(false);
    }
  }
  const rescueStatus = signal("");
  async function rescue() {
    if (!dataDir) return;
    const path = dataDir + "/unsaved-" + Date.now() + ".json";
    const raw = JSON.stringify(data());
    try {
      await disk.atomic(path, raw);
      if ((await disk.readText(path)) !== raw) throw Error();
      rescueStatus.set("已校验应急备份 " + path);
    } catch {
      rescueStatus.set("备份失败，请展开当前全库 JSON 并手动复制");
    }
  }
  return {
    folderRestore: createFolderRestore(disk.scanBackupFolder, async (raw) => {
      if (zipBusy || !ready() || !dataDir) throw Error("书库忙，请重试");
      try {
        await stageLocal(async () => raw);
        if (!staged()) throw Error(zipMessage());
        await restoreZip(false);
        if (staged()) throw Error(zipMessage());
      } finally {
        cancelZip();
      }
    }),
    rescue,
    rescueStatus,
    append,
    exportBook,
    staged,
    restoringArchive,
    confirmReplace,
    previewSummary,
    resetRestoreChoice() {
      confirmReplace.set(false);
      zipMessage.set(previewSummary());
    },
    zipMessage,
    stageZip,
    stageLocal,
    stagePrevious,
    restoreZip,
    batches,
    confirmMerge,
    confirmRoles,
    confirmDatabase,
    cancelMerge: () => {
      mergeRequest.set(-1);
      roleRequest.set("");
      databaseRequest.set("");
      zipMessage.set("");
    },
    saveZip,
    pickLibrary,
    cancelZip,
  };
}
