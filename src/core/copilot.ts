// Only a bounded, plain-text suffix of the active chapter goes to the local model.
export function suffix(body: string) {
  const start = Math.max(0, body.length - 260);
  return body.slice(start + (/^[\uDC00-\uDFFF]$/.test(body[start]) ? 1 : 0));
}
export function changed(previous: string, next: string) {
  let n = 0;
  while (n < previous.length && previous[n] === next[n]) n++;
  return next.length - n >= 12;
}
export function prompt(tail: string) {
  const mode = /[。！？!?；;]$/.test(tail.trim())
    ? "推进下一处动作"
    : "接完正在写的句子";
  return mode + "。限一小句，最多二十字，不重复前文。\n" + tail;
}
export type Point = { x: number; y: number; height: number };
export function placement(
  at: Point,
  frame: { width: number; height: number },
  size: number,
  raw: string,
  lineHeight = at.height,
) {
  const text = raw.trim().split(/[\r\n]/)[0];
  if (
    !text ||
    at.x < 0 ||
    at.y < 0 ||
    at.height <= 0 ||
    at.y + at.height > frame.height + 1
  )
    return;
  // Native input reports the caret's ink box, not the vertical distance between lines.
  const stride = Math.max(at.height, lineHeight);
  const unit = Math.max(1, size) * 1.08;
  let x = Math.ceil(at.x) + 2,
    y = at.y;
  const chars = Array.from(text);
  if (
    frame.width - x < unit * Math.min(5, chars.length) &&
    at.y + at.height + stride <= frame.height
  ) {
    x = 0;
    y += stride;
  }
  const width = Math.floor(frame.width - x);
  const limit = Math.min(20, Math.floor(width / unit));
  if (limit < 1) return;
  // Commit exactly the visible line. Keep multi-codepoint glyphs intact.
  let end = Math.min(chars.length, limit);
  while (
    end > 0 &&
    end < chars.length &&
    /[\u200d\p{M}\p{Emoji_Modifier}\p{Regional_Indicator}]/u.test(
      chars[end - 1] + chars[end],
    )
  )
    end--;
  const visible = chars.slice(0, end).join("");
  if (!visible.trim()) return;
  return { x, y, width, height: at.height, text: visible };
}
