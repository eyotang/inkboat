import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
import {
  exportArchive,
  pack,
  unpack,
  importArchive,
} from "../../src/exchange/archive";
import { rankFile } from "../../src/exchange/rankArchive";
const root = "/合成测试/",
  fan = root + "rank-fanqie-1_2_1014.json",
  qi = root + "rank-qidian-qd23-0.json",
  cat = root + "rank-1-0-0.json";
const opts = { width: 1512, height: 1000, platform: "macos" as const };
const today = "2026-01-05",
  yesterday = "2026-01-04";
const local = JSON.stringify([
  {
    day: today,
    rows: [
      {
        id: "21",
        title: "本地榜首",
        author: "阿水",
        category: "都市高武",
        value: "7万",
      },
    ],
  },
]);
function snapshot(id: number, day: string, title: string, rankNo = 1) {
  return {
    key: "snap:" + id + ":" + day,
    value: {
      sourceId: id,
      statDate: day,
      fetchedAt: 1767561600000,
      items: [
        {
          bookTitle: title,
          bookId: "92",
          authorName: "江云",
          rankNo,
          metricValue: 30000,
          metricText: "3万",
          categoryName: "都市高武",
        },
      ],
    },
  };
}
function fixture() {
  const p = unpack(exportArchive(initial()));
  p.files[rankFile] = new TextEncoder().encode(
    JSON.stringify({
      db: "ew-local-rank",
      store: "kv",
      keyPath: null,
      records: [
        {
          key: "settings",
          value: {
            mode: "off",
            viewedSourceIds: [1, 23, 25],
            lastAutoDate: today,
            lastAutoSummary: "今日自动抓取 3 个榜单",
            homePreference: {
              siteCode: "fanqie",
              rankType: "reading",
              gender: "male",
              categoryCode: "1_2_1014",
              categoryName: "都市高武",
              sourceId: 1,
            },
          },
        },
        snapshot(1, today, "渡口飞灯"),
        snapshot(1, yesterday, "渡口飞灯", 4),
        snapshot(23, today, "秋山"),
        snapshot(25, today, "云迹"),
      ],
    }),
  );
  return pack(p);
}
async function restore(merge = false, failure = "") {
  const raw = JSON.stringify(initial());
  const a = await open("../CenterSyncHarness.tsx", {
    ...opts,
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      "fixture-safety": JSON.stringify([...fixture()]),
      [fan]: local,
      "ranks.mode.v1": "manual",
      "ranks.settings.v1": JSON.stringify({
        viewedSourceIds: [25],
        lastAutoDate: yesterday,
      }),
      "fixture-rank-fail": failure,
    },
  });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.press("id:settings-sync");
  await a.press("一键恢复");
  await a.press("id:sync-choose-archive");
  await a.waitUntil(() => a.texts().some((t) => t.includes("榜单历史 4 份")));
  expect(a.storage()[fan]).toBe(local);
  if (merge) await a.press("合并到现有数据");
  await a.press("开始恢复");
  if (!merge) await a.press("确认完整覆盖");
  return a;
}
test("覆盖三站快照，安全包保留旧榜，离线重开查看跨日分析", async () => {
  const a = await restore();
  await a.waitFor("恢复榜单历史 4 份。");
  const s = a.storage();
  expect(s["ranks.mode.v1"]).toBe("off");
  expect(JSON.parse(s[qi])[0].rows[0].title).toBe("秋山");
  expect(JSON.parse(s[cat])[0].rows[0].title).toBe("云迹");
  const before = importArchive(
    new Uint8Array(JSON.parse(s["probe.safety-data"])),
    "原榜",
  );
  expect(before.ranks?.histories.get(1)?.[0].rows[0].title).toBe("本地榜首");
  const b = await open("./RankProbe.tsx", {
    ...opts,
    clock: { time: new Date(today + "T12:00:00") },
    storage: {
      "qa/rank-fanqie-1_2_1014.json": s[fan],
      "ranks.mode.v1": s["ranks.mode.v1"],
      "ranks.settings.v1": s["ranks.settings.v1"],
    },
  });
  await b.waitFor("尚未写入");
  await b.press("榜单风向");
  await b.waitFor("共 1 本作品");
  await b.press("都市高武");
  await b.waitFor("渡口飞灯");
  await b.waitFor("取消首页风向");
  await b.press("自动");
  await b.waitFor("今日自动抓取 3 个榜单");
  expect(b.requests().length).toBe(0);
  expect(before.ranks?.settings?.lastAutoDate).toBe(yesterday);
  await b.press("数据分析");
  await b.waitFor("都市高武 · 共 2 次");
  await b.press(yesterday);
  await b.waitFor(yesterday + " / 上期");
});
test("合并同日同榜保留本地、补齐昨日与其他来源", async () => {
  const a = await restore(true);
  await a.waitFor("新增榜单历史 3 份。");
  await a.waitFor("保留本机同日同榜记录 1 份。");
  expect(a.storage()["ranks.mode.v1"]).toBe("manual");
  expect(JSON.parse(a.storage()["ranks.settings.v1"]).lastAutoDate).toBe(
    yesterday,
  );
  const rows = JSON.parse(a.storage()[fan]);
  expect(rows[0].rows[0].title).toBe("本地榜首");
  expect(rows[1].rows[0].sourceRank).toBe(4);
});
test("第三个来源落盘后报错，回退前两个文件且清除新增缓存", async () => {
  const a = await restore(false, cat);
  await a.waitFor("榜单未完整恢复，请核对本机历史。");
  const s = a.storage();
  expect(s[fan]).toBe(local);
  expect(!!s[qi]).toBe(false);
  expect(!!s[cat]).toBe(false);
  expect(s["ranks.mode.v1"]).toBe("manual");
});
