import { readRankPage, type RankingRequest } from "./rankPage.ts";
import { fanqieSource } from "../core/fanqie.ts";
import { parseFanqie } from "../core/fanqieHtml.ts";

export async function fanqie(source: string, request: RankingRequest = fetch) {
  if (!fanqieSource(source)) throw Error("无效的番茄分类");
  return parseFanqie(
    await readRankPage("https://fanqienovel.com/rank/" + source, request),
    source,
  );
}
