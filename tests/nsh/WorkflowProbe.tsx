import { mount, signal, View, Text } from "nsh";
import { Window } from "nsh/desktop";
import { Button } from "nsh/base";
import { desktop } from "../../src/platform/desktop";
import { createApplication } from "../../src/state/application";
import { blankLedger } from "../../src/core/storyLedger";
import { write } from "../../src/core/library";
import type { Run, Task } from "../../src/core/writing";

const story =
  "夜里旧港的警钟敲响，守灯人掀开门帘，望向正在靠岸的渡船。那封信藏在斗篷里，落款被雨水冲得几乎看不清。";
function fixture(model: string, output: string, task: Task = "自定义"): Run {
  return {
    model,
    output,
    task,
    inputTokens: 8,
    outputTokens: 5,
    time: Date.now(),
    applied: false,
  };
}
// This provider deliberately ignores cancellation. Each paused stream can be
// released after a new writer has taken ownership of the same chapter.
function Probe() {
  const mode = signal("正常"),
    calls = signal(0),
    events = signal<string[]>([]),
    held = signal(0);
  const releases: (() => void)[] = [];
  const app = createApplication(
    { ...desktop, dataDir: null },
    {
      qimao: async () => [],
      sound: { play() {}, set: async () => {} },
      async streamLocal(model, text, chunk) {
        const i = calls() + 1;
        calls.set(i);
        events.set([
          ...events(),
          model + "·" + (text.includes("已写部分") ? "续" : "新"),
        ]);
        if (text.includes("渡船归港")) events.set([...events(), "衔接"]);
        if (mode() === "停流" || mode() === "断网") {
          chunk("半章在此。");
          if (mode() === "断网") throw Error("模型断网");
          await new Promise<void>((resolve) => {
            releases.push(resolve);
            held.set(releases.length);
          });
        }
        const output = mode() === "短文" ? "旧港。" : story + i;
        chunk(output);
        return fixture(model, output, "正文");
      },
      async runLocal(model, input, task, options) {
        const scene = options?.workflowScene ?? "";
        events.set([...events(), scene]);
        const result = (x: unknown) => fixture(model, JSON.stringify(x), task);
        if (scene === "建书·章纲规划")
          return result({ chapters: [{ title: "后来者", summary: "偷渡" }] });
        if (scene === "建书·章节细纲")
          return result({
            beats: ["远处传来钟声", "推门出发"],
            endHook: "船来了",
          });
        if (scene === "建书·剧情调整") {
          if (mode() === "停流")
            await new Promise<void>((resolve) => {
              releases.push(resolve);
              held.set(releases.length);
            });
          return result({ title: "潮来", summary: "海水倒灌" });
        }
        if (scene === "建书·段落润色") return fixture(model, "暮色已深。");
        if (scene === "建书·故事状态")
          return result({
            ...blankLedger(),
            summary: "渡船归港",
            quote: "旧港",
          });
        if (scene === "建书·正文核对")
          return result({
            issues: [
              {
                severity: "high",
                type: "rule",
                text: "需要统一称谓",
                quote: "守灯人",
              },
            ],
          });
        if (scene === "建书·正文修订")
          return fixture(model, story.replace("守灯人", "掌灯人"));
        throw Error("意外的模型调用 " + scene);
      },
    },
  );
  const { workflow: w, session: s } = app;
  const polished = signal("");
  void s.load();
  const buttons: Record<string, () => void> = {
    启动: () => w.start(),
    暂停: () => w.pause(),
    恢复: () => w.resume(),
    停止: () => w.cancel(),
    编辑: () => s.edit(() => write(s.c(), "作者新稿。")),
    清空: () => s.edit(() => write(s.c(), "")),
    切书: () => app.manuscript.selectBook(1 - s.data().index),
    放行: () => {
      releases.shift()?.();
      held.set(releases.length);
    },
    接受: () => w.review("accept", "主角为掌灯人", true),
    换剧情: () => w.review("plot", "涨潮"),
    确认: () => w.confirmPlot(true),
    丢弃: () => w.confirmPlot(false),
    改稿: () => w.review("rewrite", "结尾留悬念"),
    单章: () => w.rewrite("rewrite", "保留地点"),
    单换: () => w.rewrite("plot", "换地点"),
    还原: () => w.discardRewrite(),
    润色: () => void w.polish("旧港。", "更细致").then((x) => polished.set(x)),
    采用: () =>
      polished.set(
        w.applyPolish("旧港。", polished()) ? "采用成功" : "采用失败",
      ),
    关窗: () => void app.closing.request(),
    改模型: () => w.setModel("second"),
    手动: () => app.queue.start(),
  };
  return (
    <View class="flex-1 p-2">
      <Text>{s.status()}</Text>
      <Text>{polished()}</Text>
      <Text>{s.b().name}</Text>
      <Text>{w.task()?.status ?? "没有任务"}</Text>
      <Text>{w.task()?.stage ?? "无阶段"}</Text>
      <Text>{w.task()?.errorMessage}</Text>
      <Text>{w.message()}</Text>
      <Text>挂起{held()}</Text>
      <Text>调用{calls()}</Text>
      <Text>模式{mode()}</Text>
      <Text>{events().join("/")}</Text>
      <Text>{events().includes("衔接") ? "读取前章故事状态" : "没有前章"}</Text>
      <Text>{w.preview().slice(0, 60)}</Text>
      <View class="flex-row flex-wrap gap-3">
        {["短文", "停流", "断网", "正常"].map((v) => (
          <Button class="h-8 w-16" onPress={() => mode.set(v)}>
            <Text>{v}</Text>
          </Button>
        ))}
        {Object.entries(buttons).map(([v, run]) => (
          <Button class="h-8 w-16" onPress={run}>
            <Text>{v}</Text>
          </Button>
        ))}
      </View>
    </View>
  );
}
mount(() => <Window id="main">{Probe}</Window>);
