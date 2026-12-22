import { decodeArtistImage } from "./artistImage.ts";
export type ArtistScene = "character" | "world" | "cover";
export type ArtistStyle = "parchment" | "satellite" | "lineart" | "rpg";
export type ArtistRequest = {
  scene: ArtistScene;
  title: string;
  prompt: string;
  negativePrompt: string;
  style: string;
  size: string;
  quality: string;
};
export type ArtistImage = ArtistRequest & {
  id: number;
  modelCode: string;
  modelName: string;
  imageUrl: string;
  createTime: string;
  status: 0 | 1;
  errorMsg?: string;
};
export const styleOptions: {
  value: ArtistStyle;
  label: string;
  desc: string;
}[] = [
  { value: "parchment", label: "古风羊皮纸", desc: "更柔和的纸张质感" },
  { value: "satellite", label: "写实卫星图", desc: "更强调地貌与边界" },
  { value: "lineart", label: "黑白线稿", desc: "更适合二次标注" },
  { value: "rpg", label: "RPG 游戏风", desc: "更有地图 UI 氛围" },
];
export const artistExample = {
  name: "林清禾",
  prompt:
    "一位温柔克制的青年书生，黑发束冠，衣袍素雅，手持折扇，站在雨巷的青石路上，水墨淡雅风，半身立绘，柔光",
  negative: "低清晰度、畸形手、文字水印、过曝",
  world:
    "大陆呈弯月形，东侧沿海主城，北部雪山与冰原，南部沙漠与古遗迹，中部河网纵横，西侧群岛散落；标注主要地貌与城邦位置",
};
export const artistPageSize = 20;
export const sceneLabel = (scene: string) =>
  scene === "world"
    ? "创世神"
    : scene === "character"
      ? "角色立绘"
      : scene === "cover"
        ? "封面"
        : scene;
export const getStyleLabel = (style: string) =>
  styleOptions.find((x) => x.value === style)?.label || style;
export const getItemTitle = (item: ArtistImage) =>
  item.title.trim() || sceneLabel(item.scene);
const pad = (n: number) => String(n).padStart(2, "0");
export function formatTime(item: ArtistImage) {
  const t = new Date(item.createTime);
  return Number.isFinite(t.getTime())
    ? t.getFullYear() +
        "-" +
        pad(t.getMonth() + 1) +
        "-" +
        pad(t.getDate()) +
        " " +
        pad(t.getHours()) +
        ":" +
        pad(t.getMinutes())
    : "时间未知";
}

export function artistRequest(
  scene: "world" | "character",
  name: string,
  prompt: string,
  negative: string,
  style: ArtistStyle,
): ArtistRequest {
  return {
    scene,
    title:
      scene === "world"
        ? "创世神：世界纲地图"
        : name.trim()
          ? "角色立绘：" + name.trim()
          : "角色立绘",
    prompt: prompt.trim(),
    negativePrompt: scene === "character" ? negative.trim() : "",
    style: scene === "world" ? style : "",
    size: "",
    quality: "",
  };
}
export function artistRetry(item: ArtistImage): ArtistRequest {
  return {
    scene: item.scene,
    title: item.title,
    prompt: item.prompt.trim(),
    negativePrompt: item.negativePrompt.trim(),
    style: item.style,
    size: item.size,
    quality: item.quality,
  };
}
export function artistId(rows: readonly ArtistImage[], now = Date.now()) {
  const seen = new Set(rows.map((x) => x.id));
  let id = -(now * 1000 + 1);
  while (seen.has(id)) id--;
  return id;
}
export function orderedArtist(
  rows: readonly ArtistImage[],
  scene: ArtistScene | "all",
) {
  return rows
    .filter((x) => scene === "all" || x.scene === scene)
    .sort((a, b) => Date.parse(b.createTime) - Date.parse(a.createTime));
}

export function validateArtist(rows?: ArtistImage[]) {
  if (rows === undefined) return;
  if (!Array.isArray(rows)) throw Error("画师图库异常");
  const ids = new Set<number>();
  for (const item of rows) {
    if (
      !item ||
      !Number.isSafeInteger(item.id) ||
      item.id === 0 ||
      ids.has(item.id) ||
      !["character", "world", "cover"].includes(item.scene) ||
      ![
        item.title,
        item.prompt,
        item.negativePrompt,
        item.style,
        item.size,
        item.quality,
        item.modelCode,
        item.modelName,
        item.imageUrl,
        item.createTime,
        item.errorMsg ?? "",
      ].every((s) => typeof s === "string" && !s.includes("\0")) ||
      !Number.isFinite(Date.parse(item.createTime)) ||
      (item.status !== 1 && item.status !== 0) ||
      (item.status === 0 && item.imageUrl !== "") ||
      "bookId" in item ||
      "remoteUrl" in item
    )
      throw Error("画师图库记录异常");
    ids.add(item.id);
    if (item.status === 1) decodeArtistImage(item.imageUrl);
  }
}
