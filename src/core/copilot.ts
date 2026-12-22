// Only a bounded, plain-text suffix of the active chapter goes to the local model.
export function suffix(body: string) {
  const start = Math.max(0, body.length - 260);
  return body.slice(start + (/^[\uDC00-\uDFFF]$/.test(body[start]) ? 1 : 0));
}
// Only empty paragraphs may follow a suggestion. Spaces on the same
// line still put the insertion point inside its paragraph.
export function completionSite(body: string, at: number) {
  return (
    at >= 0 &&
    (at === body.length || (body[at] === "\n" && !body.slice(at).trim()))
  );
}
export function throttled(error: unknown) {
  const row = error as { msg?: unknown; message?: unknown } | null;
  return /频繁|任务较多|rate limit|too many requests/i.test(
    String(row?.msg || row?.message || ""),
  );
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

// On the normal writing desk Tab accepts the whole response. Keep the first
// line beside the caret, then wrap to the full column. When there is not
// enough room below, offer the entire suggestion in a scrollable preview.
export function completionLayout(
  at: Point,
  frame: { width: number; height: number },
  size: number,
  raw: string,
  lineHeight: number,
) {
  const text = raw.trim().replace(/\r\n?/g, "\n");
  if (
    !text ||
    at.y < 0 ||
    at.y + at.height > frame.height + 1 ||
    at.height <= 0 ||
    frame.width < 1
  )
    return;
  const unit = Math.max(1, size) * 1.1;
  const stride = Math.max(lineHeight, at.height);
  const max = Math.max(1, Math.floor(frame.width / unit));
  const x = Math.ceil(at.x) + 2;
  const width = Math.floor(frame.width - x);
  const chars = Array.from(text.split("\n", 1)[0]);
  let take = Math.min(chars.length, Math.floor(width / unit));
  if (take < Math.min(chars.length, 3)) take = 0;
  while (
    take > 0 &&
    take < chars.length &&
    /[\u200d\p{M}\p{Emoji_Modifier}\p{Regional_Indicator}]/u.test(
      chars[take - 1] + chars[take],
    )
  )
    take--;
  const first = chars.slice(0, take).join("");
  const rest = text.slice(first.length).replace(/^\n/, "");
  const below = rest
    ? rest
        .split("\n")
        .reduce(
          (n, line) =>
            n + Math.max(1, Math.ceil(Array.from(line).length / max)),
          0,
        )
    : 0;
  const needed = at.y + below * stride + at.height;
  if (needed > frame.height + 1) {
    const height = Math.min(
      frame.height,
      Math.ceil((below + 1) * stride) + 56,
      Math.max(96, frame.height * 0.48),
    );
    const y =
      at.y > height + 8
        ? at.y - height - 8
        : Math.max(0, frame.height - height);
    return {
      text,
      x: 0,
      y,
      width: frame.width,
      height,
      first: "",
      rest: "",
      stride,
      scroll: true,
    };
  }
  return {
    text,
    x: first ? x : 0,
    y: at.y,
    width: first ? width : frame.width,
    height: at.height,
    first,
    rest,
    stride,
    scroll: false,
  };
}
