import { fanqieSource } from "./fanqie.ts";
import { parseFanqie } from "./fanqieHtml.ts";
import type { RankingRow } from "./charts.ts";

export const fanqieUrl = (code: string) => {
  if (!fanqieSource(code)) throw Error("无效的番茄分类");
  return "https://fanqienovel.com/rank/" + code;
};

// The rank page appends books to the same list. Three stable samples
// finish an ordinary load, with twelve rounds as the upstream upper bound.
export async function scrollFanqie(
  code: string,
  sample: (round: number) => Promise<unknown>,
  active: () => boolean,
) {
  const url = fanqieUrl(code);
  let unchanged = 0,
    result: RankingRow[] = [];
  for (let round = 0; round <= 12; round++) {
    if (!active()) throw Error();
    const raw = await sample(round);
    if (!active() || !raw || typeof raw !== "object") throw Error();
    const { location, html } = raw as { location?: unknown; html?: unknown };
    if (location !== url || typeof html !== "string") throw Error();
    if (!html && !result.length && round < 4) continue;
    const rows = parseFanqie(html, code);
    if (result.some((row, i) => row.id !== rows[i]?.id)) throw Error();
    unchanged = rows.length === result.length ? unchanged + 1 : 0;
    result = rows;
    if (unchanged >= 3) break;
  }
  return result;
}
