import { open, expect, test } from "nsh/test";
import { initial } from "../../src/core/library";
import { newInspiration } from "../../src/core/inspiration";
import { wave } from "../../src/core/wave";
import { mediaURL } from "../../src/core/sparkMedia";
import { digest } from "../../src/exchange/archive";

async function view(scenario = "silent") {
  const bytes = wave(0.1, (t) => 0.1 * Math.sin(440 * t));
  const media = { type: "语音" as const, id: digest(bytes) };
  const data = initial();
  for (const text of ["相同附件甲", "相同附件乙"])
    data.books[0].cards.push({ ...newInspiration(text), sparkMedia: media });
  const raw = JSON.stringify(data);
  const a = await open("./VoiceHarness.tsx", {
    platform: "linux",
    width: 530,
    height: 670,
    clock: {},
    network: {},
    storage: {
      scenario,
      "library.v1": raw,
      "library.v1.backup": raw,
      ["spark." + media.id]: mediaURL("语音", bytes),
    },
  });
  await a.waitFor("已保存");
  await a.press("灵感素材");
  await a.waitFor("播放语音");
  return a;
}
const first = "id:inspirationCard0 >> ",
  second = "id:inspirationCard1 >> ";
test("实际缺少自动输出组件时显示补齐建议，不被检查工具的多项缺失覆盖", async () => {
  const a = await view("sink");
  await a.press(first + "播放语音");
  await a.wait(180);
  const text = a.texts().join("");
  expect(text.includes("缺少自动音频输出组件")).toBe(true);
  expect(text.includes("gst-plugins-good")).toBe(true);
  expect(text.includes("wavparse")).toBe(false);
  expect(a.shows(first + "播放语音")).toBe(true);
});
test("无进度按启动时限反馈，失败后可重试，不依赖检查器发现解码器", async () => {
  const a = await view("retry");
  await a.press(first + "播放语音");
  await a.wait(120);
  let elapsed = 120;
  while (elapsed < 63000 && !a.texts().join("").includes("gst-plugins-good")) {
    await a.clock!.fastForward(250);
    await a.wait(5);
    elapsed += 255;
  }
  console.log(
    "silent simulated ms",
    elapsed,
    "diagnostic",
    a.texts().filter((t) => t.includes("gst-plugins-good")),
  );
  expect(elapsed < 7000).toBe(true);
  expect(a.texts().join("").includes("启动超时")).toBe(true);
  await a.press(first + "播放语音");
  await a.wait(100);
  await a.wait(2400);
  await a.wait(100);
  expect(a.shows(first + "播放语音")).toBe(true);
  expect(a.requests().length).toBe(0);
});
test("启动即可取消，同一附件只绑定当前卡片，换卡立即转播且不报旧错误", async () => {
  const a = await view();
  await a.press(first + "播放语音");
  await a.wait(80);
  expect(a.shows(first + "停止播放")).toBe(true);
  expect(a.shows(second + "播放语音")).toBe(true);
  expect(a.texts().join("").includes("正在启动")).toBe(true);
  await a.press(second + "播放语音");
  await a.wait(80);
  expect(a.shows(first + "播放语音")).toBe(true);
  expect(a.shows(second + "停止播放")).toBe(true);
  await a.press(second + "停止播放");
  await a.clock!.fastForward(68000);
  expect(a.texts().join("").includes("gst-plugins-good")).toBe(false);
  expect(a.shows("停止播放")).toBe(false);
});
test("持续进度超过三分钟仍在播放，长音频自然结束", async () => {
  const a = await view("long");
  await a.press(first + "播放语音");
  await a.wait(120);
  for (let i = 0; i < 190; i++) await a.clock!.fastForward(1000);
  expect(a.shows(first + "停止播放")).toBe(true);
  expect(a.texts().join("").includes("正在播放")).toBe(true);
  await a.wait(16000);
  await a.wait(50);
  expect(a.shows("停止播放")).toBe(false);
  expect(a.texts().join("").includes("失败")).toBe(false);
});
test("诊断工具没有响应时及时给出启动失败提示", async () => {
  const a = await view("probe");
  await a.press(first + "播放语音");
  await a.wait(120);
  await a.clock!.fastForward(5100);
  await a.wait(120);
  await a.clock!.fastForward(1800);
  await a.wait(120);
  expect(a.texts().join("").includes("启动超时")).toBe(true);
  expect(a.texts().join("").includes("未检测到")).toBe(false);
  expect(a.shows("停止播放")).toBe(false);
});
