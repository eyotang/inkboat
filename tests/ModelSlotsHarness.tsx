import { mount, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Window } from "nsh/desktop";
import { desktop } from "../src/platform/desktop";
import { createApplication } from "../src/state/application";
import { initialImages, sdCode } from "../src/core/imageModels";
import { blankLedger } from "../src/core/storyLedger";
import type { Run } from "../src/core/writing";

const groups = [
  "text_assist",
  "workflow_book",
  "image_generation",
  "weixin",
  "background",
  "agent_planner",
  "agent_writer",
  "agent_critic",
  "agent_indexer",
];
const imageKey = "model.image.profiles.v1";
const firstImage = { name: "第一项", code: "[v1] paint", enabled: true };
const secondImage = { name: "第二项", code: "[v1] other", enabled: true };
const prose =
  "掌灯人提起一盏旧灯。远处潮水声渐涨，渡船靠岸了。他在桥头看见了一串脚印，却没看见回来的人。那人去了哪里？";
const output = (model: string, text: string): Run => ({
  model,
  task: "正文",
  output: text,
  inputTokens: 1,
  outputTokens: 2,
  applied: false,
  time: Date.now(),
});
function Probe() {
  let failAt = 0;
  const after = () => {
    if (failAt && !--failAt) throw Error("模拟写后失败");
  };
  const log = signal<string[]>([]);
  const app = createApplication(
    {
      ...desktop,
      dataDir: null,
      storage: {
        getItem: (k) => desktop.storage.getItem(k),
        setItem: async (k, v) => {
          await desktop.storage.setItem(k, v);
          if (k.startsWith("model.")) after();
        },
        removeItem: async (k) => {
          await desktop.storage.removeItem(k);
          if (k.startsWith("model.")) after();
        },
      },
    },
    {
      qimao: async () => [],
      sound: { play() {}, async set() {} },
      async runLocal(model, _input, _task, options) {
        log.set([...log(), options?.workflowScene + "=" + model]);
        const text =
          options?.workflowScene === "建书·故事状态"
            ? JSON.stringify({
                ...blankLedger(),
                summary: "抵港",
                quote: "渡船靠岸了。",
              })
            : JSON.stringify({ issues: [] });
        return output(model, text);
      },
      async streamLocal(model, _input, write, _signal, options) {
        log.set([...log(), options?.workflowScene + "=" + model]);
        write(prose);
        return output(model, prose);
      },
    },
  );
  const { models, imageModels: images, assistant, workflow } = app;
  const { profiles, slots } = models;
  const result = signal("");
  const actions: Record<string, () => Promise<boolean> | boolean> = {
    async 添加() {
      const row = {
        code: "beta",
        name: "第二项",
        enabled: true,
        wait: 120 as const,
        parameters: {},
      };
      return (
        (await profiles.save(row)) && (await slots.edited("text", row.code))
      );
    },
    手输() {
      assistant.model.set("manual");
      return true;
    },
    async 绑定() {
      for (const key of groups.filter((g) => g !== "image_generation"))
        if (!(await slots.set(key, "alpha"))) return false;
      return true;
    },
    规划: () => slots.set("agent_planner", "planner"),
    跟随: () => slots.set("agent_planner", ""),
    改名: () => slots.edited("text", "renamed", "alpha"),
    删除: () => slots.remove("text", "alpha"),
    改名失败: () => {
      failAt = 3;
      return slots.edited("text", "renamed", "alpha");
    },
    删除失败: () => {
      failAt = 4;
      return slots.remove("text", "alpha");
    },
    async 删后失败() {
      await desktop.storage.setItem(
        "model.local.profiles.v1",
        JSON.stringify(profiles.list().filter((p) => p.code !== "alpha")),
      );
      if (!(await profiles.reload())) return false;
      failAt = 2;
      return slots.remove("text", "alpha");
    },
    主表失败() {
      failAt = 9;
      return profiles.save(null, profiles.find("alpha"));
    },
    禁用失败() {
      const row = profiles.find("alpha")!;
      failAt = 3;
      return profiles.save({ ...row, enabled: false }, row);
    },
    更名失败() {
      const row = profiles.find("alpha")!;
      failAt = 5;
      return profiles.save({ ...row, code: "renamed" }, row);
    },
    主表改名() {
      const row = profiles.find("alpha")!;
      return profiles.save({ ...row, code: "renamed" }, row);
    },
    主表停用() {
      const row = profiles.find("renamed")!;
      return profiles.save({ ...row, enabled: false }, row);
    },
    主表删除: () => profiles.save(null, profiles.find("alpha")),
    async 异窗改动() {
      await desktop.storage.setItem("model.local.scene.background", "external");
      return slots.edited("text", "renamed", "alpha");
    },
    禁用项: () => slots.set("text_assist", "disabled"),
    async 生图() {
      return (
        (await images.update(firstImage, undefined, false)) &&
        (await images.update(secondImage, undefined, false))
      );
    },
    选后项: () => slots.set("image_generation", secondImage.code),
    图片跟随: () => slots.set("image_generation", ""),
    关闭首项: () =>
      images.update(
        { ...firstImage, enabled: false },
        images.find(firstImage.code),
      ),
    加入内建: () =>
      images.update(initialImages().profiles[0], images.find(sdCode), false),
    删除内建: () => images.update(null, images.find(sdCode)),
    async 损坏() {
      await desktop.storage.setItem(imageKey, "{");
      return images.reload();
    },
    async 修复() {
      await desktop.storage.setItem(imageKey, JSON.stringify(initialImages()));
      return images.reload();
    },
    开始() {
      workflow.start();
      return true;
    },
  };
  void app.session.load();
  return (
    <View class="flex-1 gap-2">
      <Text>{app.session.status()}</Text>
      <Text>{slots.busy() ? "处理中" : "准备完成"}</Text>
      <Text>
        {"当前=" +
          assistant.model() +
          "，工作流=" +
          models.scenes.plan.resolve() +
          "，正文=" +
          workflow.model()}
      </Text>
      <Text>
        {"图片=" +
          images
            .configured()
            .map((row) => row.code)
            .join(",") +
          "，内建=" +
          images.resolve(sdCode)}
      </Text>
      <Text>{images.message()}</Text>
      <Text>{slots.message()}</Text>
      <Text>{profiles.message()}</Text>
      <Text>{result()}</Text>
      <Text>{workflow.task()?.status ?? ""}</Text>
      <Text>{workflow.message()}</Text>
      {log().map((entry) => (
        <Text>{entry}</Text>
      ))}
      {groups.map((group) => (
        <Text>
          {group + "=" + slots.saved(group) + "|" + slots.resolve(group)}
        </Text>
      ))}
      <View class="flex-row flex-wrap">
        {Object.entries(actions).map(([label, invoke]) => (
          <Button
            class="w-28 h-8"
            onPress={async () => {
              result.set("");
              const ok = await invoke();
              result.set(label + ":" + ok);
            }}
          >
            <Text>{label}</Text>
          </Button>
        ))}
      </View>
    </View>
  );
}
mount(() => <Window id="main">{Probe}</Window>);
