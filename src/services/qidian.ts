import { qidianURL } from "../core/qidian.ts";
import { parseQidian } from "../core/qidianHtml.ts";
import { readRankPage, type RankingRequest } from "./rankPage.ts";
export async function qidian(
  code: string,
  page: number,
  request: RankingRequest = fetch,
) {
  const url = qidianURL(code, page);
  return parseQidian(await readRankPage(url, request), code);
}
