import { Image, signal } from "nsh";
import { book } from "../core/library";
import {
  groupName,
  groupNames,
  localCover,
  previewCover,
} from "../core/catalog";
import {
  introRequest,
  platforms,
  profileDefaults,
  type BookProfile,
} from "../core/bookProfile";
import type { Desktop } from "../persistence/ports";
import type { Session } from "./session";
import type { Services } from "./ports";

type Book = ReturnType<typeof book>;
type Draft = BookProfile & { title: string; group: string; cover: string };
type Request = {
  messages: import("../core/prompts/resolve").PromptMessages;
  model: string;
  input: string;
  temperature: number;
  polish: boolean;
};

// Older imports can use short platform names and English perspective codes.
// Keep custom values from author-created profiles unless replaced explicitly.
function editableProfile(info?: BookProfile): BookProfile {
  if (!info) return { ...profileDefaults(), tags: [] };
  const platform = info.platform.trim() || platforms[0][0];
  const perspective = info.perspective.trim();
  return {
    ...info,
    tags: [...info.tags],
    platform:
      platforms.find(
        ([name, label]) =>
          name === platform ||
          platform.includes(label) ||
          (platform.length > 1 && name.includes(platform)),
      )?.[0] ?? platform,
    perspective:
      perspective === "first" || perspective.includes("第一")
        ? "第一人称"
        : !perspective ||
            perspective === "third" ||
            perspective.includes("第三")
          ? "第三人称"
          : perspective,
  };
}

