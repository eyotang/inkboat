import { mount, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Window } from "nsh/desktop";
import { desktop } from "../src/platform/desktop";
import { createRemote } from "../src/state/remote";
import { createSession } from "../src/state/session";
import { createRecords } from "../src/state/records";
import { createModelProfiles } from "../src/state/modelProfiles";
import { createImageModels } from "../src/state/imageModels";
import { RequestReview } from "../src/overlays/RequestReview";
import { networkServices } from "../src/services/network";
import { type ModelProfile } from "../src/core/modelProfiles";
const profile: ModelProfile = {
  code: "[远程:deepseek] sample",
  name: "合成模型",
  parameters: {
    context: 64000,
    output: 1024,
    temperature: 0,
    think: false,
    extraParams: '{"top_k":12,"seed":0}',
  },
  wait: 120,
  enabled: true,
};
function Harness() {
  let failed = false;
  const storage = desktop.storage;
  const disk = {
    ...desktop,
    dataDir: null,
    storage: {
      ...storage,
      getItem: async (key: string) => {
        if (key === "model.local.profiles.v1" && failed)
          throw Error("模拟本机存储不可用");
        return storage.getItem(key);
      },
      setItem: async (k: string, v: string) => storage.setItem(k, v),
      removeItem: async (k: string) => storage.removeItem(k),
    },
  };
  const session = createSession(disk),
    remote = createRemote();
  const records = createRecords(disk, session, {
    ...networkServices(),
    sound: { play() {}, async set() {} },
  });
  const profiles = createModelProfiles(
    disk,
    records.services,
    remote.authorize,
  );
  const images = createImageModels(disk, profiles.services);
  const m = () => profiles.find(profile.code);
  const activity = signal(""),
    details = signal("");
  const secret = "synthetic-temporary";
  const active = signal<AbortController | undefined>(undefined);
  const option = (name: string, run: () => void) => (
    <Button class="h-8 px-2 rounded bg-[#eeeeee]" onPress={run}>
      <Text>{name}</Text>
    </Button>
  );
  async function test(temporary: boolean) {
    const abort = new AbortController();
    active.set(abort);
    details.set("");
    const result = await profiles.test(
      m() || profile,
      abort.signal,
      temporary ? secret : undefined,
    );
    active.set(undefined);
    details.set(result ? JSON.stringify(result) : "测试停止");
  }
  async function retrieve(image: boolean) {
    activity.set("");
    const signal = new AbortController().signal;
    try {
      const names = image
        ? await images.retrieve!("[远程:openai] models", signal, secret)
        : await profiles.retrieve("[远程:deepseek] ", signal, secret);
      activity.set("列表 " + names.join("、"));
    } catch {
      activity.set("列表取消或失败");
    }
  }
  return (
    <View class="flex-1">
      <Text>
        {profiles.loading() ? "读取中" : "列表 " + profiles.list().length}
      </Text>
      <Text>{profiles.locked() ? "已锁定" : "可修改"}</Text>
      <Text>{profiles.message()}</Text>
      <Text>{profiles.result()}</Text>
      <Text>{profiles.status(m() || profile)}</Text>
      <Text>{details()}</Text>
      <Text>{activity()}</Text>
      <Text>{"记住 " + remote.remembered().length}</Text>
      <Text>
        {"调用输出 " +
          records
            .rows()
            .map((r) => records.preview(r)?.output || "—")
            .join("/")}
      </Text>
      <View class="flex-row flex-wrap gap-2">
        {option("新增", () => void profiles.save(profile))}
        {option("切换状态", () => {
          const row = m();
          if (row) void profiles.save({ ...row, enabled: !row.enabled }, row);
        })}
        {option("删除", () => void profiles.save(null, m()))}
        {option("读取失败", () => {
          failed = true;
          void profiles.reload();
        })}
        {option("重新读取", () => {
          failed = false;
          void profiles.reload();
        })}
        {option("临时测试", () => void test(true))}
        {option("测试", () => void test(false))}
        {option("记住", () =>
          remote.remember(profile.code, "synthetic-window"),
        )}
        {option("忘记", () => remote.forget(profile.code))}
        {option("文字列表", () => void retrieve(false))}
        {option("图片列表", () => void retrieve(true))}
        {option(
          "执行",
          () =>
            void profiles.services
              .runLocal(profile.code, "合成任务", "自定义", {
                authorize: async () => "unauthorized",
              })
              .then(
                () => activity.set("任务完成"),
                () => activity.set("任务拒绝"),
              ),
        )}
      </View>
      {remote.pending() ? <RequestReview review={remote.pending()!} /> : null}
      {active() ? (
        <Button
          class="absolute h-8 top-1 left-1"
          testID="abort-probe"
          onPress={() => active()?.abort()}
        >
          <Text>中断</Text>
        </Button>
      ) : null}
    </View>
  );
}
mount(() => <Window id="main">{Harness}</Window>);
