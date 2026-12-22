import { artistId } from "../core/artist";
import { sdCode } from "../core/imageModels";
import { DeclinedRequest, isRemote } from "../core/providers";
import type { createImageModels } from "./imageModels";
import type { createArtist } from "./artist";
import { signal, effect, cleanup } from "nsh";
import { localCover, previewCover } from "../core/catalog";
import {
  buildPrompt,
  sizes,
  styles,
  coverSize,
  layoutDefaults,
  type Layout,
  type CoverSize,
  type CoverRecord,
} from "../core/cover";
import { validModel } from "../core/modelProfiles";
import { resolvePrompt, promptMessages, type PromptMessages } from "../core/prompts/resolve";
import type { Desktop } from "../persistence/ports";
import type { Session } from "./session";
import type { Services } from "./ports";
import { compose, inspect, type Artwork } from "./coverRender";
import { createCoverHistory } from "./coverHistory";

export function createCover(
  { b, data, ready, edit }: Session,
  disk: Desktop,
  services: Pick<Services, "cover" | "runLocal" | "image">,
  model: () => string,
  models: ReturnType<typeof createImageModels>,
  remember: ReturnType<typeof createArtist>["rememberCover"],
) {
  type Book = ReturnType<typeof b>;
  const override = signal("");
  const imageCode = () => override() || models.resolve() || sdCode;
  const imageModel = () => models.find(imageCode());
  let active: AbortController | undefined;
  cleanup(() => active?.abort());
  const opened = signal(false),
    prompt = signal(""),
    message = signal(""),
    busy = signal(false);
  const art = signal<Artwork | null>(null),
    preview = () => art()?.url ?? "";
  const target = signal<Book | null>(null),
    layout = signal(layoutDefaults()),
    composing = signal(false);
  const style = signal(styles[0]),
    tone = signal(styles[0]),
    size = signal<CoverSize>(sizes[1]);
  const polishRequest = signal<{ input: string; model: string; messages?: PromptMessages } | null>(null),
    undo = signal<string | null>(null);
  const history = createCoverHistory(disk);
  const description = () => buildPrompt(prompt(), style(), tone());
  let owner: Book | undefined;
  let revision = 0;
  let original: string | null = null;
  function change() {
    active?.abort();
    revision++;
    message.set("");
    polishRequest.set(null);
  }
  function clear() {
    change();
    art.set(null);
  }
  function reset() {
    change();
    layout.set(layoutDefaults(target()?.name));
  }
  function bind(book: Book | null) {
    if (book && !data().books.includes(book)) return;
    change();
    target.set(book);
    original = book?.coverOverride ?? null;
    layout.set({ ...layout(), title: (book?.name ?? "").slice(0, 120) });
  }
  function start() {
    override.set("");
    clear();
    prompt.set("");
    undo.set(null);
    bind(b());
    reset();
    composing.set(false);
    style.set(styles[0]);
    tone.set(styles[0]);
    size.set(sizes[1]);
  }
  function toggle() {
    start();
    opened.set(!opened());
  }
  effect(() => {
    if (owner !== b()) {
      owner = b();
      opened.set(false);
      start();
    } else if (target() && !data().books.includes(target()!)) bind(null);
  });
  function update(value: string) {
    change();
    prompt.set(value);
    undo.set(null);
  }
  function updateLayout(part: Partial<Layout>) {
    change();
    layout.set({ ...layout(), ...part });
  }
  function offerPolish() {
    change();
    if (!description()) return message.set("请先输入画面描述");
    if (!validModel(model()) || isRemote(model()))
      return message.set("请先在模型管理选择本机文本模型");
    const system = resolvePrompt(data().promptEdits, "cover-prompt", "system");
    const user = description();
    polishRequest.set({
      model: model(),
      input: system.text + "\n\n" + user,
      messages: promptMessages(system, user),
    });
  }
  const live = (token: number) =>
    revision === token && ready() && b() === owner;
  async function polish() {
    const job = polishRequest();
    if (!job || busy() || !ready()) return;
    const token = ++revision;
    busy.set(true);
    polishRequest.set(null);
    try {
      const reply = await services.runLocal(
        job.model,
        job.messages?.user ?? job.input,
        "自定义",
        job.messages ? {system: job.messages.system, workflowScene: "封面画面描述"} : undefined,
      );
      const result = reply.output.trim();
      if (!result) throw Error();
      if (live(token)) {
        undo.set(prompt());
        prompt.set(Array.from(result).slice(0, 200).join(""));
        message.set("已完成润色");
      }
    } catch {
      if (live(token)) message.set("润色失败，已保留原描述");
    } finally {
      busy.set(false);
    }
  }
  function useBrief() {
    const info = target()?.profile;
    const value = [info?.category, info?.tags.join("、"), info?.intro]
      .filter(Boolean)
      .join("，");
    if (!value) return message.set("此作品没有分类、标签或简介");
    const old = prompt();
    update(Array.from(value).slice(0, 200).join(""));
    undo.set(old);
  }
  async function load(
    get: () => Promise<string>,
    error: string,
    studio = true,
    remember = false,
  ) {
    if (!ready() || busy()) return;
    change();
    const token = revision,
      book = target(),
      preset = size();
    const before = book?.coverOverride ?? null;
    busy.set(true);
    try {
      const url = await get();
      if (!url || !live(token)) return;
      const image = await inspect(url);
      if (!live(token)) return;
      original = before;
      art.set(image);
      if (studio) composing.set(true);
      if (remember)
        await history.add({
          url,
          title: book?.name ?? "封面生成",
          time: Date.now(),
          width: preset[0],
          height: preset[1],
        });
    } catch (e) {
      if (live(token))
        message.set(e instanceof DeclinedRequest ? e.message : error);
    } finally {
      busy.set(false);
    }
  }
  async function generate(studio = false) {
    if (!ready() || busy() || !(studio ? services.image : services.cover))
      return;
    const text = studio ? description() : prompt();
    if (!text.trim() || text.length > 2000) {
      message.set(studio ? "请填写画面描述" : "请填写 2000 字符内的画面描述");
      return;
    }
    if (!studio) {
      bind(b());
      clear();
      return load(
        () => services.cover!(text, sizes[0]),
        "生成失败，请检查本机接口或图片格式和大小",
        false,
      );
    }
    const chosen = imageModel();
    if (!chosen || !chosen.enabled || models.busy()) {
      message.set("请在图片模型设置中选择可用的模型");
      return;
    }
    const book = target(),
      preset = size().join("x"),
      title = book?.name || layout().title || "封面生成";
    const visual = style() === styles[0] ? "" : style();
    const negativePrompt =
      "水印, watermark, logo, 标志, 签名, frame, lowres, blurry, deformed, bad anatomy, extra fingers";
    const job = new AbortController();
    try {
      await load(
        async () => {
          active = job;
          const imageUrl = await services.image!(chosen.code, text, {
            scene: "cover",
            negativePrompt,
            size: preset,
            signal: job.signal,
            recordBook: book
              ? { localBookId: book.localBookId, name: book.name }
              : { localBookId: 0, name: "未绑定作品" },
          });
          if (job.signal.aborted) return "";
          if (book) {
            const saved = await remember(book, {
              id: artistId(book.artist ?? []),
              title,
              scene: "cover",
              prompt: text,
              negativePrompt,
              style: visual,
              size: preset,
              quality: "",
              modelCode: chosen.code,
              modelName: chosen.name,
              status: 1,
              createTime: new Date().toISOString(),
              imageUrl,
            });
            if (!job.signal.aborted && saved !== "saved")
              message.set(
                saved === "backup"
                  ? "封面已存入图库，副本写入失败"
                  : "未能写入本书图库，请先下载预览",
              );
          }
          return imageUrl;
        },
        chosen.code === sdCode
          ? "生成失败，请检查本机接口或图片格式和大小"
          : "生成失败或无法排版，请检查接口及图片格式。可在绑定作品的图库中查看已保存的原图。",
        true,
        true,
      );
    } finally {
      if (active === job) active = undefined;
    }
  }
  const pick = () =>
    load(async () => {
      const item = await disk.pick();
      if (!item?.file) return "";
      if ((item.file.size ?? 0) > 2 * 1024 * 1024) throw Error();
      return localCover(new Uint8Array(await item.file.arrayBuffer()));
    }, "请选择 2 MB 和 1600 万像素以内的 PNG 或 JPEG 图片");
  const useOriginal = () =>
    load(
      async () => (target() ? previewCover(target()!) : ""),
      "无法读取原封面",
    );
  function restore(row: CoverRecord) {
    const preset = coverSize(row.width, row.height);
    if (!preset || busy()) return;
    size.set(preset);
    void load(async () => row.url, "记录图片无法解码");
  }
  function apply(image = preview(), keepSource = false) {
    const book = target();
    if (
      !image ||
      !ready() ||
      b() !== owner ||
      !book ||
      !data().books.includes(book)
    )
      return;
    if (book.coverOverride !== original) {
      message.set("原封面已变化，请重新选择封面");
      return;
    }
    edit(() => {
      book.coverOverride = image;
    });
    original = image;
    if (!keepSource) clear();
    message.set(
      book === b() ? "已应用至本书" : "已应用至《" + book.name + "》",
    );
  }
  async function save(download = false) {
    const source = art(),
      format = composing() ? layout() : null;
    if (!ready() || busy() || !source) return;
    if (!download && (!target() || !format)) return;
    if (format?.titleEnabled && !format.title.trim())
      return message.set("请输入封面标题");
    if (format?.authorEnabled && !format.author.trim())
      return message.set("请输入作者名");
    change();
    const token = revision;
    busy.set(true);
    try {
      const bytes = await compose(source, size(), format);
      if (!live(token)) return;
      if (download) {
        if (!disk.dataDir) return message.set("当前环境不支持下载");
        const path = disk.dataDir + "/cover-" + Date.now() + ".png";
        await disk.atomic(path, bytes);
        if (live(token)) {
          message.set("已保存 " + path);
          await disk.reveal(path).catch(() => {});
        }
        return;
      }
      if (bytes.length > 2 * 1024 * 1024)
        return message.set("排版后图片超过 2 MB，请选择更小尺寸或下载原文件");
      const output = localCover(bytes);
      await inspect(output);
      if (live(token)) apply(output, true);
    } catch {
      if (live(token)) message.set("封面合成或保存失败，原封面已保留");
    } finally {
      busy.set(false);
    }
  }
  return {
    opened,
    override,
    imageCode,
    imageModel,
    toggle,
    generate,
    apply: () => {
      if (target() === b()) apply();
      else message.set("封面绑定了其他作品，请在封面工坊确认应用");
    },
    busy,
    message,
    preview,
    prompt,
    clear,
    update,
    art,
    composing,
    layout,
    updateLayout,
    change,
    style,
    tone,
    size,
    target,
    bind,
    reset,
    history,
    pick,
    useOriginal,
    restore,
    save,
    polishRequest,
    offerPolish,
    polish,
    useBrief,
    undo,
    description,
    failed: () => {
      clear();
      message.set("图片无法解码，原封面已保留");
    },
  };
}
