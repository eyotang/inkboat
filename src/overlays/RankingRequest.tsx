import { RankingEvidence } from "./RankingEvidence";
import type { RankingReview } from "../state/rankingTools";
import { View, Text, signal } from "nsh";
import { Action } from "../ui/Action";
type Props = { review: RankingReview; accept: () => void; cancel: () => void };
const row = "flex-row flex-wrap gap-2 items-center";
const ink = "text-sm text-[#3c3228] dark:text-[#f3ecdf]";
const muted = "text-xs text-[#6b6155] dark:text-[#cfc3b5]";
export function RankingRequest(p: Props) {
  const r = p.review,
    show = signal(false);
  const wait = () =>
    r.duration() < 60
      ? r.duration() + " 秒"
      : Math.ceil(r.duration() / 60) + " 分钟";
  return (
    <View class="gap-3 p-4 border border-[#97745250] rounded-lg bg-[#fffdf8] dark:bg-[#292622]">
      <View class={row}>
        <Text class="font-bold text-base dark:text-white">{r.title}</Text>
        <View class="flex-1" />
        <Action
          compact
          label={show() ? "收起查询条件" : "查看查询条件"}
          run={() => show.set(!show())}
        />
      </View>
      {show() ? (
        <Text class={ink}>{JSON.stringify(r.args, null, 2)}</Text>
      ) : null}
      {r.phase() === "preparing" ? (
        <Text class={ink}>正在核对榜单范围</Text>
      ) : null}
      {r.phase() === "choice" || r.phase() === "running" ? (
        <>
          <Text class={ink}>
            {r.args.date ? "统计日期 " + r.args.date : "最新快照"}
            {r.args.compareDate ? " · 对比日期 " + r.args.compareDate : ""}
            {r.refresh
              ? ""
              : r.args.mode === "overview"
                ? " · 每榜前五本"
                : r.args.itemIds
                  ? " · 指定 " + r.args.itemIds.length + " 本"
                  : " · 从第 " +
                    ((r.args.offset ?? 0) + 1) +
                    " 条起，最多 " +
                    (r.args.limit ?? 12) +
                    " 本"}
          </Text>
          {r.sources().map((source) => (
            <View class="gap-1 py-2 border-b border-[#998e783b]">
              <Text class={ink}>{source.name}</Text>
              <Text class={muted}>
                {source.date ? "本地最新 " + source.date : "本地暂无数据"} ·{" "}
                {source.status}
              </Text>
            </View>
          ))}
          {r.phase() === "choice" ? (
            <>
              {r.mayRefresh() ? (
                <>
                  <Text class={ink}>
                    要联网获取最新榜单吗？共 {r.missing()} 个榜单，预计最长用时{" "}
                    {wait()}。
                  </Text>
                  <Text class={muted}>
                    只向对应平台请求公开榜单。番茄读取首屏，起点和七猫各读取前五页。
                    {r.canSave
                      ? "完整结果保存到本机榜单历史。"
                      : "本次仅在内存中保留。"}
                    不会上传作品或对话。
                  </Text>
                </>
              ) : (
                <Text class={muted}>本次只读取本地快照，不联网更新。</Text>
              )}
              <View class={row}>
                {r.mayRefresh() ? (
                  <Action
                    tone="primary"
                    label="联网获取最新榜单"
                    run={() => void r.run(true)}
                  />
                ) : null}
                <Action
                  label={r.refresh ? "跳过更新" : "读取本地榜单"}
                  run={() => void r.run(false)}
                />
              </View>
            </>
          ) : null}
        </>
      ) : null}
      {r.phase() === "result" && r.result() ? (
        <RankingEvidence result={r.result()} />
      ) : null}
      {r.message() ? <Text class={ink}>{r.message()}</Text> : null}
      {r.phase() === "result" ? (
        <Text class={muted}>
          下一步可核对完整结果，确认回传后模型才能看到这些资料。
        </Text>
      ) : null}
      <View class={row}>
        {r.phase() === "result" ? (
          <Action tone="primary" label="核对榜单结果" run={p.accept} />
        ) : null}
        {r.phase() === "error" || r.phase() === "paused" ? (
          <Action label="重新核对榜单范围" run={r.prepare} />
        ) : null}
        <Action label="取消工具对话" run={p.cancel} />
      </View>
    </View>
  );
}