export function createBookForm(
  { data, ready, edit, untouched, repo, canChangeBook }: Session,
  disk: Desktop,
  services: Pick<Services, "cover" | "runLocal">,
) {
  const active = signal(false),
    owner = signal<Book | null>(null),
    draft = signal<Draft>({
      ...profileDefaults(),
      title: "",
      group: "",
      cover: "",
    }),
    tag = signal(""),
    message = signal(""),
    request = signal<Request | null>(null),
    undo = signal<string | null>(null),
    operation = signal(""),
    busy = () => !!operation();
  let saveNumber = 0;
  let coverChanged = false;
  let pending: AbortController | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;

  function begin(label: string) {
    operation.set(label);
    const controller = new AbortController();
    pending = controller;
    if (label !== "读取封面")
      timeout = setTimeout(() => controller.abort(), 90000);
    return controller;
  }
  function finish(controller: AbortController) {
    if (controller !== pending) return;
    if (timeout !== undefined) clearTimeout(timeout);
    timeout = undefined;
    pending = undefined;
    operation.set("");
  }
  function stop() {
    if (!pending) return;
    const current = pending;
    finish(current);
    current.abort();
  }
  function cancel() {
    stop();
    active.set(false);
    owner.set(null);
    tag.set("");
    request.set(null);
    undo.set(null);
    message.set("");
    coverChanged = false;
    draft.set({ ...profileDefaults(), title: "", group: "", cover: "" });
  }
  function start(item?: Book) {
    if (!ready() || (item && !data().books.includes(item))) return;
    cancel();
    owner.set(item ?? null);
    if (item)
      draft.set({
        ...editableProfile(item.profile),
        title: item.name,
        group: groupName(item),
        cover: previewCover(item),
      });
    active.set(true);
  }
  function update(change: Partial<Draft>) {
    if (!active()) return;
    if (change.cover !== undefined) coverChanged = true;
    request.set(null);
    message.set("");
    draft.set({
      ...draft(),
      ...(change.audience ? { audienceText: undefined } : {}),
      ...change,
    });
  }
  function addTag() {
    const value = tag().trim();
    if (value && !draft().tags.includes(value))
      update({ tags: [...draft().tags, value] });
    tag.set("");
  }
  function validate(text: string) {
    message.set(text);
    return false;
  }
  function save(onEdited: () => void) {
    if (!ready() || !active() || busy()) return false;
    const original = owner();
    if (original && !data().books.includes(original))
      return validate("作品已变化，请重新打开");
    const { title, group, cover, ...info } = draft();
    if (!title.trim()) return validate("请输入作品名称");
    if (group && !groupNames(data()).includes(group))
      return validate("请重新选择分组");
    if (info.intro.length > 500 && info.intro !== original?.profile?.intro)
      return validate("作品简介不能超过 500 字符");
    const now = Date.now();
    if (!original && !canChangeBook()) return false;
    const reuse = !original && untouched();
    const item =
      original ?? (reuse ? data().books[0] : book(data().books.length + 1));
    edit(() => {
      if (group !== groupName(item)) {
        data().groupNames = groupNames(data());
        item.groupOverride = group;
      }
      if (coverChanged) item.coverOverride = cover;
      item.name = title.trim();
      item.profile = {
        ...info,
        created: original ? info.created : now,
        updated: now,
      };
      if (!original && !reuse) data().index = data().books.push(item) - 1;
    });
    if (!original) {
      cancel();
      return true;
    }
    // A late write must not close a reopened form or discard newer edits.
    request.set(null);
    const submitted = draft();
    const submittedTag = tag();
    const version = ++saveNumber;
    message.set("保存中");
    void repo.drain().then((result) => {
      if (
        owner() !== original ||
        version !== saveNumber ||
        message() !== "保存中"
      )
        return;
      if (result.primary !== "saved" || result.copy !== "saved") {
        message.set(result.status);
        return;
      }
      if (draft() !== submitted || tag() !== submittedTag || busy() || request()) {
        message.set("");
        return;
      }
      cancel();
      onEdited();
    });
    return true;
  }
  // Async results belong to the form that requested them, never the currently selected book.
  async function pickCover(description?: string) {
    if (!active() || !ready() || busy()) return;
    message.set("");
    const controller = begin(description === undefined ? "读取封面" : "绘图");
    try {
      let url: string;
      if (description === undefined) {
        const selected = await disk.pick();
        if (!selected?.file || controller !== pending) return;
        if ((selected.file.size ?? 0) > 2 * 1024 * 1024) throw Error();
        url = localCover(new Uint8Array(await selected.file.arrayBuffer()));
      } else {
        if (!services.cover || !description.trim() || description.length > 2000)
          return validate("请填写 2000 字符内的画面描述");
        url = await services.cover(description, undefined, {
          signal: controller.signal,
        });
      }
      if (controller !== pending) return;
      controller.signal.throwIfAborted();
      const size = await Image.getSize(url);
      if (!size.width || !size.height || size.width * size.height > 16000000)
        throw Error();
      if (controller === pending && ready()) update({ cover: url });
    } catch {
      if (controller === pending)
        message.set(
          description === undefined
            ? "请选择 2 MB 和 1600 万像素以内的 PNG 或 JPEG 图片"
            : "生成失败，请检查本机绘图服务和图片大小",
        );
    } finally {
      finish(controller);
    }
  }
  function prepare(model: string, polish: boolean) {
    if (busy() || !active()) return;
    request.set(null);
    const info = draft();
    if (!polish && !info.title.trim()) return validate("请先填写书名");
    if (!polish && !info.category)
      return validate("请先选择作品分类，AI 会按分类和平台风格生成简介");
    if (polish && !info.intro.trim())
      return validate("请先输入需要润色的简介内容");
    if (!model.trim() || /cloud|[\r\n]/i.test(model))
      return validate("请先在模型管理选择本机模型");
    message.set("");
    request.set({
      model,
      polish,
      ...introRequest(info.title, info, polish, data().promptEdits),
    });
  }
  async function generate() {
    const job = request();
    if (!job || !active() || busy() || !ready()) return;
    request.set(null);
    const controller = begin(job.polish ? "润色" : "生成");
    const source = draft();
    try {
      const result = await services.runLocal(
        job.model,
        job.messages.user,
        "自定义",
        {
          system: job.messages.system,
          workflowScene: "书籍简介",
          temperature: job.temperature,
          signal: controller.signal,
        },
      );
      if (controller !== pending || !ready()) return;
      controller.signal.throwIfAborted();
      if (source !== draft()) return validate("资料已变更，未覆盖当前简介");
      if (!result.output.trim()) throw Error();
      undo.set(job.polish ? source.intro : null);
      update({ intro: result.output.trim() });
      message.set(job.polish ? "AI 已完成润色" : "AI 已生成作品简介");
    } catch {
      if (controller === pending) message.set("生成失败，请检查本机模型和输入");
    } finally {
      finish(controller);
    }
  }
  return {
    active,
    owner,
    draft,
    tag,
    message,
    busy,
    operation,
    stop,
    request,
    undo,
    start,
    cancel,
    update,
    save,
    addTag,
    pickCover,
    prepare,
    generate,
  };
}
