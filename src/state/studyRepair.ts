import { prepareRepair } from "../core/studyRepair";
import { studyHash } from "../exchange/breakdown";
import { createIndexStore } from "../persistence/indexQueue";
import type { Disk } from "../persistence/ports";
import type { Session } from "./session";
import type { createStudyTasks } from "./studyTasks";

export async function repairStudy(
  session: Session,
  disk: Disk,
  tasks: ReturnType<typeof createStudyTasks>,
  abort: AbortController,
  progress: (text: string, committing?: boolean) => void,
  refresh: () => void,
) {
  const { repo, b, data, ready, failed, access, edit } = session;
  const owner = b(),
    revision = repo.current();
  if (tasks.busy() || access.structureLocked(owner))
    throw Error("请先停止此书的拆解任务，再修复分章");
  const store = createIndexStore(disk.storage);
  const check = () => {
    if (abort.signal.aborted) throw Error("已取消，原目录未修改");
    if (
      owner !== b() ||
      revision !== repo.current() ||
      !ready() ||
      failed() ||
      access.structureLocked(owner) ||
      tasks.find(owner)
    )
      throw Error("参考书已改变，修复未写入");
  };
  const guard = async () => {
    await repo.checkStudy();
    if (await store.read(owner.localBookId))
      throw Error("请先取消此书的索引队列，再修复分章。已拆结果会保留。");
    check();
  };
  let release: (() => void) | undefined;
  tasks.busy.set(true);
  try {
    release = tasks.windows.acquire(owner, []);
    await guard();
    progress("核对旧书");
    await new Promise<void>((resolve) => setTimeout(resolve, 320));
    check();
    const reserved = new Set<number>();
    for (const book of data().books)
      for (const c of book.chapters)
        if (c.studyChapterId) reserved.add(c.studyChapterId);
    const work = prepareRepair(owner, studyHash, reserved);
    let next = work.next(),
      last = 0;
    while (!next.done) {
      if (Date.now() - last >= 16 || next.value === "识别章节") {
        progress(next.value);
        await new Promise<void>((resolve) => setTimeout(resolve, 16));
        check();
        last = Date.now();
      }
      next = work.next();
    }
    const { chapters, index, studyProject, reused } = next.value;
    await guard();
    check();
    progress("正在保存", true);
    edit(() => {
      Object.assign(owner, { chapters, index, studyProject });
    });
    refresh();
    const saved = await repo.drain();
    if (saved.primary === "failed")
      throw Error("修复未保存，请检查书库存档状态");
    return (
      "已复用 " +
      reused +
      " 章，新增或变化 " +
      (chapters.length - reused) +
      " 章。"
    );
  } finally {
    tasks.busy.set(false);
    release?.();
  }
}
