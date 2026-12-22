import { cleanup, mount, signal, View, Text } from "nsh";
import { Window } from "nsh/desktop";
import { Button } from "nsh/base";
import { createSession } from "../src/state/session";
import { createWorkflow } from "../src/state/workflow";
import { desktop } from "../src/platform/desktop";
import type { Run } from "../src/core/writing";
import { blankLedger } from "../src/core/storyLedger";

function Harness() {
  const session = createSession({ ...desktop, dataDir: null });
  const mode = signal(true),
    phase = signal("静止"),
    immediate = signal("");
  const waits: (() => void)[] = [];
  let count = 0;
  function hold(name: string, output: string) {
    phase.set(name + "#" + ++count);
    return new Promise<Run>((resolve) => {
      // Let aborted requests return after a different writer takes ownership.
      waits.push(() =>
        resolve({
          output,
          model: "local",
          task: "自定义",
          inputTokens: 1,
          outputTokens: 1,
          time: Date.now(),
          applied: false,
        }),
      );
    });
  }
  const w = createWorkflow(
    session,
    {
      qimao: async () => [],
      sound: { play() {}, set: async () => {} },
      async streamLocal(_model, _prompt, chunk) {
        chunk("半章在此。");
        return hold("正文", "旧港。");
      },
      async runLocal(_model, _prompt, _task, options) {
        const scene = options?.workflowScene;
        if (scene === "建书·章纲规划")
          return hold(
            "规划",
            JSON.stringify({
              chapters: [{ title: "后来者", summary: "偷渡" }],
            }),
          );
        if (scene === "建书·章节细纲")
          return hold(
            "细纲",
            JSON.stringify({ beats: ["船靠岸", "他转身", "眺望远处"] }),
          );
        if (scene === "建书·剧情调整")
          return hold(
            "剧情",
            JSON.stringify({ title: "潮来", summary: "海水倒灌" }),
          );
        if (scene === "建书·故事状态")
          return hold(
            "整理",
            JSON.stringify({
              ...blankLedger(),
              summary: "渡船归港",
              quote: "旧港",
            }),
          );
        throw Error("非预期请求 " + scene);
      },
    },
    () => "local",
    () => true,
    () => false,
  );
  cleanup(w.bindMode(mode));
  void session.load();
  function state() {
    const bit = (flag: boolean) => (flag ? "锁" : "开");
    return [
      w.task()?.status ?? "新书",
      "目录" + bit(w.structureLocked()),
      "正文" + bit(w.contentLocked()),
      "动作" + bit(w.actionLocked()),
    ].join(" ");
  }
  function source() {
    const first = session.data().books[0];
    return (
      "首书正文 " +
      first.chapters
        .map((c) => (w.contentLocked(c, first) ? "锁" : "开"))
        .join(" ")
    );
  }
  const buttons: Record<string, () => void> = {
    开始: () => w.start(),
    暂停: () => w.pause(),
    继续: () => w.resume(),
    停止: () => w.cancel(),
    通过: () => w.review("accept"),
    单章换剧情: () => w.rewrite("plot", "靠岸"),
    放行: () => waits.shift()?.(),
    切书: () =>
      session.edit(() => {
        session.data().index = 1 - session.data().index;
      }),
    末章: () =>
      session.edit(() => {
        session.b().index = session.b().chapters.length - 1;
      }),
    首章: () =>
      session.edit(() => {
        session.b().index = 0;
      }),
    普通: () => mode.set(false),
    工作流: () => mode.set(true),
  };
  return (
    <View class="flex-1 p-4 gap-3">
      <Text>{session.status()}</Text>
      <Text>{phase()}</Text>
      <Text>{"当前 " + state()}</Text>
      <Text>{source()}</Text>
      <Text>{immediate()}</Text>
      <View class="flex-row flex-wrap gap-2">
        {Object.entries(buttons).map(([label, run]) => (
          <Button
            class="w-24 h-8"
            onPress={() => {
              run();
              immediate.set("即时 " + state());
            }}
          >
            <Text>{label}</Text>
          </Button>
        ))}
      </View>
    </View>
  );
}
mount(() => <Window id="main">{Harness}</Window>);
