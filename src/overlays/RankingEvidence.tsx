import { View, Text, signal } from "nsh";
import { Action } from "../ui/Action";
import type { rankingSample } from "../core/rankingEvidence";
import type { rankingCatalog } from "../core/rankingCatalog";

type Sample = ReturnType<typeof rankingSample>;
type Results = {
  samples?: Sample[];
  groups?: ReturnType<typeof rankingCatalog>["groups"];
};
const name = "text-sm font-bold text-[#45342d] dark:text-[#f7e7dc]";
const detail = "text-xs text-[#6d6054] dark:text-[#d1c7b8]";
export function RankingEvidence(p: { result: string }) {
  const data = JSON.parse(p.result) as Results;
  const all = signal(false);
  const samples = data.samples ?? ("snapshot" in data ? [data as Sample] : []);
  return (
    <View class="gap-2">
      {data.groups?.map((group) => (
        <View class="py-2 gap-1 border-b border-[#998e783b]">
          <Text class={name}>
            {group.platform} · {group.sourceCount} 个榜单
          </Text>
          {group.channels.map((row) => (
            <Text class={detail}>
              {row.audience} · {row.cachedCount} / {row.sourceCount} 个有快照
              {row.latestDate ? " · 最近 " + row.latestDate : ""}
            </Text>
          ))}
        </View>
      ))}
      {samples.slice(0, all() ? samples.length : 3).map((sample) => (
        <View class="gap-1.5 py-2 border-b border-[#998e783b]">
          <Text class={name}>
            {sample.snapshot ? sample.citation : sample.source.name}
          </Text>
          {sample.snapshot && sample.statistics ? (
            <Text class={detail}>
              {sample.statistics.terms.join("、")} · 命中{" "}
              {sample.statistics.count} / {sample.statistics.denominator} 本
            </Text>
          ) : null}
          {!sample.snapshot ? (
            <Text class={detail}>{sample.note}</Text>
          ) : !sample.snapshot.items.length ? (
            <Text class={detail}>没有符合本次条件的未重复作品</Text>
          ) : (
            sample.snapshot.items
              .slice(0, all() ? sample.snapshot.items.length : 2)
              .map((book) => (
                <View class="flex-row gap-2 items-start">
                  <View class="w-6 h-6 items-center justify-center rounded bg-[#8b3a2a]">
                    <Text class="text-xs font-bold text-white">
                      {book.rankNo}
                    </Text>
                  </View>
                  <View class="flex-1 gap-1">
                    <Text class="text-sm text-[#45342d] dark:text-[#f7e7dc]">
                      {book.bookTitle}　{book.authorName} · {book.categoryName}
                      {book.metricText ? " · " + book.metricText : ""}
                    </Text>
                    {book.intro ? (
                      <Text class={all() ? detail : detail + " line-clamp-1"}>
                        {book.intro}
                      </Text>
                    ) : null}
                  </View>
                </View>
              ))
          )}
        </View>
      ))}
      {samples.length > 3 ||
      samples.some((s) => (s.snapshot?.items.length ?? 0) > 2) ? (
        <View class="flex-row">
          <Action
            compact
            label={all() ? "收起作品" : "展开全部作品"}
            run={() => all.set(!all())}
          />
        </View>
      ) : null}
    </View>
  );
}
