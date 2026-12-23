import { open, test, expect } from "nsh/test";
import { initial, chapter } from "../../src/core/library";
import { exportArchive, pack, unpack } from "../../src/exchange/archive";
const recent = "listening.lastBook.v1",
  controls = "listening.controls.v1",
  audio = "listening.voices.v1",
  main = "/合成测试/inkboat-library.json";
function fixture() {
  const data = initial(),
    b = data.books[0];
  b.name = "落潮以后";
  b.chapters[0].body = "昨日。";
  b.chapters.push({ ...chapter(2), body: "起风。下雨了。" });
  const p = unpack(exportArchive(data)),
    id = String(p.lib.books[0].id);
  delete p.files["local-storage.json"];
  p.settings["ew-listening-last-book"] = id;
  p.settings["ew-speech-profiles"] = JSON.stringify({
    version: 1,
    profiles: [
      {
        provider: "openai",
        id: "speech-openai",
        voice: "nova",
        name: "远海",
        apiKey: "source-only",
      },
    ],
  });
  p.settings["ew-listening-settings"] = JSON.stringify({
    engine: "cloud",
    cloudProfileId: "speech-openai",
    voiceName: "Meijia",
    rate: 1.25,
    pitch: 0.75,
    volume: 0.3,
    sleepTimerDefault: "30",
    chapterGapMs: 2000,
    readChapterTitle: false,
    autoNextChapter: false,
  });
  p.settings["ew-listening-positions"] = JSON.stringify({
    [id]: {
      bookId: id,
      chapterId: p.lib.chapters[1].id,
      snippet: "下雨了。",
      updatedAt: Date.now(),
    },
  });
  p.settings["ew-listening-finished-chapters"] = JSON.stringify({
    [id]: [p.lib.chapters[0].id],
  });
  return pack(p);
}
async function stage(fault = false) {
  const d = initial();
  d.books[0].name = "落潮以后";
  d.books[0].chapters[0].body = "昨日。";
  const raw = JSON.stringify(d);
  const a = await open("../CenterSyncHarness.tsx", {
    platform: "macos",
    width: 1512,
    height: 1250,
    network: {},
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      "fixture-safety": JSON.stringify([...fixture()]),
      "font.commitFail": fault ? "1" : "",
      [recent]: JSON.stringify({
        book: 1,
        created: 0,
        index: 0,
        body: false,
        chapter: "",
        prior: [],
      }),
      [controls]: JSON.stringify({
        gap: 0,
        continuous: true,
        title: true,
        sleepDefault: "15 分钟",
      }),
      [audio]: JSON.stringify({
        profiles: [
          {
            id: "openai",
            name: "本机",
            provider: "openai",
            model: "tts-1",
            voice: "onyx",
            format: "mp3",
          },
        ],
        activeId: "openai",
        pitch: 1.5,
        volume: 0.9,
        cache: false,
      }),
    },
  });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.press("id:settings-sync");
  await a.press("一键恢复");
  await a.press("id:sync-choose-archive");
  await a.waitUntil(() => a.texts().some((t) => t.includes("听书记录 1 本")));
  expect(JSON.parse(a.storage()[recent]).book).toBe(1);
  expect(JSON.parse(a.storage()[audio]).pitch).toBe(1.5);
  return a;
}
for (const merge of [false, true])
  test(
    "听书进度按新书号恢复，设置与写作章互不干扰 · " +
      (merge ? "同名合并" : "覆盖和快照回退"),
    async () => {
      const a = await stage();
      if (merge) await a.press("合并到现有数据");
      await a.press("开始恢复");
      if (!merge) await a.press("确认完整覆盖");
      await a.waitFor("恢复听书记录 1 本。");
      await a.press("id:sync-finish");
      await a.waitUntil(() => !a.shows("id:settings-sync"));
      const storage = a.storage(),
        lib = JSON.parse(storage[main]),
        visit = JSON.parse(storage[recent]);
      const b = lib.books[Number(merge)];
      expect(b.index).toBe(0);
      expect(b.chapters[1].listen).toBe(3);
      expect(b.chapters[0].listened).toBe(true);
      expect(b.chapters[0].listen).toBe(0);
      expect(JSON.parse(a.storage()["editor.preferences"]).rate).toBe(225);
      expect(JSON.parse(a.storage()["editor.preferences"]).voice).toBe(
        "Meijia",
      );
      expect((merge ? visit.prior[0] : visit).book).toBe(b.localBookId);
      expect((merge ? visit.prior[0] : visit).index).toBe(1);
      expect(JSON.parse(storage[controls]).sleepDefault).toBe("30 分钟");
      expect(JSON.parse(storage[audio]).pitch).toBe(0.75);
      const bank = JSON.parse(storage[audio]);
      expect(bank.enabled).toBe(true);
      expect(bank.activeId).toBe("speech-openai");
      expect(bank.profiles.length).toBe(1);
      expect(bank.profiles[0].voice).toBe(merge ? "onyx" : "nova");
      expect(storage[audio].includes("source-only")).toBe(false);
      if (merge) {
        expect(visit.book).toBe(1);
        expect(lib.books[0].chapters[0].listened).toBe(undefined);
      } else {
        await a.press("设置");
        await a.press("id:settings-sync");
        await a.press("恢复覆盖前快照");
        await a.press("完整覆盖");
        await a.press("确认完整覆盖");
        await a.waitFor("作品总数 1");
        await a.waitUntil(() => JSON.parse(a.storage()[audio]).pitch === 1.5);
        expect(JSON.parse(a.storage()[recent]).book).toBe(1);
        expect(JSON.parse(a.storage()[audio]).profiles[0].voice).toBe("onyx");
        expect(JSON.parse(a.storage()[audio]).enabled).toBe(false);
        expect(JSON.parse(a.storage()[controls]).sleepDefault).toBe("15 分钟");
        expect(JSON.parse(a.storage()["editor.preferences"]).rate).toBe(180);
      }
      expect(a.requests().length).toBe(0);
    },
  );
test("主库写入失败不替换最近听书和音量", async () => {
  const a = await stage(true);
  await a.press("开始恢复");
  await a.press("确认完整覆盖");
  await a.waitUntil(() => a.texts().some((t) => t.includes("恢复未提交")));
  expect(JSON.parse(a.storage()[recent]).book).toBe(1);
  expect(JSON.parse(a.storage()[audio]).volume).toBe(0.9);
  expect(JSON.parse(a.storage()[audio]).profiles[0].voice).toBe("onyx");
  expect(JSON.parse(a.storage()[controls]).gap).toBe(0);
});
