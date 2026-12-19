import { signal } from "nsh";
import { digest } from "../exchange/archive";
import type { Desktop } from "../persistence/ports";
export function createFonts(disk: Desktop) {
  const family = signal(""),
    message = signal(""),
    busy = signal(false);
  const key = "editor.local.font";
  const path = (hash: string) => disk.dataDir + "/font-" + hash + ".bin";
  function check(bytes: Uint8Array) {
    if (!bytes.length || bytes.length > 16 * 1024 * 1024) throw Error();
    return digest(bytes);
  }
  async function load() {
    if (!disk.dataDir) return;
    busy.set(true);
    try {
      const hash = await disk.storage.getItem(key);
      if (!hash) return;
      if (!/^[a-f0-9]{64}$/.test(hash)) throw Error();
      const bytes = await disk.readBytes(path(hash));
      if (check(bytes) !== hash) throw Error();
      family.set((await disk.font(bytes)).family);
    } catch {
      message.set("本机字体无法加载，已回退系统字体");
    } finally {
      busy.set(false);
    }
  }
  async function choose() {
    if (busy()) return;
    if (!disk.dataDir) {
      message.set("无文件目录，无法保留本机字体");
      return;
    }
    busy.set(true);
    try {
      const file = (await disk.pick())?.file;
      if (!file) return;
      const bytes = new Uint8Array(await file.arrayBuffer()),
        hash = check(bytes);
      const face = await disk.font(bytes);
      if (!face.family) throw Error();
      await disk.atomic(path(hash), bytes);
      if (check(await disk.readBytes(path(hash))) !== hash) throw Error();
      await disk.storage.setItem(key, hash);
      family.set(face.family);
      message.set("字体仅在此设备使用");
    } catch {
      message.set("字体导入失败，请检查格式、16 MB 限制及磁盘空间");
    } finally {
      busy.set(false);
    }
  }
  async function reset() {
    if (busy()) return;
    busy.set(true);
    try {
      await disk.storage.removeItem(key);
      family.set("");
      message.set("已切换系统字体，保留本地字体文件");
    } catch {
      message.set("切换失败");
    } finally {
      busy.set(false);
    }
  }
  void load();
  return { family, message, busy, choose, reset };
}
