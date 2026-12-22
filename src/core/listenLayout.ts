import { sentenceText } from "./reading.ts";

type Piece = { text: string; index: number; first: boolean };
type Row = { indent: number; top: number; pieces: Piece[] };

// Retain the raw offsets used for speech. Wrapped pieces of a sentence
// all seek to the same segment. Only the first row of a paragraph indents.
export function listenLayout(
  raw: string,
  offsets: number[],
  width: number,
  size: number,
) {
  const rows: Row[] = [],
    positions: number[] = [];
  const advance = size * 2;
  let top = 0;
  function add(indent: number) {
    const next: Row = { indent, top, pieces: [] };
    rows.push(next);
    top += advance;
    return next;
  }
  let row: Row | undefined,
    used = 0;
  for (let i = 0; i < offsets.length; i++) {
    if (!row || /[\r\n]/.test(raw.slice(offsets[i - 1], offsets[i]))) {
      if (row) top += size * 1.15;
      used = size * 2;
      row = add(used);
    }
    const line = sentenceText(raw, offsets, i);
    let text = "",
      first = true;
    for (const char of line) {
      const w =
        size *
        (/[\x20-\x7e]/.test(char)
          ? /[\s.,;:!|il]/.test(char)
            ? 0.38
            : /[mwMW@%]/.test(char)
              ? 0.95
              : 0.63
          : 1);
      if (used + w + 2 > width && used > row.indent) {
        if (text) {
          row.pieces.push({ index: i, text, first });
          first = false;
          text = "";
        }
        row = add(0);
        used = 0;
      }
      if (!text) {
        used += 2;
        if (first) positions.push(row.top);
      }
      used += w;
      text += char;
    }
    if (text) row.pieces.push({ text, index: i, first });
  }
  return { rows, positions, height: top };
}
