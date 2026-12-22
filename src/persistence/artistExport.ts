import type { Desktop } from "./ports.ts";
import {
  getItemTitle,
  getStyleLabel,
  type ArtistImage,
} from "../core/artist.ts";
import { decodeArtistImage } from "../core/artistImage.ts";

function safeName(text: string) {
  return (
    Array.from(
      text.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/^[.\s]+/, ""),
    )
      .slice(0, 48)
      .join("")
      .trim() || "image"
  );
}
function name(base: string, extension: string) {
  // The app writes to a managed folder, so two downloads on the same day
  // need distinct names without relying on a system overwrite prompt.
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return (
    safeName(base) +
    "-" +
    date +
    "-" +
    crypto.randomUUID().slice(0, 8) +
    "." +
    extension
  );
}
export function artistHistoryJson(rows: readonly ArtistImage[]) {
  // Include only the public history fields of the loaded page. Local data
  // URLs remain usable outside the lifetime of a particular image host.
  return JSON.stringify(
    rows.map((item) => ({
      id: item.id,
      scene: item.scene,
      title: item.title || undefined,
      prompt: item.prompt || undefined,
      negativePrompt: item.negativePrompt || undefined,
      style: item.style || undefined,
      size: item.size || undefined,
      quality: item.quality || undefined,
      modelCode: item.modelCode || undefined,
      modelName: item.modelName || undefined,
      imageUrl: item.imageUrl || undefined,
      status: item.status,
      errorMsg: item.errorMsg || undefined,
      createTime: item.createTime,
    })),
    null,
    2,
  );
}
export async function exportArtist(
  disk: Pick<Desktop, "dataDir" | "atomic">,
  rows: ArtistImage[] | ArtistImage,
  preview = false,
) {
  if (!disk.dataDir) throw Error("当前环境不支持下载");
  const save = async (
    base: string,
    ext: string,
    contents: string | Uint8Array,
  ) => {
    const path = disk.dataDir + "/" + name(base, ext);
    await disk.atomic(path, contents);
    return path;
  };
  if (Array.isArray(rows)) {
    if (!rows.length) throw Error("暂无可导出的图片");
    return save("画师-历史图库", "json", artistHistoryJson(rows));
  }
  const { bytes, extension } = decodeArtistImage(rows.imageUrl);
  const style = getStyleLabel(rows.style);
  const title = preview
    ? "作品-" + (style || rows.scene)
    : [getItemTitle(rows), style].filter(Boolean).join("-");
  return save(title, extension, bytes);
}
