import { signal } from "nsh";
import { identify } from "../core/identity";
import { book, chapter } from "../core/library";
import { enqueue } from "../core/queue";
import { workflowProsePlan } from "../core/workflowPlanning";
import { applyWorkflowSettings } from "../core/workflowSettings";
import {
  wizardRequest,
  wizardOutput,
  type WizardRequest,
} from "../core/workflowWizard";
import type { createWorkflow } from "./workflow";
import { parseOutline, type Run } from "../core/writing";
import { chapterDetails, type Outline } from "../core/planOutline";
import {
  checkStep,
  newPlan,
  missingDirection,
  fillSettings,
  planProfile,
  updateIdea,
  settingTabs,
  storySettings,
  type SettingField,
  type Plan,
  type IdeaAction,
} from "../core/plans";
import type { Services } from "./ports";
import type { Session } from "./session";
import type { Navigation } from "./navigation";

type Job = WizardRequest & {
  owner: ReturnType<Session["b"]>;
  row: Plan;
  version: string;
  field: "idea" | "outline" | SettingField | "details";
  adjusting?: boolean;
  wholeSettings?: boolean;
  task: Run["task"];
};

export function createPlans(
  { b, data, edit, ready, canChangeBook }: Session,
  nav: Navigation,
  run: Services["runLocal"],
  model: () => string,
  workflow: ReturnType<typeof createWorkflow>,
) {
  const open = signal(false),
    selected = signal<Plan | null>(null),
    message = signal(""),
    running = signal<Job | null>(null),
    request = signal<Job | null>(null),
    result = signal<{ job: Job; run: Run } | null>(null),
    pending = signal<Plan | null>(null);
  const busy = () => !!running();
  let controller: AbortController | undefined;
  let blankFor: ReturnType<Session["b"]> | undefined;
  const active = () => b().plans.find((x) => x === selected() && !x.created);
  const touch = (row: Plan) => {
    row.updatedAt = Date.now();
  };
  const deleting = () => b().plans.find((row) => row === pending());
  const draft = () => active() ?? newPlan(model());
  const current = (job: Job) =>
    ready() &&
    job.owner === b() &&
    job.row === active() &&
    job.version === JSON.stringify(job.row);
  function discard() {
    pending.set(null);
    request.set(null);
    result.set(null);
    message.set("");
  }
  function select(row: Plan | null) {
    discard();
    blankFor = undefined;
    selected.set(row);
  }
  function removeRecord(owner: ReturnType<Session["b"]>, row: Plan) {
    if (
      busy() ||
      !ready() ||
      !data().books.includes(owner) ||
      !owner.plans.includes(row)
    )
      return;
    if (row === active()) select(null);
    pending.set(null);
    edit(() => {
      const rows = owner.plans;
      const index = rows.indexOf(row);
      if (index >= 0) rows.splice(index, 1);
    });
  }
  function remove() {
    const row = deleting();
    if (row) removeRecord(b(), row);
  }
  function resume() {
    if (blankFor === b()) return;
    if (!active()) select(b().plans.findLast((row) => !row.created) ?? null);
  }
  function start() {
    if (!ready() || busy()) return;
    select(null);
    blankFor = b();
  }
  function save() {
    if (!ready()) return;
    const row = draft();
    edit(() => {
      if (!active()) {
        b().plans.push(row);
        touch(row);
      }
    });
    if (row !== active()) select(row);
  }
  function update(
    key: Exclude<
      keyof Plan,
      | "created"
      | "step"
      | "resultBookId"
      | "outlinePosition"
      | "updatedAt"
      | "issue"
      | "settingsStale"
    >,
    value: string,
  ) {
    if (!ready()) return;
    const row = draft();
    discard();
    edit(() => {
      if (!active()) b().plans.push(row);
      if (key === "idea") updateIdea(row, value);
      else row[key] = value;
      if (key === "outline") {
        delete row.outlinePosition;
        if (storySettings(row)) row.settingsStale = true;
      }
      touch(row);
    });
    blankFor = undefined;
    selected.set(row);
  }
  function editOutline(position?: Plan["outlinePosition"], outline?: Outline) {
    const row = active();
    if (!row || row.step !== 2 || !ready()) return;
    discard();
    edit(() => {
      if (position) row.outlinePosition = position;
      else delete row.outlinePosition;
      if (outline) {
        row.outline = JSON.stringify(outline);
        if (storySettings(row)) row.settingsStale = true;
      }
      touch(row);
    });
  }
  function advance(delta: number) {
    if (!ready() || busy()) return;
    const row = draft(),
      next = row.step + delta;
    if (next < 0 || next > 3 || !delta) return;
    for (let i = row.step; i < next; i++) {
      const error = checkStep({ ...row, step: i });
      if (error) {
        message.set(error);
        return;
      }
    }
    if (!active()) return;
    edit(() => {
      if (!row.step && next > 0 && !row.sellingPoint?.trim())
        row.sellingPoint = row.idea.trim();
      row.step = next;
      touch(row);
    });
    select(row);
  }
  function create(queue = false) {
    const row = active();
    if (!ready() || !row || row.step !== 3 || busy()) return;
    const error = checkStep(row);
    if (error) {
      message.set(error);
      return;
    }
    if (!canChangeBook()) return;
    const outline = parseOutline(row.outline);
    const details = chapterDetails(outline.titles, row.details);
    const prosePlan = workflowProsePlan(row);
    const { volumes } = prosePlan;
    let n = 0;
    const owner = {
      ...book(1),
      name: outline.name,
      profile: planProfile(
        { ...row, intro: row.intro ?? outline.intro },
        Date.now(),
      ),
      notes: storySettings(row),
      volumeNames: volumes.map((v) => v.title),
      prosePlan,
      ...(row.model.trim() ? { workflowModel: row.model.trim() } : {}),
      chapters: outline.volumes.flatMap((v, i) =>
        v.chapters.map((c) => ({
          ...chapter(++n),
          title: c.title.trim(),
          volume: volumes[i].title,
          prosePlan: {
            summary: c.summary.trim(),
            detail: details.get(n - 1) ?? "",
            expanded: c.expanded === true,
          },
        })),
      ),
    };
    if (row.details?.trim())
      owner.cards.push({
        kind: "大纲",
        title: "章节细纲",
        content: row.details,
        removed: false,
      });
    applyWorkflowSettings(owner, row);
    const manual = queue && !workflow.model(owner) && owner.chapters.length > 0;
    if (manual) enqueue(owner);
    edit(() => {
      row.created = true;
      delete row.issue;
      touch(row);
      data().index = data().books.push(owner) - 1;
      identify(data());
      row.resultBookId = owner.localBookId;
    });
    select(null);
    open.set(false);
    nav.enter();
    if (manual) nav.section.set("模型草稿");
    else if (queue) {
      workflow.open.set(true);
      workflow.start();
    }
  }
  function prepare(
    action?: IdeaAction | "details",
    setting?: SettingField,
    instruction?: string,
  ) {
    if (busy() || !ready()) return;
    discard();
    const row = draft();
    if (setting && row.step !== 3) return;
    const details = action === "details";
    const error = details
      ? checkStep(row)
      : action
        ? missingDirection(row) ||
          ((action === "expand" || action === "optimize") && !row.idea.trim()
            ? "请先输入灵感"
            : "")
        : checkStep({ ...row, step: row.step - 1 });
    if (error || !row.model.trim()) {
      message.set(error || "请填写本次模型");
      return;
    }
    if (details ? row.step !== 3 : action ? row.step !== 0 : row.step < 2)
      return;
    const field = details
      ? "details"
      : action
        ? "idea"
        : row.step === 2
          ? "outline"
          : (setting ?? "settings");
    if (instruction !== undefined && !instruction.trim()) {
      message.set("请填写调整要求");
      return;
    }
    let prompt: WizardRequest;
    try {
      prompt = wizardRequest(
        row,
        data().promptEdits,
        action,
        setting,
        instruction,
      );
    } catch (error) {
      message.set(error instanceof Error ? error.message : "请检查建书提示词");
      return;
    }
    if (!active()) {
      edit(() => b().plans.push(row));
      select(row);
    }
    request.set({
      ...prompt,
      owner: b(),
      row,
      field,
      version: JSON.stringify(row),
      task:
        field === "outline" ? "章纲" : field in settingTabs ? "设定" : "自定义",
      wholeSettings: field === "settings" && !setting && !storySettings(row),
      adjusting: !!instruction,
    });
  }
  function preview() {
    const job = request();
    return job && current(job) ? job.input : "";
  }
  function candidate() {
    const item = result();
    return item && current(item.job) ? item.run.output : "";
  }
  function apply(job: Job, output: string) {
    const { row, field } = job;
    if (field === "idea") updateIdea(row, output);
    else if (job.wholeSettings) fillSettings(row, output);
    else row[field] = output;
    if (field === "outline") {
      row.outlinePosition = [0, 0];
      if (storySettings(row)) row.settingsStale = true;
    }
    if (
      field === "settings" &&
      !row.coreSetting &&
      !row.characters &&
      !row.storylines
    )
      delete row.settingsStale;
    touch(row);
  }
  function adopt() {
    const item = result();
    if (!item || !current(item.job) || !item.job.owner.runs.includes(item.run))
      return;
    edit(() => {
      apply(item.job, item.run.output);
      item.run.applied = true;
    });
    discard();
    message.set("已填入，可修改");
  }
  async function confirm() {
    const job = request();
    if (!job || !current(job) || busy()) return;
    const { row, field, owner } = job;
    const background = field === "details";
    const control = new AbortController();
    controller = control;
    running.set(job);
    message.set(background ? "细纲生成中，可暂存并收起" : "本机生成中");
    try {
      const reply = await run(row.model, job.input, job.task, {
        signal: control.signal,
        ...(job.json
          ? {
              workflowScene:
                "建书·" +
                { idea: "灵感", outline: "大纲", setting: "设定" }[job.json],
            }
          : {}),
      });
      if (control.signal.aborted) return;
      if (!reply.output.trim()) throw Error();
      const output = wizardOutput(job, reply.output);
      if (field === "outline") parseOutline(output);
      if (field === "idea" && output.length > 1000)
        throw Error("灵感超过 1000 字符");
      // Only a details task may finish on a different book. Even then both
      // identities and the original draft must still match in the live library.
      const valid = background
        ? ready() &&
          data().books.includes(owner) &&
          owner.plans.includes(row) &&
          JSON.stringify(row) === job.version
        : current(job) && request() === job;
      if (!valid) {
        if (active() === row) message.set("草稿已变化，未覆盖");
        return;
      }
      const review = job.adjusting || field === "idea" || !!row[field]?.trim();
      const entry = { ...reply, output, applied: !review };
      edit(() => {
        owner.runs.unshift(entry);
        delete row.issue;
        if (!review) apply(job, output);
      });
      if (active() === row) {
        if (review)
          result.set({
            job: { ...job, version: JSON.stringify(row) },
            run: entry,
          });
        message.set(
          review
            ? "请核对生成结果"
            : background
              ? "细纲已填入，可修改"
              : "已填入，可修改",
        );
      }
    } catch {
      if (control.signal.aborted) return;
      if (current(job))
        edit(() => {
          row.issue = "需要处理";
          touch(row);
        });
      if (active() === row)
        message.set("生成失败，请核对模型和返回格式，原稿保留");
    } finally {
      if (controller === control) {
        request.set(null);
        running.set(null);
        controller = undefined;
      }
    }
  }
  function stop() {
    const job = running();
    if (!job || !controller) return;
    controller.abort();
    controller = undefined;
    running.set(null);
    discard();
    if (current(job))
      edit(() => {
        job.row.issue = "已停止";
        touch(job.row);
      });
    message.set("已停止生成，原稿保留");
  }
  return {
    pending,
    deleting,
    remove,
    removeRecord,
    open,
    active,
    draft,
    resume,
    save,
    start,
    select,
    update,
    editOutline,
    advance,
    create,
    busy,
    running,
    stop,
    message,
    preview,
    candidate,
    adopt,
    discard,
    prepare: () => prepare(),
    prepareSection: (setting?: SettingField, instruction?: string) =>
      prepare(undefined, setting, instruction),
    acknowledgeSettings: () => {
      const row = active();
      if (!ready() || !row?.settingsStale || busy()) return;
      discard();
      edit(() => {
        delete row.settingsStale;
        touch(row);
      });
    },
    prepareIdea: (action: IdeaAction) => prepare(action),
    previewDetails: () => prepare("details"),
    confirm,
    fork: (row: Plan) => {
      const copy = { ...row, created: false, step: 0 };
      delete copy.resultBookId;
      delete copy.issue;
      touch(copy);
      edit(() => b().plans.push(copy));
      select(copy);
    },
  };
}
