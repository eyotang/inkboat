import { rankCover } from "../core/rankCover";
import { rankBookTarget } from "../core/rankBook";
import { rankCategories, rankMatches, rankKeyword } from "../core/rankFilters";
import { rankHomeFilter, sameRankHome } from "../core/rankHome";
import { createRankSchedule } from "./rankSchedule";
import { rankTransfer } from "./rankTransfer";
import { aggregateFanqie } from "../core/fanqieAggregate";
import { createFanqieBatch } from "./fanqieBatch";
import { rankFeedback, rankCsvName, rankSubtitle } from "../core/feedback";
import { qidianSource, qidianTitle, qidianFile } from "../core/qidian";
import { parseQidian } from "../core/qidianHtml";
import { parseFanqie } from "../core/fanqieHtml";
import {
  fanqieScope,
  fanqieOptions,
  fanqieFile,
  fanqieTitle,
  fanqieAll,
} from "../core/fanqie";
import {
  recoverHistory,
  recentSample,
  validateRows,
  combine,
  record,
  dayKey,
  type Sample,
} from "../core/rankHistory";
import type { Services } from "./ports";
import { signal, computed } from "nsh";
import {
  charts,
  rankBrief,
  summarize,
  rankCsv,
  csvLimit,
  positions,
  rankTrends,
  type Chart,
  type RankingRow,
} from "../core/charts";
import type { Desktop } from "../persistence/ports";
export function createCharts(
  disk: Desktop,
  qimao: Services["qimao"],
  fanqie?: Services["fanqie"],
  qidian?: Services["qidian"],
) {
  const { dataDir, atomic } = disk;
  const schedule = createRankSchedule(disk, { qimao, fanqie, qidian });
  void schedule.loadHome();
  const ranks = signal(""),
    rankTitle = signal("七猫大热榜"),
    rankPage = signal(1),
    female = signal(false);
  const chart = signal<Chart>(1);
  const sourceCode = signal("");
  // Home opens the original Fanqie reading chart. Keep the editor's
  // Qimao shortcut and remember subsequent choices separately per entry.
  let entry: "home" | "tools" | undefined;
  const lastSource = {
    home: fanqie ? fanqieAll(false, 2).code : "",
    tools: "",
  };
  function openFor(next: keyof typeof lastSource) {
    if (entry === next) return;
    if (entry) lastSource[entry] = sourceCode();
    const initial = !entry && sourceCode();
    entry = next;
    if (!initial) chooseSource(lastSource[next]);
  }
  const fan = () => fanqieScope(sourceCode());
  const all = () => fan()?.category === "全部";
  const batch = createFanqieBatch(disk, fanqie);
  const latest = signal(false);
  let latestRows: RankingRow[] = [];
  let stopBatch = false;
  const qi = () => qidianSource(sourceCode());
  const metric = () =>
    fan()
      ? "在读"
      : qi()
        ? qi()?.kind === "yuepiao"
          ? "月票"
          : ""
        : chart() === 4
          ? ""
          : "热度";
  const loading = signal(false);
  let agentReading = false;
  // Keep the agent and the ranking page from replacing the same snapshot.
  function reserveRefresh() {
    if (agentReading || loading() || schedule.running() || mode() === "off")
      return;
    agentReading = true;
    return () => {
      agentReading = false;
    };
  }
  const mode = signal<"off" | "manual" | "auto">("manual");
  const modeKey = "ranks.mode.v1";
  let changed = false;
  let modeWrite = Promise.resolve();
  const modeReady = disk.storage
    .getItem(modeKey)
    .then((value) => {
      if (changed) return;
      if (value === "auto" && dataDir) mode.set(value);
      else if (value && value !== "manual" && value !== "auto") mode.set("off");
    })
    .catch(() => {
      if (!changed) mode.set("off");
    });
  const external = signal<{
    source: string;
    name: string;
    rows: RankingRow[];
  } | null>(null);
  function sourceName() {
    return (
      fanqieTitle(sourceCode()) ||
      qidianTitle(sourceCode()) ||
      "七猫" + charts[chart()] + " · " + (female() ? "女频" : "男频")
    );
  }
  function chooseSource(code: string) {
    if (
      code === sourceCode() ||
      (code &&
        !(fanqie && fanqieScope(code)) &&
        !(qidian && qidianSource(code)))
    )
      return;
    const sameChannel = fan()
      ? fan()?.girl === fanqieScope(code)?.girl
      : !!qi() && qi()?.girl === qidianSource(code)?.girl;
    requestId++;
    reset(!!sameChannel);
    category.set("");
    sourceCode.set(code);
    rankPage.set(1);
    combined.set(false);
    rankTitle.set(code ? sourceName() : "七猫" + charts[chart()]);
    ranks.set("");
  }
  const combined = signal(false);
  const notice = signal("");
  const preview = signal("");
  const currentRows = signal<RankingRow[]>([]);
  const previous = signal<RankingRow[]>([]),
    samples = signal<Sample[]>([]);
  const day = signal(""),
    compareDay = signal(""),
    exportStatus = signal("");
  const searchInput = signal("");
  const query = signal(""),
    category = signal(""),
    choices = signal<RankingRow[]>([]),
    selected = computed(() => choices().map((row) => row.id));
  const days = signal(7),
    detail = signal(""),
    listPage = signal(1);
  const rows = computed(() => positions(currentRows(), previous()));
  const filtered = computed(() =>
    rows().filter((row) => rankMatches(row, category(), query())),
  );
  const categories = computed(() =>
    rankCategories(qi() ? "qidian" : "qimao", qi()?.girl ?? female()),
  );
  function submitSearch() {
    filter(rankKeyword(searchInput()), category());
  }
  function clearSearch() {
    searchInput.set("");
    if (query()) submitSearch();
  }
  const pageCount = () => Math.ceil(filtered().length / 20);
  const visible = computed(() =>
    filtered().slice((listPage() - 1) * 20, listPage() * 20),
  );
  function paginate(page: number) {
    if (!Number.isInteger(page) || page < 1 || page > pageCount()) return;
    listPage.set(page);
    detail.set("");
    preview.set("");
  }
  const comparisons = computed(() =>
    choices().map((saved) => {
      const active = rows().find((row) => row.id === saved.id);
      return { ...saved, active };
    }),
  );
  const trends = computed(() =>
    rankTrends(samples(), day(), days(), selected()),
  );
  const platform = () => (fan() ? "fanqie" : qi() ? "qidian" : "qimao");
  // Only a fresh response grants automatic image loading. File imports and
  // restored snapshots may contain URLs that the user has never visited.
  const fetchedCovers = signal(new Set<string>());
  function rememberCovers(rows: RankingRow[], urls = new Set<string>()) {
    for (const row of rows) if (row.coverUrl) urls.add(row.coverUrl);
    return urls;
  }
  function cover(row: RankingRow) {
    return mode() === "off" ? undefined : rankCover(platform(), row.coverUrl);
  }
  function bookTarget(row: RankingRow) {
    return rankBookTarget(
      {
        platform: platform(),
        girl: qi()?.girl ?? female(),
      },
      row,
    );
  }
  function openBook(row: RankingRow) {
    const target = bookTarget(row);
    if (!target) return notice.set("链接地址无效");
    try {
      disk.openRankBook(target);
      notice.set("");
    } catch {
      notice.set("打开窗口失败");
    }
  }
  function compare(id: string) {
    const row = currentRows().find((item) => item.id === id);
    if (!row || row.missingBookId)
      return notice.set("该作品缺少ID，无法加入对比");
    if (selected().includes(id)) return notice.set("已在对比列表");
    if (selected().length >= 5) return notice.set("最多选择5本作品");
    notice.set("");
    choices.set([...choices(), row]);
  }
  function removeCompare(id?: string) {
    choices.set(
      id === undefined ? [] : choices().filter((row) => row.id !== id),
    );
    notice.set("");
  }
  function filter(text: string, name: string) {
    exportStatus.set("");
    preview.set("");
    listPage.set(1);
    detail.set("");
    category.set(name);
    query.set(text);
  }
  function reset(keepFilters = false, keepChoices = keepFilters) {
    loading.set(false);
    latest.set(false);
    latestRows = [];
    fetchedCovers.set(new Set());
    external.set(null);
    if (!keepFilters) searchInput.set("");
    filter(keepFilters ? query() : "", keepFilters ? category() : "");
    currentRows.set([]);
    previous.set([]);
    if (!keepChoices) choices.set([]);
    notice.set("");
    day.set("");
    compareDay.set("");
    samples.set([]);
  }
  function chooseDay(
    date: string,
    other?: string,
    newest = latest() && other !== undefined,
  ) {
    const target = samples().find((s) => s.day === date);
    if (!target) return;
    // Latest can span multiple days. Only compare an aggregate when a date was explicitly chosen.
    const prior =
      all() && !other
        ? undefined
        : samples().find(
            (s) => s.day < date && (other === undefined || s.day === other),
          );
    latest.set(newest);
    const active = newest ? latestRows : target.rows;
    filter(query(), category());
    notice.set("");
    day.set(date);
    compareDay.set(prior?.day ?? "");
    previous.set(prior?.rows ?? []);
    currentRows.set(active);
    if (all()) {
      combined.set(true);
      rankTitle.set(sourceName() + (newest ? "" : " · " + date));
      ranks.set("");
      exportStatus.set("");
      return;
    }
    exportStatus.set("");
    combined.set(!fan() && target.origin !== "file");
    rankTitle.set(
      sourceName() + (combined() ? " · 前五页" : "") + " · " + date,
    );
    ranks.set(summarize(target.rows, prior?.rows ?? [], combined()));
  }
  function historyFile(page = 0) {
    if (fan()) return fanqieFile(sourceCode());
    if (qi()) return qidianFile(sourceCode(), page);
    return "rank-" + chart() + "-" + Number(female()) + "-" + page + ".json";
  }
  const historyPath = (page = 0) => dataDir + "/" + historyFile(page);
  async function savedHistory(path: string) {
    if (
      dataDir &&
      (await disk.rankFiles()).some(
        (file) => dataDir + "/" + file.name === path,
      )
    )
      return recoverHistory(await disk.readText(path));
    return { rows: [] as Sample[], skipped: 0 };
  }
  async function analysisSources(current: () => boolean) {
    const scope = fan();
    const active = samples().length
      ? samples()
      : day() && currentRows().length
        ? [{ day: day(), rows: currentRows() }]
        : [];
    // Prefer complete persisted snapshots over a smaller, temporary page preview.
    const code = sourceCode(),
      category = sourceName(),
      hasHistory = !!samples().length;
    let buckets: Awaited<ReturnType<typeof batch.read>>;
    if (scope) buckets = await batch.read(scope, current);
    else {
      const saved = await savedHistory(historyPath());
      buckets = [
        { code, category, history: saved.rows, invalid: saved.skipped > 0 },
      ];
    }
    const selected = buckets.find((b) => b.code === code);
    if (selected && active.length) {
      const byDay = new Map(selected.history.map((s) => [s.day, s]));
      for (const sample of active) {
        const saved = byDay.get(sample.day);
        if (!saved || (hasHistory && sample.rows.length > saved.rows.length))
          byDay.set(sample.day, sample);
      }
      selected.history = [...byDay.values()];
    }
    return buckets;
  }
  async function loadAll(refresh = false) {
    const scope = fan();
    if (!scope || !all() || loading() || (refresh && mode() === "off")) return;
    if (refresh && schedule.running()) schedule.stop();
    if (refresh && agentReading) {
      notice.set("Agent 正在更新榜单，请稍后再试");
      return;
    }
    const id = ++requestId;
    const current = () => id === requestId;
    stopBatch = false;
    if (refresh) loading.set(true);
    notice.set(refresh ? "准备抓取全部分类" : "");
    try {
      const buckets = await batch.read(scope, current);
      if (!current()) return;
      const covers = new Set<string>();
      const summary = refresh
        ? await batch.update(
            buckets,
            current,
            () => stopBatch,
            notice.set,
            (rows) => rememberCovers(rows, covers),
          )
        : "";
      if (!current()) return;
      const result = aggregateFanqie(
        buckets.map((b) => b.history),
        dayKey(new Date()),
      );
      const invalid = buckets.filter((b) => b.invalid).length;
      reset(true);
      fetchedCovers.set(covers);
      latestRows = result.latest;
      samples.set(result.samples);
      if (result.samples.length)
        chooseDay(result.samples[0].day, undefined, true);
      else {
        rankTitle.set(sourceName());
        ranks.set("暂无榜单数据");
      }
      notice.set(
        [
          summary,
          result.count
            ? "已汇总 " + result.count + "/" + buckets.length + " 个分类"
            : "",
          invalid ? "已跳过 " + invalid + " 个分类中的无效记录" : "",
        ]
          .filter(Boolean)
          .join(" · "),
      );
    } catch {
      if (current()) notice.set("本机分类记录读取失败，未覆盖原文件");
    } finally {
      if (current()) loading.set(false);
    }
  }
  async function readHistory(kind: Chart, girl: boolean, opening = false) {
    if (all()) return loadAll();
    if (!dataDir && !fan()) return;
    const id = ++requestId;
    reset(kind === chart() && girl === female(), girl === female());
    chart.set(kind);
    female.set(girl);
    combined.set(!fan());
    rankPage.set(1);
    schedule.view(historyFile());
    rankTitle.set(sourceName() + " · 本机历史");
    ranks.set("正在读取本机历史");
    try {
      const saved = dataDir
        ? await savedHistory(historyPath())
        : { rows: batch.recall(sourceCode()), skipped: 0 };
      if (id !== requestId) return;
      const history = saved.rows
        .filter((s) => s.day <= dayKey(new Date()))
        .sort((a, b) => b.day.localeCompare(a.day));
      if (saved.skipped)
        notice.set("已跳过 " + saved.skipped + " 份无效旧样本");
      if (!history.length) {
        combined.set(false);
        if (opening) rankTitle.set(sourceName());
        ranks.set(opening ? "暂无榜单数据" : "本机暂无该榜汇总记录");
        return;
      }
      samples.set(history);
      chooseDay(history[0].day);
      if (opening) rankTitle.set(sourceName());
    } catch {
      if (id === requestId) ranks.set("本机历史读取失败，原文件未改动");
    }
  }
  const exporting = signal(false);
  const scope = () => ({
    fan: fan(),
    qi: qi(),
    chart: chart(),
    female: female(),
    category: category(),
  });
  async function exportRanks() {
    if (exporting()) return;
    if (!disk.saveRankCsv && !dataDir) {
      ranks.set("当前环境无文件目录，CSV 导出不可用");
      return;
    }
    try {
      validateRows(currentRows(), all() ? 19 * 500 : 500);
    } catch {
      rejectSample();
      return;
    }
    const snapshot = filtered();
    if (!snapshot.length) return;
    exporting.set(true);
    exportStatus.set("");
    try {
      const csv = rankCsv(snapshot, all());
      const limit = snapshot.length > csvLimit ? "（仅前 1000 本）" : "";
      if (disk.saveRankCsv) {
        const name = rankCsvName(
          scope(),
          metric(),
          day() || dayKey(new Date()),
        );
        if ((await disk.saveRankCsv(name, csv)) && filtered() === snapshot)
          exportStatus.set("导出成功" + limit);
        return;
      }
      const path = sourceCode()
        ? dataDir +
          (qi() ? "/qidian-" : "/fanqie-") +
          sourceCode() +
          "-" +
          Date.now() +
          ".csv"
        : dataDir +
          "/qimao-" +
          chart() +
          "-" +
          (combined() ? "all-" + Number(female()) : rankPage()) +
          "-" +
          Date.now() +
          ".csv";
      await atomic(path, csv);
      if (filtered() === snapshot) exportStatus.set("已导出 " + path + limit);
      try {
        await disk.reveal(path);
      } catch {}
    } catch {
      if (filtered() === snapshot) exportStatus.set("导出失败");
    } finally {
      exporting.set(false);
    }
  }
  function rejectSample() {
    reset();
    ranks.set("榜单数据异常，请重新读取");
  }
  function brief() {
    try {
      validateRows(currentRows(), all() ? 19 * 500 : 500);
      return rankBrief(
        rankTitle(),
        all() ? visible() : currentRows(),
        combined(),
        all() ? visible().map((row) => row.rank) : undefined,
      );
    } catch {
      rejectSample();
      return "";
    }
  }
  function consume() {
    const pending = preview();
    preview.set("");
    return pending && pending === brief() ? pending : "";
  }
  let requestId = 0;
  // Only entering the ranking page or selecting Auto starts the daily run.
  // Changing a source merely reads its history and records the visit.
  async function activate(open: () => boolean, daily = false) {
    const id = requestId;
    await modeReady;
    if (!open() || id !== requestId || loading()) return;
    if (daily && mode() === "auto" && !agentReading) {
      void schedule.run(
        () => open() && mode() === "auto",
        (file) => {
          if (loading() || agentReading) return;
          const scope = fan();
          if (scope && all()) {
            if (
              fanqieOptions(scope.girl, scope.kind).some(
                (f) => file === fanqieFile(f.code),
              )
            )
              void loadAll();
          } else if (file === historyFile())
            void readHistory(chart(), female(), true);
        },
      );
    }
    if (all()) return loadAll();
    if (!dataDir && !fan()) return;
    await readHistory(chart(), female(), mode() !== "off");
  }
  function setMode(value: ReturnType<typeof mode>) {
    if (mode() === value) return;
    changed = true;
    mode.set(value);
    if (value !== "auto") schedule.stop();
    if (value === "off") stop();
    modeWrite = modeWrite
      .then(() => disk.storage.setItem(modeKey, value))
      .catch(() => notice.set("抓取偏好未能保存，本次会话仍然有效"));
  }
  function stop(leaving = false) {
    if (leaving) schedule.stop();
    if (all() && loading() && !leaving) {
      stopBatch = true;
      notice.set("已请求停止，当前分类结束后不再抓取后续分类");
      return;
    }
    if (!loading() && !all()) return;
    requestId++;
    loading.set(false);
    ranks.set("已停止读取，原缓存未改动");
  }
  async function previewFile() {
    if (!sourceCode() || loading() || all()) return;
    const source = sourceCode(),
      id = ++requestId;
    external.set(null);
    preview.set("");
    notice.set("");
    try {
      const input = await disk.pick();
      if (!input || id !== requestId) return;
      if (
        !input.file ||
        !/[.]html?$/i.test(input.name) ||
        (input.file.size ?? 0) > 4 * 1024 * 1024
      )
        throw Error();
      const html = await input.file.text();
      if (id !== requestId) return;
      if (new TextEncoder().encode(html).length > 4 * 1024 * 1024)
        throw Error();
      const entries = fan()
        ? parseFanqie(html, source)
        : parseQidian(html, source);
      external.set({ source, name: input.name, rows: entries });
    } catch {
      if (id === requestId)
        notice.set("未识别对应榜单，请选择不超过 4 MB 的完整 HTML 文件");
    }
  }
  async function importFile() {
    const file = external();
    if (!file || file.source !== sourceCode()) return;
    await collect("file", async () => file.rows);
  }
  async function collect(
    origin: "online" | "scroll" | "file" = "online",
    read?: () => Promise<RankingRow[]>,
  ) {
    if (all() || (origin !== "file" && mode() === "off")) return;
    if (agentReading) {
      notice.set("Agent 正在更新榜单，请稍后再试");
      return;
    }
    if (loading()) return;
    if (schedule.running()) schedule.stop();
    const id = ++requestId,
      girl = female(),
      kind = chart();
    const started = dayKey(new Date());
    const path = historyPath();
    schedule.view(historyFile());
    reset(true);
    loading.set(true);
    rankPage.set(1);
    const code = sourceCode();
    const isQidian = !!qi();
    combined.set(!fan() && origin !== "file");
    rankTitle.set(sourceName() + (combined() ? " · 前五页" : ""));
    try {
      const local = async () =>
        !dataDir && fan()
          ? { rows: batch.recall(code), skipped: 0 }
          : savedHistory(path);
      if (origin === "online") {
        const saved = await local();
        if (id !== requestId) return;
        const now = Date.now();
        if (saved.rows.some((s) => recentSample(s, now, true))) {
          const today = dayKey(new Date(now));
          samples.set(
            saved.rows
              .filter((s) => s.day <= today)
              .sort((a, b) => b.day.localeCompare(a.day)),
          );
          chooseDay(today);
          notice.set("半小时内已抓取过，展示当前数据");
          return;
        }
      }
      let rows: RankingRow[];
      if (read) {
        ranks.set(
          origin === "scroll" ? "正在读取番茄滚动榜单" : "正在载入本地榜单",
        );
        rows = await read();
      } else if (fan()) {
        if (!fanqie) throw Error();
        ranks.set("正在读取番茄公开榜单");
        rows = await fanqie(code);
      } else {
        const pages: RankingRow[][] = [];
        for (let page = 1; page <= 5; page++) {
          if (id !== requestId) return;
          ranks.set("汇总中 · 第 " + page + " 页");
          pages.push(
            await (isQidian ? qidian!(code, page) : qimao(girl, page, kind)),
          );
          if (id !== requestId) return;
        }
        rows = combine(pages);
      }
      if (id !== requestId) return;
      validateRows(rows);
      const fetchedAt = Date.now(),
        day = dayKey(new Date(fetchedAt));
      if (day < started) throw Error();
      const { rows: history, skipped } = await local();
      if (id !== requestId) return;
      if (history.some((s) => s.day > day)) throw Error();
      const existing = history.find((s) => s.day === day);
      const protect =
        !!code && !!existing && existing.rows.length > rows.length;
      const result = record(history, {
        day,
        fetchedAt,
        rows,
        ...(origin === "online" ? {} : { origin }),
      });
      if (origin !== "file") fetchedCovers.set(rememberCovers(rows));
      samples.set(result.samples);
      chooseDay(day);
      if (skipped) notice.set("已跳过 " + skipped + " 份无效旧样本");
      ranks.set(
        result.summary +
          "\n" +
          summarize(rows, result.prior?.rows ?? [], combined()) +
          (dataDir ? "" : "\n当前环境不保存跨日样本"),
      );
      if (protect) {
        notice.set(
          "本次条目少于今日已有样本，仅供查看。较完整的本机历史已保留。",
        );
        return;
      }
      if (!dataDir && fan()) batch.remember(code, result.samples);
      if (dataDir)
        try {
          await atomic(path, JSON.stringify(result.samples));
        } catch {
          if (id === requestId) notice.set("本次汇总未缓存");
        }
    } catch {
      if (id === requestId)
        ranks.set(
          origin === "file"
            ? "本地榜单载入失败，原缓存未改动。"
            : isQidian
              ? "起点未返回完整公开榜单，可导入已保存的榜单网页。原缓存未改动。"
              : code
                ? "番茄读取失败，请检查网络或页面格式。原缓存未改动。"
                : "汇总未完成，请核对网络和历史缓存；没有写入不完整样本",
        );
    } finally {
      if (id === requestId) loading.set(false);
    }
  }
  async function loadRanks(girl: boolean, page: number, kind: Chart = chart()) {
    if (fan() || !Number.isInteger(page) || page < 1 || page > 5) return;
    if (mode() === "off") return readHistory(kind, girl);
    const code = sourceCode();
    combined.set(false);
    reset(kind === chart() && girl === female(), girl === female());
    chart.set(kind);
    female.set(girl);
    schedule.view(historyFile());
    rankPage.set(page);
    rankTitle.set(sourceName() + " · 第 " + page + " 页");
    const id = ++requestId;
    loading.set(true);
    ranks.set("正在读取");
    const path = historyPath(page);
    try {
      const result = await (code
        ? qidian!(code, page)
        : qimao(girl, page, kind));
      if (id !== requestId) return;
      let prior: RankingRow[] = [];
      if (dataDir)
        try {
          const rows = JSON.parse(await disk.readText(path));
          validateRows(rows);
          prior = rows;
        } catch {}
      if (id !== requestId) return;
      validateRows(result);
      day.set(dayKey(new Date()));
      previous.set(prior);
      fetchedCovers.set(rememberCovers(result));
      currentRows.set(result);
      ranks.set(summarize(result, prior));
      if (dataDir)
        try {
          await atomic(path, JSON.stringify(result));
        } catch {
          if (id === requestId) notice.set("本次记录未缓存");
        }
    } catch {
      if (id === requestId)
        ranks.set(
          code
            ? "起点未返回可读取的公开榜单，可导入已保存的榜单网页。"
            : "七猫读取失败，请重试",
        );
    } finally {
      if (id === requestId) loading.set(false);
    }
  }

  const homeFilter = () =>
    rankHomeFilter(sourceCode(), chart(), female(), category());
  const pinned = computed(() => sameRankHome(schedule.home(), homeFilter()));
  async function toggleHome() {
    const cancel = pinned();
    try {
      if (await schedule.saveHome(cancel ? null : homeFilter()))
        notice.set(cancel ? "已取消首页风向" : "已设为首页风向");
    } catch {
      notice.set(cancel ? "取消首页风向失败" : "保存首页风向失败");
    }
  }
  const transfer = rankTransfer(
    disk,
    async () => {
      await modeReady;
      await modeWrite;
      await schedule.drain();
      if (loading() || agentReading || schedule.running())
        throw Error("榜单正在更新");
    },
    (value) => {
      requestId++;
      reset();
      ranks.set("");
      mode.set(value);
      void schedule.loadHome();
    },
  );
  return {
    transfer,
    pinned,
    toggleHome,
    savingHome: schedule.savingHome,
    autoStatus: schedule.status,
    fan,
    all,
    latest,
    loadAll,
    feedbackContext: () =>
      rankFeedback({
        ...scope(),
        query: query() || searchInput(),
        day: day(),
        compareDay: compareDay(),
      }),
    hasFanqie: !!fanqie,
    qi,
    hasQidian: !!qidian,
    metric,
    external,
    previewFile,
    importFile,
    loading,
    stop,
    sourceName,
    setMode,
    mode,
    modeReady,
    reserveRefresh,
    activate,
    openFor,
    chooseSource,
    day,
    compareDay,
    samples,
    previous,
    exportStatus,
    exporting,
    readHistory,
    chooseDay,
    rows,
    filtered,
    filter,
    searchInput,
    submitSearch,
    clearSearch,
    query,
    category,
    selected,
    cover,
    fetchedCovers,
    bookTarget,
    openBook,
    compare,
    removeCompare,
    comparisons,
    categories,
    analysisSources,
    analysisSubtitle: () => rankSubtitle(scope(), day()),
    trends,
    days,
    detail,
    pageCount,
    visible,
    listPage,
    paginate,
    notice,
    collect,
    combined,
    ranks,
    rankTitle,
    rankPage,
    female,
    chart,
    currentRows,
    preview,
    canExport: !!(disk.saveRankCsv || dataDir),
    consume,
    prepare: () => preview.set(brief()),
    exportRanks,
    loadRanks,
  };
}
