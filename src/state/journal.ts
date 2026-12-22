import { effect, signal } from "nsh";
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
    selected = signal<ReturnType<Session["c"]> | undefined>(undefined);
  const report = createReport(
    disk,
    () => journalMarkdown(b()),
    "暂无笔记，请先填写",
    "拆书笔记",
  );
  // Manual study must not allocate a studyId (it changes legacy report matching).
  const index = () => (selected() ? b().chapters.indexOf(selected()!) : 0);
  const row = () => b().chapters[index()];
  function show() {
    selected.set(b().chapters[0]);
    open.set(true);
  }
  function move(delta: number) {
    const next = b().chapters[index() + delta];
    if (next) selected.set(next);
  }
  effect(() => {
    if (!open()) return;
    if (index() < 0) reset();
  });
  const owner = () => (whole() ? b() : row());
  function update(key: keyof Notes, text: string) {
    const current = owner();
    if (!ready() || !current) return;
    report.close();
    edit(() => {
      (current.studyNotes ??= {})[key] = text;
      const project=b().studyProject;
      if(project)project.updated=new Date().toISOString();
    });
  }
  function rate(score?: number) {
    const current = row();
    if (!ready() || !current || whole()) return;
    report.close();
    edit(() => {
      const project=b().studyProject;
      if(project)project.updated=new Date().toISOString();
      if (score) current.pace = score;
      else delete current.pace;
    });
  }
  function reset() {
    open.set(false);
    whole.set(false);
    selected.set(undefined);
    report.close();
  }
  return {
    open,
    show,
    move,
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
