import {nextStudyId} from "../core/studyCheckpoint";
import { signal, type Signal } from "nsh";
import { projectZip, readProjects } from "../exchange/breakdown";
import { digest } from "../exchange/archive";
import type { Session } from "./session";
import type { Desktop } from "../persistence/ports";

export function createProjects(
  { b, ready, failed, edit, data, canChangeBook }: Session,
  disk: Desktop,
  busy: Signal<boolean>,
) {
  const staged = signal<ReturnType<typeof readProjects>>([]);
  const status = signal(""),
    confirming = signal(false);
  let revision = 0;
  function reset() {
    revision++;
    staged.set([]);
    status.set("");
    confirming.set(false);
  }
  async function pick() {
    if (busy() || !ready() || failed()) return;
    reset();
    const ticket = revision,
      owner = b();
    busy.set(true);
    try {
      const choice = await disk.pick();
      if (!choice?.file || ticket !== revision || owner !== b()) return;
      const warnings: string[] = [];
      const rows = readProjects(
        new Uint8Array(await choice.file.arrayBuffer()),
        (warning) => warnings.push(warning),
      );
      if (ticket !== revision || owner !== b()) return;
      staged.set(rows);
      status.set(
        ["选择项目另建作品，原书和设置保持不变", ...warnings].join("\n"),
      );
    } catch (e) {
      if (ticket === revision)
        status.set(
          "未导入 · " + (e instanceof Error ? e.message : "无法读取拆书项目"),
        );
    } finally {
      busy.set(false);
    }
  }
  function add(project: ReturnType<Session["b"]>) {
    if (!staged().includes(project) || busy() || !ready() || failed() || !canChangeBook()) return;
    reset();
    edit(() => {
      project.studySource = true;
      const existing=[...data().books,...data().trash.map(t=>t.book)];
      if(project.studyProject&&existing.some(b=>b.studyProject?.id===project.studyProject?.id))
        project.studyProject.id=nextStudyId();
      const used=new Set(existing.flatMap(b=>b.chapters.map(c=>c.studyChapterId)));
      for(const c of project.chapters)if(used.has(c.studyChapterId))c.studyChapterId=nextStudyId();
      data().index = data().books.push(project) - 1;
    });
  }
  async function save() {
    if (busy() || !ready() || failed() || !confirming()) return;
    reset();
    const ticket = revision;
    if (!disk.dataDir) {
      status.set("宿主无文件目录，请用全库 JSON 保存");
      return;
    }
    busy.set(true);
    try {
      const path =
        disk.dataDir + "/breakdown-" + Date.now() + "-" + ticket + ".zip";
      const bytes = projectZip(b());
      await disk.atomic(path, bytes);
      const back = await disk.readBytes(path);
      if (digest(back) !== digest(bytes)) throw Error("文件回读不一致");
      if (ticket !== revision) return;
      status.set("已导出拆书项目 " + path);
      try {
        await disk.reveal(path);
      } catch {}
    } catch (e) {
      if (ticket === revision)
        status.set(
          "导出未确认 · " + (e instanceof Error ? e.message : "请检查存储空间"),
        );
    } finally {
      busy.set(false);
    }
  }
  return {
    pick,
    reset,
    staged,
    confirming,
    status,
    add,
    save,
    prepare: () => {
      if (!busy()) {
        reset();
        confirming.set(true);
      }
    },
  };
}
