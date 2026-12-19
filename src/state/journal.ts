import { signal } from "nsh";
import {
  journalMarkdown,
  bookFields,
  chapterFields,
  type Notes,
} from "../core/journal";
import type { Session } from "./session";
import type { Desktop } from "../persistence/ports";
import { createReport } from "./report";
export function createJournal({ b, edit, ready }: Session, disk: Desktop) {
  const open = signal(false),
    whole = signal(false),
    index = signal(0);
  const report = createReport(
    disk,
    () => journalMarkdown(b()),
    "暂无笔记，请先填写",
    "拆书笔记",
  );
  const row = () => b().chapters[index()];
  const owner = () => (whole() ? b() : row());
  function update(key: keyof Notes, text: string) {
    const current = owner();
    if (!ready() || !current) return;
    report.close();
    edit(() => {
      (current.studyNotes ??= {})[key] = text;
    });
  }
  function rate(score?: number) {
    const current = row();
    if (!ready() || !current || whole()) return;
    report.close();
    edit(() => {
      if (score) current.pace = score;
      else delete current.pace;
    });
  }
  function reset() {
    open.set(false);
    whole.set(false);
    index.set(0);
    report.close();
  }
  return {
    open,
    whole,
    index,
    owner,
    row,
    update,
    rate,
    reset,
    report,
    fields: () => (whole() ? bookFields : chapterFields),
  };
}
