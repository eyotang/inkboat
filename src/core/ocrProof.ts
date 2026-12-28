// Corrections are candidates for the review screen, never part of extraction.
export function spacingPreview(text: string) {
  const join = (line: string) =>
    line.replace(/(\p{Script=Han})[ \u3000]+(?=\p{Script=Han})/gu, "$1");
  return text
    .split("\n")
    .map((line) => {
      // Keep the boundary between a chapter number and its title.
      const heading = line.match(
        /^\s*第(?:[ 　]*[0-9０-９〇零一二三四五六七八九十百千万两]){1,14}[ 　]*[章节回卷部篇][ 　]+/u,
      );
      return heading
        ? join(heading[0]) + join(line.slice(heading[0].length))
        : join(line);
    })
    .join("\n");
}

export function possibleMarks(
  text: string,
  startsLine = true,
  endsLine = true,
) {
  const lines = text.split("\n");
  return lines.flatMap((line, index) => {
    if ((!index && !startsLine) || (index === lines.length - 1 && !endsLine))
      return [];
    const value = line.trim();
    // A page number, a drawing and an intentional short line can look
    // alike. Show the exact line, suppress likely headings and sentences.
    if (
      !value ||
      [...value.replace(/\s/g, "")].length > 8 ||
      /^(?:第.{1,6}[章节回卷部篇]|chapter\b)|[。！？.!?]$/iu.test(value)
    )
      return [];
    return [{ line: index + 1, value }];
  });
}

export function withoutLine(text: string, line: number) {
  const lines = text.split("\n");
  if (line >= 1 && line <= lines.length) lines.splice(line - 1, 1);
  return lines.join("\n");
}
