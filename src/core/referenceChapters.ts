import {detectHeading} from "./referenceText.ts";
// Match on a display copy. Offsets always refer to the unmodified source.
function heading(raw: string, markdown: boolean) {
  let title = raw.trim();
  if (markdown) {
    title = title.replace(/^>\s*/, "").replace(/^#{1,6}\s+/, "")
      .replace(/^(\*\*|__|`)(.+)\1$/, "$2").trim();
  }
  const match=detectHeading(title);
  if(match)return {title:match.title,volume:match.kind==="volume"};
}

function count(text: string) {
  return text.replace(/\s+/g, "").length;
}

// Slice the original text, including CRLF, leading spaces and any Markdown marks.
// Prefer a paragraph boundary. For long uninterrupted lines use punctuation.
function splitText(text: string, size: number) {
  const pieces: string[] = [];
  let start = 0, used = 0;
  for (const line of text.matchAll(/[^\r\n]*(?:\r\n?|\n|$)/g)) {
    const length = count(line[0]);
    if (used && used + length > size) {
      pieces.push(text.slice(start, line.index));
      start = line.index;
      used = 0;
    }
    if (length > size) {
      const end = line.index + line[0].length;
      while (end - start > size) {
        const window = text.slice(start, start + size);
        const stop = Math.max(...["。", "！", "？", "”"].map(ch => window.lastIndexOf(ch)));
        let cut = start + (stop > size / 2 ? stop + 1 : size);
        if (/[\uD800-\uDBFF]/.test(text[cut - 1]) ||
            (text[cut - 1] === "\r" && text[cut] === "\n")) cut--;
        pieces.push(text.slice(start, cut));
        start = cut;
      }
      used = count(text.slice(start, end));
    } else used += length;
  }
  const tail = text.slice(start);
  if (!tail.trim() && pieces.length) pieces[pieces.length - 1] += tail;
  else pieces.push(tail);
  return pieces;
}

export function referenceChapters(body: string, format: string) {
  const starts: { start: number; title: string; volume: string; content: number }[] = [];
  const markdown = format === "md" || format === "markdown";
  // Rich document extraction has to preserve standalone headings as paragraphs.
  const skipBlank = markdown || format === "txt";
  let volume = "第一卷";
  let volumeStart: number | undefined;
  let pending: { title: string; start: number; content: number } | undefined;
  function finish(end: number) {
    if (!pending) return;
    if (!skipBlank || /\S/.test(body.slice(pending.content, end))) {
      starts.push({ ...pending, volume, start: volumeStart ?? pending.start });
      volumeStart = undefined;
    }
    pending = undefined;
  }
  for (const match of body.matchAll(/^[^\r\n]{1,128}$/gm)) {
    const row = heading(match[0], markdown);
    if (!row) continue;
    finish(match.index);
    if (row.volume) {
      volume = row.title;
      volumeStart = match.index;
    } else {
      pending = { title: row.title, start: match.index, content: match.index + match[0].length };
    }
  }
  finish(body.length);
  if (starts.length && starts[0].start) {
    const prefix = body.slice(0, starts[0].start);
    // Keep a short title page or table of contents with the first real chapter.
    if (prefix.replace(/\s/g, "").length > 1500)
      starts.unshift({ start: 0, content: 0, title: "开篇", volume: starts[0].volume });
    else starts[0].start = 0;
  }
  if (!starts.length) {
    if (body.length <= 5000) return [];
    const segments = splitText(body, 5000);
    return segments.map((body, i) => ({
      title: "第 " + (i + 1) + " 段", volume, body,
    }));
  }
  return starts.flatMap(({ start, content, title, volume }, i) => {
    const end = starts[i + 1]?.start;
    const section = body.slice(start, end);
    if (section.length <= 30000 || count(body.slice(content, end)) <= 30000)
      return [{ title, volume, body: section }];
    const parts = splitText(body.slice(content, end), 20000);
    parts[0] = body.slice(start, content) + parts[0];
    return parts.map((body, n) => ({
      title: n ? title + "（续" + n + "）" : title, volume, body,
    }));
  });
}
