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
  const a = await open("./RouteProbe.tsx", {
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
const first = "id:inspirationCard0 >> ";
for (const mode of ["move", "park", "unknown", "removed", "end"]) {
  test("已存语音的同代路由提示与停止 " + mode, async () => {
    const a = await view(mode);
    await a.press(first + "播放语音");
    await a.wait(340);
    const empty = () => a.shows("当前无音频输出");
    expect(empty()).toBe(mode === "move" || mode === "park");
    expect(a.shows("停止播放")).toBe(mode !== "removed");
    await a.wait(mode === "park" ? 22000 : 810);
    expect(empty()).toBe(mode === "park");
    expect(a.texts().join("").includes("输出连接已中断")).toBe(mode === "removed");
    if (mode === "removed" || mode === "end") {
      expect(a.shows("停止播放")).toBe(false);
    } else {
      await a.press(first + "停止播放");
      expect(empty()).toBe(false);
      expect(a.shows("停止播放")).toBe(false);
    }
    expect(a.requests().length).toBe(0);
  });
}
