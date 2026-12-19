import { signal, effect, Image } from "nsh";
import type { Session } from "./session";
import type { Services } from "./ports";
export function createCover(
  { b, ready, edit }: Session,
  run: Services["cover"],
) {
  const opened = signal(false),
    prompt = signal(""),
    busy = signal(false),
    message = signal(""),
    preview = signal("");
  let owner: ReturnType<typeof b> | undefined;
  let revision = 0,
    original: string | null = null;
  function clear() {
    revision++;
    preview.set("");
    message.set("");
  }
  function toggle() {
    clear();
    opened.set(!opened());
    prompt.set("");
  }
  effect(() => {
    if (owner !== b()) {
      owner = b();
      opened.set(false);
      prompt.set("");
      clear();
    }
  });
  async function generate() {
    if (!ready() || busy() || !run) return;
    const book = b();
    clear();
    original = book.coverOverride;
    const id = revision;
    if (!prompt().trim() || prompt().length > 2000) {
      message.set("请填写 2000 字符内的画面描述");
      return;
    }
    busy.set(true);
    try {
      const url = await run(prompt());
      const dims = await Image.getSize(url);
      if (!dims.width || !dims.height || dims.width * dims.height > 16000000)
        throw Error();
      if (b() === book && revision === id) {
        preview.set(url);
      }
    } catch {
      if (revision === id)
        message.set("生成失败，请检查本机接口或图片格式和大小");
    } finally {
      busy.set(false);
    }
  }
  function apply() {
    if (!preview() || !ready() || b() !== owner) return;
    if (b().coverOverride !== original) {
      clear();
      message.set("原封面已变化，请重新生成");
      return;
    }
    const image = preview();
    edit(() => {
      b().coverOverride = image;
    });
    clear();
    message.set("已应用至本书");
  }
  return {
    opened,
    toggle,
    generate,
    apply,
    busy,
    message,
    preview,
    prompt,
    clear,
    update: (s: string) => {
      clear();
      prompt.set(s);
    },
    failed: () => {
      clear();
      message.set("图片无法解码，原封面已保留");
    },
  };
}
