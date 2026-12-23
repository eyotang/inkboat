import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
const native = "POST http://127.0.0.1:11434/api/generate";
const compat = "POST http://127.0.0.1:11434/v1/chat/completions";
const row = (id: number) => ({
  id: String(id),
  title: "夜船" + id,
  author: "作者" + id,
  category: "都市高武",
  value: "5万",
  metricText: "5万 人在读",
  intro: "不发送简介",
  chapter: "不发送章节",
});
const recent = Array.from({ length: 25 }, (_, i) => row(i + 1));
const source = "qa/rank-fanqie-1_2_1014.json";
const snapshots = JSON.stringify([
  { day: "2026-01-05", rows: recent },
  { day: "2026-01-04", rows: [recent[1], recent[0], ...recent.slice(2)] },
]);
const reply = {
  body: JSON.stringify({
    response: "  头部格局\n变化信号\n选题建议  ",
    done: true,
    prompt_eval_count: 19,
    eval_count: 8,
  }),
};
const settings = { "model.local.remembered": "fixture" };
async function launch(
  config: Record<string, string> = settings,
  network: Record<
    string,
    { body: string; delay?: number } | (() => { body: string; status?: number })
  > = {
    [native]: reply,
  },
  override = false,
) {
  const data = initial();
  data.books[0].name = "私人书名";
  data.books[0].chapters[0].body = "私人正文";
  if (override)
    data.promptEdits = { "rank-report.system": { text: "按样本列出变化" } };
  const raw = JSON.stringify(data);
  const a = await open("./RankProbe.tsx", {
    platform: "macos",
    width: 1410,
    height: 910,
    clock: { time: new Date("2026-01-05T12:00:00") },
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      [source]: snapshots,
      ...config,
    },
    network,
  });
  await a.waitFor("已保存");
  await a.press("榜单风向");
  await a.waitFor("共 25 本作品");
  await a.press("数据分析");
  await a.waitFor("id:tagPlot");
  return a;
}
test("直接解读当前页，统计与名次变化独立，收起后报告不写入作品", async () => {
  const a = await launch();
  await a.press("后 20 本");
  await a.waitFor("夜船25");
  await a.press("AI 解读");
  await a.waitFor("id:rankReportCard");
  await a.wait(200);
  expect(a.shows("头部格局\n变化信号\n选题建议")).toBe(true);
  expect(a.requests().length).toBe(1);
  const req = JSON.parse(a.requests()[0].body!);
  expect(req.system.includes("你是网文作者的榜单分析助理")).toBe(true);
  expect(
    req.prompt.startsWith(
      "【榜单】番茄小说网 · 阅读榜 · 男频 · 全部分类 · 2026-01-05\n\n【当前榜单】\n21. 夜船21 / 作者21 / 都市高武 / 在读 5万 人在读",
    ),
  ).toBe(true);
  expect(
    req.prompt.includes("【名次变化】\n夜船1 ↑1（现第1）\n夜船2 ↓1（现第2）"),
  ).toBe(true);
  expect(req.prompt.endsWith("【分类占比】\n都市高武 100%（25 本）")).toBe(
    true,
  );
  expect(
    /私人|不发送|作者20|下方 JSON|仅根据本次样本/.test(a.requests()[0].body!),
  ).toBe(false);
  const storage = a.storage();
  expect(storage["library.v1"].includes("变化信号")).toBe(false);
  const record = JSON.parse(storage["ai.invocations.v1"])[0];
  expect(record.task).toBe("榜单趋势解读");
  expect(record.bookId).toBe(0);
  expect(record.inputTokens).toBe(19);
  expect(storage["ai.invocations.v1"].includes("夜船")).toBe(false);
  await a.press("收起分析");
  await a.press("数据分析");
  await a.waitFor("id:rankReportCard");
  await a.press("id:rankReportClose");
  expect(a.shows("id:rankReportCard")).toBe(false);
});
test("起用首个已启用模型，自定义系统词生效，单分类筛选保留原名次和升降", async () => {
  const profiles = ["不可用", "[v1] enabled"].map((code, i) => ({
    code,
    name: code,
    enabled: i === 1,
    wait: 120,
    parameters: {},
  }));
  const a = await launch(
    { "model.local.profiles.v1": JSON.stringify(profiles) },
    {
      [compat]: {
        body: JSON.stringify({
          choices: [
            { finish_reason: "stop", message: { content: "已完成分析" } },
          ],
        }),
      },
    },
    true,
  );
  await a.press("都市高武 >> nth=0");
  await a.waitFor("番茄阅读榜 · 男频 · 都市高武");
  await a.type("id:rankSearch", "作者2");
  await a.press("搜索榜单");
  await a.waitFor("共 7 本作品");
  await a.waitFor("id:tagPlot");
  await a.press("AI 解读");
  await a.waitFor("已完成分析");
  const req = JSON.parse(a.requests()[0].body!);
  expect(req.model).toBe("enabled");
  expect(req.messages.length).toBe(2);
  expect(req.messages[0].content).toBe("按样本列出变化");
  expect(
    req.messages[1].content.includes(
      "2. 夜船2 / 作者2 / 都市高武 / 在读 5万 人在读 / 名次↓1",
    ),
  ).toBe(true);
  expect(
    req.messages[1].content.includes(
      "20. 夜船20 / 作者20 / 都市高武 / 在读 5万 人在读 / 名次持平",
    ),
  ).toBe(true);
  await a.press("清空搜索");
  expect(a.shows("id:rankReportCard")).toBe(false);
});
test("未选择模型、无榜单行时提示原因，不触发网络", async () => {
  const a = await launch({});
  await a.press("AI 解读");
  await a.waitFor("还没有可用模型：请先到「模型管理」添加并启用一个文本模型");
  await a.type("id:rankSearch", "找不到");
  await a.press("搜索榜单");
  await a.press("AI 解读");
  await a.waitFor("当前没有榜单数据，先抓取一次再解读");
  expect(a.requests().length).toBe(0);
});
test("进行中停止和换页丢弃迟到响应，不覆盖新报告", async () => {
  const a = await launch(settings, { [native]: { ...reply, delay: 1300 } });
  await a.press("AI 解读");
  await a.waitFor("停止解读");
  await a.wait(100);
  await a.press("停止解读");
  await a.waitFor("AI 解读");
  await a.press("AI 解读");
  await a.waitFor("停止解读");
  await a.wait(100);
  await a.press("后 20 本");
  await a.wait(1600);
  expect(a.shows("id:rankReportCard")).toBe(false);
  expect(a.shows("停止解读")).toBe(false);
  await a.press("AI 解读");
  await a.waitFor("id:rankReportCard");
  expect(a.requests().length).toBe(3);
});
test("云端先展示完整请求，取消不发送也不写入作品", async () => {
  const a = await launch(
    { "model.local.remembered": "[远程:deepseek] fixture" },
    {},
  );
  await a.press("AI 解读");
  await a.waitFor("核对云端请求 · DeepSeek");
  expect(a.requests().length).toBe(0);
  await a.press("取消请求");
  await a.waitFor("AI 解读");
  expect(a.shows("id:rankReportCard")).toBe(false);
  expect(a.requests().length).toBe(0);
});
test("空回复显示专用提示，服务异常不展示内部错误，重试成功", async () => {
  let attempt = 0;
  const a = await launch(settings, {
    [native]: () => {
      attempt++;
      if (attempt === 1)
        return { body: JSON.stringify({ done: true, response: "   " }) };
      if (attempt === 2) return { status: 503, body: "错误中的私人内容" };
      return reply;
    },
  });
  await a.press("AI 解读");
  await a.waitFor("AI 未返回解读内容");
  await a.press("AI 解读");
  await a.waitFor("AI 解读失败，请稍后重试");
  expect(a.shows("错误中的私人内容")).toBe(false);
  await a.press("AI 解读");
  await a.waitFor("id:rankReportCard");
  expect(a.shows("AI 解读失败，请稍后重试")).toBe(false);
  expect(a.requests().length).toBe(3);
});
