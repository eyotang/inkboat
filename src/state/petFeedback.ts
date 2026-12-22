import { cleanup, effect, signal } from "nsh";
import { feedback, idle, milestone, type PetNotice } from "../core/pets";
import { dayKey } from "../core/rankHistory";
import type { ApplicationState } from "./application";
import { launch } from "./commands";

export function activatePet(
  app: ApplicationState,
  target: PetNotice["target"],
) {
  const pet = app.panes.pet;
  pet.activateMain();
  if (app.remote.pending() || app.closing.composing() || app.closing.warning())
    return;
  if (target === "settings" || target === "records") {
    pet.settings.set(target === "settings" ? "桌宠" : "AI 调用记录");
    launch(app, "设置", app.navigation.shelf());
  }
  if (target === "stats") launch(app, "码字统计", app.navigation.shelf());
}

export function observePet(app: ApplicationState) {
  const pet = app.panes.pet;
  const typing = signal(false),
    flash = signal<PetNotice | null>(null),
    running = signal(false);
  let typingTimer: ReturnType<typeof setTimeout> | undefined;
  let flashTimer: ReturnType<typeof setTimeout> | undefined;
  function show(notice: PetNotice, duration: number) {
    clearTimeout(flashTimer);
    flash.set(notice);
    flashTimer = setTimeout(() => flash.set(null), duration);
  }
  cleanup(() => {
    clearTimeout(typingTimer);
    clearTimeout(flashTimer);
  });
  let goalKey = "",
    manualSeen = 0,
    aiSeen = 0;
  let previous:
    | {
        manual: number;
        ai: number;
        chapter: ReturnType<typeof app.session.c>;
        text: string;
      }
    | undefined;
  effect(() => {
    if (!pet.prefs().enabled) {
      previous = undefined;
      typing.set(false);
      flash.set(null);
      return;
    }
    const chapter = app.session.c(),
      text = chapter.body;
    const { preferences } = app.session.data();
    const day = dayKey(new Date());
    const key =
      [day, preferences.otherDaily, preferences.modelDaily].join("/") +
      (preferences.wordCountMode === "text" ? "/text" : "");
    const stats = app.backups.overview();
    const manual = stats.todayManual ?? 0,
      ai = stats.todayAI ?? 0;
    const before = previous;
    previous = { manual, ai, chapter, text };
    if (goalKey !== key) {
      const prior = pet.previousMilestones();
      manualSeen = prior?.dayAndGoals === key ? prior.manual : 0;
      aiSeen = prior?.dayAndGoals === key ? prior.ai : 0;
      goalKey = key;
      return;
    }
    if (!before) return;
    if (
      !app.navigation.shelf() &&
      !app.navigation.panel() &&
      before.chapter === chapter &&
      before.text !== text
    ) {
      clearTimeout(typingTimer);
      typing.set(true);
      typingTimer = setTimeout(() => typing.set(false), 2500);
    }
    const hand = milestone(
      before.manual,
      manual,
      preferences.otherDaily,
      manualSeen,
    );
    const generated = milestone(before.ai, ai, preferences.modelDaily, aiSeen);
    if (hand) manualSeen = hand;
    if (generated) aiSeen = generated;
    const hit = hand || generated;
    if (!hit) return;
    pet.recordMilestones({ dayAndGoals: key, manual: manualSeen, ai: aiSeen });
    const label = hand ? "手写" : "AI";
    show(
      {
        state: hit === 100 ? "celebrate" : "idle",
        message:
          hit === 100
            ? "今日" + label + "目标已完成，辛苦啦！"
            : "今日" + label + "目标已完成 " + hit + "%，继续慢慢写。",
        target: "stats",
      },
      3500,
    );
  });
  // A restored history row or a cancelled request is never a completion.
  let active = new Set<string>(),
    lastSuccess = -Infinity;
  effect(() => {
    if (!pet.prefs().enabled) {
      active.clear();
      running.set(false);
      return;
    }
    const next = new Set<string>();
    for (const row of app.records.rows()) {
      const id = JSON.stringify([row.start, row.bookId, row.task, row.model]);
      if (row.status === "生成中") next.add(id);
      else if (active.has(id)) {
        if (row.status === "失败")
          show(
            {
              state: "error",
              message: "写作任务未完成，点击查看原因。",
              target: "records",
            },
            8000,
          );
        if (row.status === "成功" && Date.now() - lastSuccess >= 30000) {
          lastSuccess = Date.now();
          show(
            {
              state: "celebrate",
              message: "写作任务已完成，去看看结果吧。",
              target: "records",
            },
            2800,
          );
        }
      }
    }
    active = next;
    running.set(!!active.size);
  });
  effect(() => {
    pet.notice.set(
      pet.prefs().enabled
        ? feedback({
            storageError: app.session.failed(),
            waiting: !!app.remote.pending(),
            typing: typing(),
            running: running(),
            flash: flash(),
          })
        : idle,
    );
  });
}
