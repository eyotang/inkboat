import { cleanup, computed, effect, signal, untracked } from "nsh";
import { skinImageLimit } from "../core/artistImage";
import { skins, type Skin } from "../core/skin";
import { localSkin } from "../persistence/localSkin";
import type { Desktop } from "../persistence/ports";
import type { Session } from "./session";

export function createCustomSkin(session: Session, disk: Desktop) {
  const prefs = () => session.data().preferences;
  const store = localSkin(disk);
  const image = signal(""),
    message = signal(""),
    busy = signal(false);
  const selected = computed(() =>
    session.ready() && prefs().skin === "自定义背景" ? prefs() : null,
  );
  let revision = 0,
    timer: number | undefined;
  const applied = signal(false);
  cleanup(() => {
    revision++;
    clearTimeout(timer);
  });
  function dismiss() {
    clearTimeout(timer);
    applied.set(false);
    message.set("");
  }
  async function validate(source: string) {
    const { width, height } = await disk.imageSize(source);
    if (!width || !height) throw Error();
  }
  // Changing an unrelated preference or typing must not cause another file read.
  effect(() => {
    const target = selected();
    if (!target) return;
    const id = revision;
    const active = () => revision === id && selected() === target;
    if (untracked(image)) return;
    void store
      .read(target.skinFile)
      .then(async (source) => {
        if (!active()) return;
        if (!source) {
          // Previous versions saved home wallpapers in the paper field.
          if (!target.paper)
            session.edit(() => {
              target.skin = skins[0];
            });
          return;
        }
        await validate(source);
        if (active()) image.set(source);
      })
      .catch(() => {
        if (active()) message.set("自定义背景读取失败，暂用默认背景");
      });
  });
  async function choose() {
    if (!session.ready() || busy()) return;
    const id = revision,
      owner = prefs();
    const active = () =>
      revision === id && session.ready() && prefs() === owner;
    busy.set(true);
    dismiss();
    try {
      const selection = await disk.pick(skinImageLimit);
      if (!selection || !active()) return;
      if (!selection.file || (selection.file.size ?? 0) > skinImageLimit) {
        message.set("图片不能超过 10MB");
        return;
      }
      const bytes = new Uint8Array(await selection.file.arrayBuffer());
      if (!active()) return;
      if (bytes.length > skinImageLimit) {
        message.set("图片不能超过 10MB");
        return;
      }
      const url = await store.write(bytes, validate, active);
      if (!url || !active()) return;
      revision++;
      image.set(url);
      session.edit(() => {
        owner.skin = "自定义背景";
        delete owner.skinFile;
      });
      applied.set(true);
      timer = setTimeout(() => applied.set(false), 2000);
    } catch {
      if (active())
        message.set("背景图片读取或保存失败，请选择 PNG、JPEG 或 WebP");
    } finally {
      busy.set(false);
    }
  }
  function select(name: Skin) {
    if (!session.ready() || busy()) return;
    const previous = prefs().skin,
      archived = prefs().skinFile;
    dismiss();
    if (previous === name) return;
    revision++;
    session.edit(() => {
      prefs().skin = name;
      delete prefs().skinFile;
    });
    if (previous !== "自定义背景") return;
    image.set("");
    if (archived) return;
    busy.set(true);
    void store
      .clear()
      .catch(() => message.set("本机背景文件未能清理"))
      .finally(() => busy.set(false));
  }
  async function snapshot(p: ReturnType<typeof prefs>) {
    if (p.skin !== "自定义背景") return null;
    const source = (await store.read(p.skinFile)) ?? p.paper;
    if (!source) throw Error("背景图片缺失");
    await validate(source);
    return source;
  }
  async function stage(source: string) {
    await validate(source);
    return store.stage(source);
  }
  function reset() {
    revision++;
    dismiss();
    image.set("");
  }
  return {
    choose,
    select,
    image,
    applied,
    message,
    busy,
    snapshot,
    stage,
    reset,
  };
}
