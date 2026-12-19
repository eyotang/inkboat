import {needsRoleNotice} from "../core/relations";
import {appendLibrary} from "../core/identity";
import { combineArchives } from "../exchange/combine";
import { UnsavedRevision } from "../persistence/repository";
import { textLibrary } from "../core/desk";
import { signal } from "nsh";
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
export function createExchange(
  { data, b, ready, edit, repo, previousPath,provenance }: Session,
  { message, buffer }: Navigation,
  disk: Desktop,
) {
  const { dataDir, atomic } = disk;
  async function append() {
    if (!ready()) return;
    try {
      const imported = readTransfer(buffer());
      edit(() => {
        appendLibrary(data(),imported);
      });
      await provenance.audit(data());
      message.set("已追加作品，未覆盖原稿");
    } catch {
      message.set("格式错误，未导入");
    }
  }
  async function exportBook(txt: boolean) {
    try {
      if(!txt&&provenance.pending(b()).length){message.set("导出已阻止 · 请先核对旧卡来源");return}
      const payload = singleBook(b());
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
  const staged = signal<ReturnType<typeof importArchive> | null>(null);
  const confirmReplace = signal(false);
  const zipMessage = signal("");
  const archivePath = (hash: string) => {
    if (!dataDir || !/^[0-9a-f]{64}$/.test(hash)) throw Error();
    return dataDir + "/source-" + hash + ".zip";
  };
  let zipBusy = false;
  async function stageZip() {
    if (!ready() || zipBusy) return;
    zipBusy = true;
    mergeRequest.set(-1);roleRequest.set("");
    staged.set(null);
    confirmReplace.set(false);
    zipMessage.set("");
    try {
      const picked = await disk.pick();
      if (!picked) return;
      if (!picked.file || !dataDir) throw Error();
      const bytes = new Uint8Array(await picked.file.arrayBuffer());
      const parsed = importArchive(bytes, Date.now() + "-" + Math.random());
      const path = archivePath(parsed.source);
      await atomic(path, bytes);
      if (digest(await disk.readBytes(path)) !== parsed.source) throw Error();
      staged.set(parsed);
      zipMessage.set(
        "校验通过 · " +
          parsed.data.books.length +
          " 部作品 · " +
          parsed.entries +
          " 个文件",
      );
    } catch(error) {
      if(error instanceof Error&&error.message.startsWith("时间线关联章节")){
        zipMessage.set("未恢复 · "+error.message+"。请在原批次核对时间线事件与章节归属，原库未改变。");return;
      }
      if(error instanceof Error&&error.message.startsWith("时间线连线")){
        zipMessage.set("未恢复 · "+error.message+"。原库未改变。");return;
      }
      if(error instanceof Error&&error.message.startsWith("设定关联章节")){
        zipMessage.set("未恢复 · "+error.message+"。请在原批次核对设定与章节归属，原库未改变。");return;
      }
      zipMessage.set(
        "未恢复。请检查文件目录、包版本、校验清单、附件和正文冲突。",
      );
    } finally {
      zipBusy = false;
    }
  }
  async function stagePrevious() {
    if (!ready() || zipBusy || !previousPath()) return;
    zipBusy = true;
    mergeRequest.set(-1);roleRequest.set("");
    staged.set(null);
    confirmReplace.set(false);
    try {
      const previous = decode(await disk.readText(previousPath()));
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
    if (!pick || !ready() || zipBusy || !dataDir) return;
    if (replaceAll && !confirmReplace()) {
      confirmReplace.set(true);
      return;
    }
    zipBusy = true;
    let safety = "";
    zipMessage.set("正在校验并准备恢复，请勿退出");
    try {
      const before = JSON.stringify(data()),
        id = repo.current();
      if (pick.source) {
        const archive = await disk.readBytes(archivePath(pick.source));
        if (digest(archive) !== pick.source) throw Error();
      }

      if (replaceAll) safety = await repo.snapshot(before);
      if (id !== repo.current()) throw Error();
      const next =
        replaceAll && !pick.source
          ? decode(JSON.stringify(pick.data))
          : decode(before);
      const incoming=decode(JSON.stringify(pick.data));
      if (!replaceAll) appendLibrary(next,incoming);
      else if(pick.source){
        next.books=[];
        appendLibrary(next,incoming);
        next.index=incoming.index;
      }
      await provenance.audit(next);
      if(id!==repo.current())throw Error();
      const raw = JSON.stringify(next);
      ready.set(false);

      zipMessage.set("正在提交恢复，请勿退出");
      await repo.commit(before, raw, safety, () => {
        data.set(next);
        if (safety) previousPath.set(safety);
        mergeRequest.set(-1);roleRequest.set("");
        staged.set(null);
        confirmReplace.set(false);
      });
      zipMessage.set(
        "作品已恢复" + (safety ? "，原库快照 " + safety : "，原有作品已保留"),
      );
    } catch (error) {
      confirmReplace.set(false);
      zipMessage.set(
        error instanceof UnsavedRevision
          ? "恢复未提交，恢复前写入失败。请确认保存成功后重新恢复。"
          : "恢复未提交，原作品仍保留。请检查空间后重试。",
      );
    } finally {
      ready.set(true);
      zipBusy = false;
    }
  }
  const mergeRequest = signal(-1),roleRequest=signal("");
  const roleKey=()=>[data().books[data().index].localBookId,repo.current()].join("/");
  const confirmRoles=()=>roleRequest()===roleKey();
  function batches() {
    const ids = new Map<string, number>();
    data().books.forEach((book, i) => {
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
  async function saveZip(all = false) {
    if (!ready() || zipBusy || !dataDir) return;
    const issues=(all?data().books:archiveScope(data())).map(book=>provenance.issue(book)).filter(Boolean);
    if(issues.length){
      const mapping=issues.find(issue=>/时间线连线目标映射不完整|时间线关联章节/.test(issue));
      zipMessage.set("导出已阻止 · 请先核对旧卡来源。原稿与原 ZIP 已保留。"+(mapping??""));return;
    }
    const warn=(all?data().books:archiveScope(data())).some(book=>needsRoleNotice(book.cards));
    const notice=warn?"包含角色废稿或双向关系。砚舟会将废稿显示为在用角色，每对角色只显示一条无向关系。原 ZIP 中的砚舟扩展保留废稿状态和反向文字，砚舟另存可能丢失扩展，删除角色会清除关联，重建关系会丢失反向文字，请保留此包。如需兼容砚舟，请先恢复废稿角色并整理为单条连线。":"";
    if (!all && warn && !confirmRoles()){
      mergeRequest.set(-1);
      roleRequest.set(roleKey());
      zipMessage.set(notice);
      return;
    }
    if (all && !confirmMerge()) {
      roleRequest.set("");
      mergeRequest.set(repo.current());
      zipMessage.set(
        notice+"将合并所有在用作品和各来源资料，含私密设置。冲突时取消导出，请确认。",
      );
      return;
    }
    mergeRequest.set(-1);roleRequest.set("");
    zipBusy = true;
    try {
      const copy = decode(JSON.stringify(data()));
      const indices = all ? batches() : [copy.index];
      const outputs: Uint8Array[] = [];
      let size = 0;
      for (const index of indices) {
        const source = copy.books[index].archive?.source;
        const bytes = exportArchive(
          { ...copy, index },
          source ? await disk.readBytes(archivePath(source)) : undefined,
        );
        size += bytes.length;
        if (size > 128 * 1024 * 1024) throw Error();
        outputs.push(bytes);
      }
      const bytes = all ? combineArchives(outputs) : outputs[0];
      const path = dataDir + "/inkboat-" + Date.now() + ".zip";
      await atomic(path, bytes);
      if (digest(await disk.readBytes(path)) !== digest(bytes)) throw Error();
      zipMessage.set(
        "已导出 " +
          (all ? copy.books.length : archiveScope(copy).length) +
          " 部作品 · " +
          path,
      );
      try {
        await disk.reveal(path);
      } catch {}
    } catch(error) {
      if(error instanceof Error&&/时间线|角色|参考资料|设定归属|设定关联章节/.test(error.message)){
        zipMessage.set("导出已阻止 · "+error.message+"。请先保留原 ZIP 和砚舟全库 JSON，再核对编号、分组与连线。");return;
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

        await atomic(path, new Uint8Array(await picked.file.arrayBuffer()));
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
      mergeRequest.set(-1);roleRequest.set("");
      staged.set(null);
      zipMessage.set("");
      confirmReplace.set(false);
    }
  }
  const rescueStatus=signal("");
  async function rescue(){
    if(!dataDir)return;
    const path=dataDir+"/unsaved-"+Date.now()+".json";
    const raw=JSON.stringify(data());
    try{
      await disk.atomic(path,raw);
      if(await disk.readText(path)!==raw)throw Error();
      rescueStatus.set("已校验应急备份 "+path);
    }catch{rescueStatus.set("备份失败，请展开当前全库 JSON 并手动复制")}
  }
  return {rescue,rescueStatus,
    append,
    exportBook,
    staged,
    confirmReplace,
    zipMessage,
    stageZip,
    stagePrevious,
    restoreZip,
    batches,
    confirmMerge,confirmRoles,
    cancelMerge: () => {
      mergeRequest.set(-1);roleRequest.set("");
      zipMessage.set("");
    },
    saveZip,
    pickLibrary,
    cancelZip,
  };
}
