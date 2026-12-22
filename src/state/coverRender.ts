import { Image, OffscreenCanvas, type CanvasRenderingContext2D } from "nsh";
import { fonts, hex, titleGrid, type Layout } from "../core/cover";

export type Artwork = { url: string; width: number; height: number };
export async function inspect(url: string): Promise<Artwork> {
  if (
    !/^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/]+={0,2}$/.test(url) ||
    url.length > 2796250
  )
    throw Error();
  const { width, height } = await Image.getSize(url);
  if (!width || !height || width * height > 16000000) throw Error();
  return { url, width, height };
}

export function paintText(
  cx: CanvasRenderingContext2D,
  width: number,
  height: number,
  l: Layout,
) {
  const scale = width / 225;
  cx.save();
  cx.textAlign = "center";
  cx.textBaseline = "middle";
  cx.fillStyle = hex(l.color);
  cx.strokeStyle = "#080401aa";
  if (l.shadow) {
    cx.shadowColor = "#00000099";
    cx.shadowOffsetY = scale * 2;
    cx.shadowBlur = scale * 6;
  }
  function paint(
    text: string,
    size: number,
    x: number,
    y: number,
    maxWidth: number,
  ) {
    cx.font = "600 " + size + "px " + fonts[l.font];
    if (l.stroke) {
      cx.lineWidth = size * 0.055;
      cx.strokeText(text, x, y, maxWidth);
    }
    cx.fillText(text, x, y, maxWidth);
  }
  if (l.titleEnabled && l.title.trim()) {
    const w = width * l.boxWidth,
      h = height * l.boxHeight;
    let font = scale * l.size,
      lines: string[][] = [];
    const min = Math.min(font, scale * 3);
    // Shrink overlong titles in the box rather than silently discarding text.
    for (; ; font -= scale) {
      const columns = Math.max(1, Math.floor(w / (font * 1.18)));
      const rows = Math.max(1, Math.floor(h / (font * 1.18)));
      lines = titleGrid(l.title, l.vertical, columns, rows);
      if (lines.length <= (l.vertical ? columns : rows) || font <= min) break;
    }
    const spacing = font * 1.18;
    lines.forEach((line, i) =>
      line.forEach((ch, j) => {
        const across = (j - (line.length - 1) * 0.5) * spacing;
        const down = (i - (lines.length - 1) * 0.5) * spacing;
        paint(
          ch,
          font,
          width * l.titleX + (l.vertical ? -down : across),
          height * l.titleY + (l.vertical ? across : down),
          font * 1.08,
        );
      }),
    );
  }
  if (l.authorEnabled && l.author.trim()) {
    cx.globalAlpha = 0.85;
    paint(
      l.author.trim() + " 著",
      14 * scale,
      l.authorX * width,
      l.authorY * height,
      Math.min(l.authorX, 1 - l.authorX) * width * 1.95,
    );
  }
  cx.restore();
}
export async function compose(
  art: Artwork,
  [width, height]: readonly [number, number],
  layout: Layout | null,
) {
  await Image.prefetch(art.url);
  const canvas = new OffscreenCanvas(width, height);
  const cx = canvas.getContext("2d");
  const factor = Math.max(width / art.width, height / art.height);
  const w = art.width * factor,
    h = art.height * factor;
  cx.drawImage(art.url, (width - w) / 2, (height - h) / 2, w, h);
  if (layout) paintText(cx, width, height, layout);
  const blob = await canvas.convertToBlob({ type: "image/png", scale: 1 });
  return new Uint8Array(await blob.arrayBuffer());
}
