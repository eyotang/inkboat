import { signal } from "nsh";
import { outputReviews, outputLocked } from "../core/sparkAudio";
import { snapshot } from "../core/library";
import type { Session } from "./session";
type ExitDraft = {
  label: string;
  contents?: string;
  current(): boolean;
  more: boolean;
  discard(): void;
};
export function createClosing(
  {
    c,
    access,
    ready,
    edit,
    repo,
    status,
    hasFiles,
    resolving,
    loading,
    conflict,
  }: Session,
  interrupt?: () => void,
  drainPosition?: () => Promise<void>,
  backupOnExit?: (updating?: boolean) => Promise<boolean>,
  restartApp?: () => void | Promise<void>,
  onCancel?: () => void,
  prepareRecordingExit?: () => Promise<string> | void,
  exitDraft?: () => ExitDraft,
) {
  const warning = signal(""),
    composing = signal(false);
  const busy = signal(false);
  let reviewed: { revision: number; draft?: ExitDraft; reason: string; used?: boolean } | undefined;
  const discardLabel = signal("");
  const draftWarning = signal("");
  const pending = new Set<() => boolean>();
  function beforeLeave(check: () => boolean) {
    pending.add(check);
    return () => {
      pending.delete(check);
    };
  }
  const flush = () =>
    !composing() && Array.from(pending).every((check) => check());
  let unwatch: (() => void) | undefined;
  function cancel() {
    unwatch?.();
    unwatch = undefined;
    reviewed = undefined;
    discardLabel.set("");
    draftWarning.set("");
    warning.set("");
  }
  // Evaluate after all in-flight writes. A newer draft does not increment
  // the library revision, so confirmation also needs its own validity check.
  function review(reason = "") {
    const draft = exitDraft?.();
    if (!reason && !draft?.label) return true;
    reviewed = { revision: repo.current(), draft, reason };
    discardLabel.set(draft?.more ? "仅放弃此草稿" : reason ? "确认仍要关闭" : "放弃草稿并关闭");
    const message = draft?.label
      ? "《" + draft.label + "》有未保存的灵感草稿" +
        (draft.contents ? "（" + draft.contents + "）" : "") +
        "。请继续编辑并保存，或放弃此稿。" +
        (draft.more ? "其他作品还有草稿。" : "")
      : "";
    draftWarning.set(reason ? message : "");
    warning.set(reason || message);
    return false;
  }
  async function check(
    afterRestore = false,
    beforeUpdate?: () => Promise<void>,
  ) {
    if (busy()) return false;
    cancel();
    let recordingIssue = "";
    const cleared = "语音输出已释放，请确认是否关闭";
    const output = outputReviews.get(repo);
    const release = prepareRecordingExit?.();
    if (release) {
      busy.set(true);
      try {
        recordingIssue = await release;
        if (output?.exitFromOutput && recordingIssue === outputLocked) {
          // Refresh only this review's output reason. Never close, re-run
          // exit actions or discard a draft on receipt of a late proof.
          const update = () => {
            recordingIssue = cleared;
            const text = warning();
            if (text !== outputLocked && !text.startsWith(outputLocked + "。")) return;
            const rest = text.slice(outputLocked.length + 1) || cleared;
            if (reviewed) reviewed.reason = rest;
            warning.set(rest);
          };
          if (output.recovered) update();
          else {
            output.update = update;
            unwatch = () => { if (output.update === update) output.update = undefined; };
          }
        }
      } catch {
        warning.set("无法确认麦克风释放，请返回检查录音");
        return false;
      } finally {
        busy.set(false);
      }
    }
    // A persistence warning must not replace an outstanding release warning.
    const withRelease = (message: string) =>
      recordingIssue && recordingIssue !== cleared ? recordingIssue + "。" + message : message;
    // Re-evaluate the current draft and all other guards after the final frame.
    if (recordingIssue && !ready()) {
      warning.set(recordingIssue);
      return false;
    }
    if (composing()) {
      warning.set(withRelease("请先完成或取消输入法组词，再关闭"));
      return false;
    }
    if (!flush()) {
      warning.set(withRelease("请先保存或取消当前编辑"));
      return false;
    }
    if (!ready()) {
      if (beforeUpdate) return false;
      if (
        loading() ||
        resolving() ||
        (!conflict() && !status().includes("读取失败"))
      ) {
        warning.set("正在读取或恢复，请稍后再关闭");
        return false;
      }
      return true;
    }
    busy.set(true);
    try {
      // Interrupting a workflow can remove its lock while the preview is still visible.
      if (afterRestore) await repo.retryRestoredCopy();
      const draft = c();
      const capture =
        !afterRestore &&
        hasFiles &&
        !draft.workflowIncomplete &&
        !access.contentLocked(draft);
      interrupt?.();
      await drainPosition?.();
      if (!repo.current() && !backupOnExit && !beforeUpdate) return review(recordingIssue);
      if (
        repo.current() &&
        capture &&
        c() === draft &&
        draft.body &&
        !draft.workflowIncomplete &&
        !access.contentLocked(draft) &&
        !status().includes("失败")
      ) {
        if (snapshot(draft)) edit(() => {});
      }
      const backup = backupOnExit?.(!!beforeUpdate);
      const revision = repo.current();
      const backedUp = await backup;
      if (backup && revision !== repo.current()) {
        warning.set(withRelease("内容已变化，请重新确认关闭"));
        return false;
      }
      const saved = await repo.drain();
      if (!ready() || composing() || saved.revision !== repo.current()) {
        warning.set(withRelease("内容已变化，请重新确认关闭"));
        return false;
      }
      if (saved.primary === "failed" || saved.copy === "failed") {
        const failure = saved.primary === "failed"
          ? "本次修改未保存，退出将丢失修改"
          : "主文件已写入，副本写入失败";
        return review(withRelease(failure));
      }
      if (backedUp === false) {
        return review(withRelease("书库已保存，部分砚舟备份写入失败。可重试或继续退出"));
      }
      if (recordingIssue) return review(recordingIssue);
      if (beforeUpdate) {
        if (!review()) return false;
        await beforeUpdate();
        if (!ready() || !flush() || revision !== repo.current()) {
          warning.set("内容已变化，请重新确认更新");
          return false;
        }
      }
      return review();
    } catch {
      warning.set(withRelease(
        beforeUpdate
          ? "备份或配置写入失败，已暂停更新"
          : "关窗检查失败，请先导出备份",
      ));
      return false;
    } finally {
      busy.set(false);
    }
  }
  const canLeave = () =>
    reviewed?.revision === repo.current() && ready() && !composing() && !busy() &&
    (!reviewed.draft || reviewed.draft.current());
  return {
    request: () => check(),
    prepareUpdate: (backup: () => Promise<void>) => check(false, backup),
    // NSH restarts directly without a quitRequest event.
    restart:
      restartApp &&
      (async () => {
        if (!(await check(true))) return false;
        await restartApp();
        return true;
      }),
    cancel() {
      cancel();
      onCancel?.();
    },
    canLeave,
    discardLabel,
    draftWarning,
    confirmLeave() {
      const choice = reviewed;
      if (!choice || choice.used || !canLeave()) return;
      choice.used = true;
      if (choice.draft?.more) {
        choice.draft.discard();
        cancel();
        review(choice.reason);
        return;
      }
      // Never use a later warning to authorize an earlier asynchronous exit.
      return () => reviewed === choice && canLeave();
    },
    // An external replacement also supersedes the snapshot subscription,
    // even if the replacement has exactly the same text.
    warning: Object.assign(() => warning(), {
      set(text: string) { unwatch?.(); warning.set(text); },
      update(change: (text: string) => string) { unwatch?.(); warning.update(change); },
    }),
    composing,
    beforeLeave,
    flush,
    busy,
  };
}
