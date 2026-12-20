import { signal } from "nsh";
import { identify } from "../core/identity";
import { book, chapter } from "../core/library";
import { parseOutline } from "../core/writing";
import {
  detailInput,
  checkStep,
  plan,
  planInput,
  type Plan,
} from "../core/plans";
import type { Services } from "./ports";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
export function createPlans(
  { b, data, edit, ready }: Session,
  nav: Navigation,
  run: Services["runLocal"],
  model: () => string,
) {
  const open = signal(false),
    selected = signal<Plan | null>(null),
    message = signal(""),
    busy = signal(false),
    preview = signal("");
  const pending = signal<Plan | null>(null);
  const deleting = () => b().plans.find((row) => row === pending());
  function remove() {
    const row = deleting();
    if (!row || busy() || !ready()) return;
    if (row === active()) {
      selected.set(null);
      preview.set("");
      message.set("");
    }
    pending.set(null);
    edit(() => {
      const rows = b().plans;
      const index = rows.indexOf(row);
      if (index >= 0) rows.splice(index, 1);
    });
  }
  const active = () => b().plans.find((x) => x === selected());
  function select(row: Plan) {
    pending.set(null);
    selected.set(row);
    preview.set("");
    message.set("");
  }
  function start() {
    const row = plan();
    row.model = model();
    edit(() => b().plans.push(row));
    select(row);
  }
  function update(
    key: Exclude<keyof Plan, "created" | "step" | "resultBookId">,
    value: string,
  ) {
    const row = active();
    if (!row || row.created) return;
    pending.set(null);
    edit(() => {
      row[key] = value;
    });
    preview.set("");
    message.set("");
  }
  function advance(step: number) {
    const row = active();
    if (!row || row.created) return;
    const err = checkStep(row);
    if (step > 0 && err) {
      message.set(err);
      return;
    }
    if (row.step + step < 0 || row.step + step > 3) return;
    edit(() => {
      row.step += step;
    });
    select(row);
  }
  function create() {
    const row = active();
    if (!ready() || !row || row.created || row.step !== 3 || busy()) return;
    const error = checkStep(row);
    if (error) {
      message.set(error);
      return;
    }
    const outline = parseOutline(row.outline);
    const owner = {
      ...book(1),
      name: outline.name,
      notes: row.settings,
      chapters: outline.titles.map((title, i) => ({
        ...chapter(i + 1),
        title,
      })),
    };
    if (row.details?.trim())
      owner.cards.push({
        kind: "大纲",
        title: "章节细纲",
        content: row.details,
        removed: false,
      });
    edit(() => {
      row.created = true;
      data().index = data().books.push(owner) - 1;
      identify(data());
      row.resultBookId = owner.localBookId;
    });
    open.set(false);
    nav.enter();
  }
  async function generate() {
    const row = active(),
      owner = b(),
      input = preview();
    if (
      !ready() ||
      !row ||
      row.created ||
      busy() ||
      !input ||
      input !== planInput(row)
    )
      return;
    pending.set(null);
    const version = JSON.stringify(row);
    busy.set(true);
    message.set("本机生成中");
    try {
      const result = await run(
        row.model,
        input,
        row.step === 2 ? "章纲" : "设定",
      );
      if (
        active() !== row ||
        owner !== b() ||
        !ready() ||
        version !== JSON.stringify(row) ||
        input !== preview()
      ) {
        message.set("草稿已变化，未覆盖");
        return;
      }
      if (row.step === 2) parseOutline(result.output);
      edit(() => {
        owner.runs.unshift({ ...result, applied: true });
        row[row.step === 2 ? "outline" : "settings"] = result.output;
      });
      message.set("已填入，可修改");
    } catch {
      message.set("生成失败，请核对模型和返回格式，原稿保留");
    } finally {
      preview.set("");
      busy.set(false);
    }
  }

  function previewDetails() {
    const row = active();
    if (!row || row.created || row.step !== 3 || busy()) return;
    const error = checkStep(row);
    if (error || !row.model.trim()) {
      message.set(error || "请填写本次模型");
      return;
    }
    preview.set(detailInput(row));
  }
  async function generateDetails() {
    const row = active(),
      owner = b(),
      input = preview();
    if (
      !ready() ||
      !row ||
      busy() ||
      row.created ||
      row.step !== 3 ||
      input !== detailInput(row)
    )
      return;
    pending.set(null);
    const version = JSON.stringify(row);
    busy.set(true);
    preview.set("");
    message.set("细纲生成中，可暂存并收起");
    try {
      const result = await run(row.model, input, "自定义");
      if (!result.output.trim()) throw Error();
      if (
        !ready() ||
        !data().books.includes(owner) ||
        !owner.plans.includes(row) ||
        JSON.stringify(row) !== version
      ) {
        if (active() === row) message.set("方案已变化，未覆盖细纲");
        return;
      }
      edit(() => {
        row.details = result.output;
        owner.runs.unshift({ ...result, applied: true });
      });
      if (active() === row) message.set("细纲已填入，可修改");
    } catch {
      if (active() === row) message.set("细纲生成失败，原稿保留");
    } finally {
      busy.set(false);
    }
  }
  return {
    pending,
    deleting,
    remove,
    previewDetails,
    confirm: () => {
      const row = active();
      return row && preview() === detailInput(row)
        ? generateDetails()
        : generate();
    },
    open,
    active,
    start,
    select,
    update,
    advance,
    create,
    busy,
    message,
    preview,
    generate,
    fork: (row: Plan) => {
      const copy = { ...row, created: false, step: 0 };
      delete copy.resultBookId;
      edit(() => b().plans.push(copy));
      select(copy);
    },
    prepare: () => {
      const row = active();
      if (!row || row.created) return;
      if (!row.model.trim()) {
        message.set("请填写本次模型");
        return;
      }
      preview.set(planInput(row));
    },
  };
}
