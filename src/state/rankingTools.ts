import { signal } from "nsh";
import type { Desktop } from "../persistence/ports";
import type { Services } from "./ports";
import type { createCharts } from "./charts";
import {
  dayKey,
  combine,
  record,
  recoverHistory,
  validateRows,
  type Sample,
} from "../core/rankHistory";
import {
  catalogScope,
  rankingCatalog,
  resolveRankings,
  localOnly,
  boardTitle,
  boardInfo,
  matchTitle,
  type RankingMatch,
} from "../core/rankingCatalog";
import { rankingEvidence, type RankingHistory } from "../core/rankingEvidence";
import {
  validateRanking,
  rankingNames,
  isRanking,
  type RankingArgs,
} from "../core/rankingTools";

type Call = { name: string; args: Record<string, unknown> };
type Board = RankingMatch["board"];
type Result = Record<string, unknown>;
type Phase = "preparing" | "choice" | "running" | "result" | "paused" | "error";
const estimate = (board: Board) =>
  board.platform === "fanqie" ? 30 : board.platform === "qidian" ? 300 : 60;
const today = () => dayKey(new Date());
const empty = (): RankingHistory => ({ samples: [], skipped: 0 });
const failure = (): RankingHistory => ({ ...empty(), unavailable: true });
type Summary = { name: string; date: string; stale: boolean; status: string };
export function createRankingTools(
  disk: Desktop,
  services: Services,
  charts: ReturnType<typeof createCharts>,
) {
  // Environments without an app directory keep these samples in memory only.
  const sessionCache = new Map<number, Sample[]>();
  const asked = new Map<string, Set<number>>();
  async function load(
    board: Board,
    day: string,
    files?: Set<string>,
  ): Promise<RankingHistory> {
    if (!disk.dataDir)
      return { samples: sessionCache.get(board.id) ?? [], skipped: 0 };
    try {
      const available =
        files ?? new Set((await disk.rankFiles()).map((row) => row.name));
      if (!available.has(board.file)) return empty();
      const value = recoverHistory(
        await disk.readText(disk.dataDir + "/" + board.file),
      );
      const samples = value.rows
        .filter((s) => s.day <= day)
        .sort((a, b) => b.day.localeCompare(a.day));
      return {
        samples,
        skipped: value.skipped + value.rows.length - samples.length,
      };
    } catch {
      return failure();
    }
  }
  function start(
    call: Call,
    question: string,
    sessionId: string,
    valid: () => boolean,
    steps: { call: Call; result: string }[] = [],
  ) {
    validateRanking(call.name, call.args);
    if (!isRanking(call.name)) throw Error("不是榜单工具");
    // Only explicit answers count. Do not infer permission from the model's
    // question, unselected choices, prior tool evidence or manuscript text.
    for (const step of steps) {
      if (step.call.name !== "ask_author") continue;
      const answer = JSON.parse(step.result);
      question += "\n" + [...answer.selected, answer.text].join(" ");
    }
    const name = call.name,
      args = call.args as RankingArgs;
    const refresh = name === "refresh_rankings",
      list = name === "list_rankings";
    const onlyLocal =
      localOnly(question) || args.cacheOnly === true || !!args.date;
    const result = signal(""),
      phase = signal<Phase>("preparing"),
      message = signal(""),
      sources = signal<Summary[]>([]),
      duration = signal(0);
    const needs = signal<Board[]>([]);
    const mayRefresh = () =>
      !onlyLocal && needs().length > 0 && charts.mode() !== "off";
    let serial = 0,
      disposed = false,
      controller: AbortController | undefined;
    let day = today(),
      matches: RankingMatch[] = [],
      boards: Board[] = [];
    const key = () => day + "-" + sessionId;
    const active = (ticket: number) =>
      !disposed && serial === ticket && valid();
    function check(ticket: number) {
      if (!active(ticket)) throw Error("本次请求已失效");
      if (day !== today()) throw Error("日期已变化，请重新核对范围");
    }
    function publish(ticket: number, data: Result, summary: string) {
      check(ticket);
      const value = JSON.stringify(data);
      // The local model bridge has a bounded message envelope. Ask for a
      // smaller window instead of truncating evidence or silently dropping rows.
      const large =
        JSON.stringify(value).length +
          JSON.stringify(steps).length +
          JSON.stringify(call).length >
        80000;
      result.set(
        large
          ? JSON.stringify({
              needsSelection: true,
              reason: "榜单资料过长，请缩小范围或使用更小的 limit 分页读取。",
            })
          : value,
      );
      message.set(large ? "内容超过对话容量，请缩小范围。" : summary);
      phase.set("result");
    }
    function fail(ticket: number, info: string) {
      if (serial !== ticket || disposed) return;
      message.set(valid() ? info : "作品或问题已变化，请取消并重新预览");
      phase.set("error");
    }
    async function prepare() {
      if (disposed) return;
      const ticket = ++serial;
      day = today();
      needs.set([]);
      sources.set([]);
      duration.set(0);
      result.set("");
      message.set("");
      phase.set("preparing");
      try {
        await charts.modeReady;
        check(ticket);
        const scope = list
          ? catalogScope(args)
          : resolveRankings(args, question, refresh);
        if (scope.notice)
          return publish(ticket, scope.notice, scope.notice.reason);
        matches = scope.matches;
        boards = [
          ...new Map(matches.map((m) => [m.board.id, m.board])).values(),
        ];
        const files = new Set(
          disk.dataDir ? (await disk.rankFiles()).map((f) => f.name) : [],
        );
        const status: Summary[] = [],
          todo: Board[] = [],
          dates = new Map<number, string>();
        for (const board of boards) {
          check(ticket);
          const history = await load(board, day, files);
          check(ticket);
          const latest = history.samples[0]?.day;
          if (latest) dates.set(board.id, latest);
          const stale = !latest || latest < day;
          const locked = history.skipped || history.unavailable;
          const reuse = !refresh && asked.get(key())?.has(board.id);
          if (stale && !locked && !onlyLocal && !reuse) todo.push(board);
          const filters = matches.filter((m) => m.board === board);
          status.push({
            name:
              filters.length === 1
                ? matchTitle(filters[0])
                : boardTitle(board) +
                  " · 筛选" +
                  filters.map((m) => m.query.category).join("、"),
            date: latest ?? "",
            stale,
            status: args.date
              ? history.samples.some((s) => s.day === args.date)
                ? "所选日期有快照"
                : "所选日期暂无快照"
              : locked
                ? "缓存异常，仅可本地读取"
                : !stale
                  ? "复用今日快照"
                  : onlyLocal
                    ? "只读本地"
                    : reuse
                      ? "本次对话已核对"
                      : charts.mode() === "off"
                        ? "抓取已关闭"
                        : "待更新",
          });
        }
        if (list)
          return publish(
            ticket,
            rankingCatalog(args, matches, dates, day, onlyLocal, question),
            "目录共 " + matches.length + " 个来源，仅含分类和缓存日期。",
          );
        sources.set(status);
        if (refresh && charts.mode() === "off")
          return publish(
            ticket,
            { blocked: true, reason: "榜单抓取已关闭，本次没有联网。" },
            "榜单抓取已关闭，本次没有联网。",
          );
        if (refresh && !todo.length) {
          const current = status.every((s) => !s.stale);
          const reason = current
            ? "已有当天数据，未重复抓取。"
            : "缓存异常，未更新或覆盖原有文件。";
          return publish(
            ticket,
            {
              current,
              blocked: !current,
              reason,
              sources: boards.map((board) => boardInfo(board)),
            },
            reason,
          );
        }
        needs.set(todo);
        duration.set(todo.reduce((sum, s) => sum + estimate(s), 0));
        phase.set("choice");
      } catch (e) {
        fail(
          ticket,
          e instanceof Error && e.message.startsWith("请")
            ? e.message
            : "榜单目录不可用，请检查缓存后重新核对",
        );
      }
    }
    async function run(online: boolean) {
      if (disposed || phase() !== "choice" || (online && !mayRefresh())) return;
      const ticket = ++serial;
      const abort = new AbortController();
      controller = abort;
      phase.set("running");
      const refreshed: Result[] = [];
      let release: (() => void) | undefined;
      const checkOnline = () => {
        check(ticket);
        if (charts.mode() === "off" || abort.signal.aborted)
          throw Error("已停止更新");
      };
      try {
        check(ticket);
        if (online) {
          release = charts.reserveRefresh();
          if (!release) throw Error("已有抓取正在进行或抓取已关闭");
        }
        const chosen = new Set(asked.get(key()) ?? []);
        if (!online && refresh) {
          for (const board of needs()) chosen.add(board.id);
          asked.set(key(), chosen);
          return publish(
            ticket,
            {
              refreshChoice: "local",
              sources: boards.map((board) => boardInfo(board)),
            },
            "已跳过更新，未联网。",
          );
        }
        if (online) {
          for (const board of needs()) {
            checkOnline();
            message.set("正在核对 " + boardTitle(board));
            const history = await load(board, day);
            checkOnline();
            const source = boardInfo(board);
            if (history.unavailable || history.skipped)
              throw Error("本地缓存异常，未覆盖旧版");
            if (history.samples[0]?.day === day) {
              refreshed.push({
                source,
                crawled: false,
                reason: "current_date",
              });
              continue;
            }
            const page = async (index: number) => {
              checkOnline();
              message.set(
                "正在更新 " +
                  boardTitle(board) +
                  (board.platform === "fanqie" ? "" : " · " + index + " / 5"),
              );
              const rows =
                board.platform === "fanqie"
                  ? await services.fanqie?.(board.code, abort.signal)
                  : board.platform === "qidian"
                    ? await services.qidian?.(board.code, index, abort.signal)
                    : await services.qimao(
                        board.girl,
                        index,
                        board.chart!,
                        abort.signal,
                      );
              checkOnline();
              if (!rows) throw Error();
              validateRows(rows);
              return rows;
            };
            const pages = [await page(1)];
            if (board.platform !== "fanqie")
              for (let i = 2; i <= 5; i++) pages.push(await page(i));
            const rows = pages.length === 1 ? pages[0] : combine(pages);
            const saved = await load(board, day);
            checkOnline();
            if (saved.skipped || saved.unavailable)
              throw Error("缓存已变化，未覆盖旧版");
            if (saved.samples[0]?.day === day) {
              refreshed.push({
                source,
                crawled: false,
                reason: "current_date",
              });
              continue;
            }
            const { samples } = record(saved.samples, {
              day,
              rows,
              fetchedAt: Date.now(),
            });
            if (disk.dataDir)
              await disk.atomic(
                disk.dataDir + "/" + board.file,
                JSON.stringify(samples),
              );
            else sessionCache.set(board.id, samples);
            checkOnline();
            refreshed.push({ source, crawled: true, reason: "refreshed" });
          }
        }
        check(ticket);
        for (const board of needs()) chosen.add(board.id);
        if (chosen.size) asked.set(key(), chosen);
        const count = refreshed.filter((r) => r.crawled).length;
        if (refresh) {
          const skipped = boards
            .filter(
              (board, i) => sources()[i].stale && !needs().includes(board),
            )
            .map(boardInfo);
          return publish(
            ticket,
            { sources: refreshed, ...(skipped.length ? { skipped } : {}) },
            "实际抓取 " +
              count +
              " 个，复用缓存 " +
              (boards.length - count - skipped.length) +
              " 个。" +
              (skipped.length
                ? "缓存异常，跳过 " + skipped.length + " 个。"
                : ""),
          );
        }
        message.set("正在读取本地榜单");
        const histories = new Map<number, RankingHistory>();
        for (const board of boards) {
          check(ticket);
          const history = await load(board, day);
          // Keep every date but retain book text only for the two snapshots
          // actually sampled. A full catalog can span 120 days per source.
          const sampleDate = args.date ?? history.samples[0]?.day;
          histories.set(board.id, {
            ...history,
            samples: history.samples.map((s) =>
              s.day === sampleDate || s.day === args.compareDate
                ? s
                : { day: s.day, rows: [] },
            ),
          });
        }
        check(ticket);
        const data = rankingEvidence(matches, histories, args, day, !online);
        return publish(
          ticket,
          {
            ...data,
            ...(online
              ? { refreshResults: refreshed }
              : { refreshChoice: "local" }),
          },
          online
            ? "已更新 " + count + " 个榜单，结果待核对。"
            : "已读取指定本地快照，未联网更新。",
        );
      } catch (e) {
        const note =
          e instanceof Error && e.message.startsWith("作品编号")
            ? e.message
            : online
              ? "本次刷新未完成。已完成 " +
                refreshed.length +
                " 个，未写入缺页样本。"
              : "读取失败，请核对所选来源、日期和作品编号。";
        fail(ticket, note);
      } finally {
        release?.();
        if (controller === abort) controller = undefined;
      }
    }
    function suspend() {
      if (phase() === "result" || disposed) return;
      ++serial;
      controller?.abort();
      phase.set("paused");
      message.set("会话已切换，继续前请重新核对榜单范围。");
    }
    function cancel() {
      disposed = true;
      ++serial;
      controller?.abort();
      result.set("");
      needs.set([]);
      sources.set([]);
    }
    void Promise.resolve().then(() => {
      if (!serial && !disposed) return prepare();
    });
    return {
      title: rankingNames[name],
      args,
      refresh,
      onlyLocal,
      result,
      phase,
      message,
      sources,
      duration,
      mayRefresh,
      canSave: !!disk.dataDir,
      prepare,
      run,
      cancel,
      suspend,
      missing: () => needs().length,
    };
  }
  return { start };
}
export type RankingTools = ReturnType<typeof createRankingTools>;
export type RankingReview = ReturnType<RankingTools["start"]>;
