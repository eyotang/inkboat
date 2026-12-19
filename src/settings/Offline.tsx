import { signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import { Field } from "../ui/Field";
import { bundledVersion, compareRelease } from "../core/release";
import { help } from "../core/weixin";
import type { ApplicationState } from "../state/application";
import { createRehearsal } from "../state/weixin";
export function Updates() {
  const raw = signal(""),
    result = signal("");
  return (
    <View class="gap-2">
      <Text class="dark:text-white">
        当前版本 {bundledVersion} · 离线检查更新
      </Text>
      <Text class="dark:text-white">
        粘贴本地版本清单，只比较版本号。未核验来源或签名，不下载、不安装。
      </Text>
      <Input
        testID="releaseJson"
        multiline
        class="h-24 dark:text-white"
        value={raw()}
        onChange={(e) => {
          raw.set(e.value);
          result.set("");
        }}
      />
      <Action label="比较版本" run={() => result.set(compareRelease(raw()))} />
      <Text class="dark:text-white">{result()}</Text>
    </View>
  );
}
export function Bot(p: { app: ApplicationState }) {
  const m = createRehearsal(p.app.session);
  return (
    <View class="gap-2">
      <Text class="dark:text-white">微信机器人 · 离线预演</Text>
      <Text class="dark:text-white">
        未连接微信，不收发消息，不修改作品。仅显示本次面板最近 50 条预演记录。
      </Text>
      <Text class="dark:text-white">
        本机对话模型 · {p.app.models.scenes.chat.resolve() || "未选择"}
        （不会调用）
      </Text>
      <Text class="dark:text-white">{help}</Text>
      <Field
        testID="botCommand"
        value={m.input()}
        placeholder="输入命令，无需验证码"
        change={(s) => m.input.set(s)}
      />
      <Action label="本地预演" run={m.run} />
      <Field
        testID="botQuery"
        value={m.query()}
        placeholder="筛选预演记录"
        change={(s) => m.query.set(s)}
      />
      <Action
        label={m.confirm() ? "确认清空预演记录" : "清空预演记录"}
        run={m.clear}
      />
      {m.confirm() ? (
        <Action label="取消清空" run={() => m.confirm.set(false)} />
      ) : null}
      {m.visible().map((row) => (
        <View>
          <Text class="dark:text-white">
            对话 {row.number} · {row.label}
          </Text>
          <Text class="dark:text-white">{row.output}</Text>
        </View>
      ))}
    </View>
  );
}
export function Offline(p: { app: ApplicationState }) {
  const panel = signal("");
  return (
    <View class="gap-2">
      {["检查更新", "微信机器人"].map((label) => (
        <Action
          label={panel() === label ? "收起" + label : label}
          run={() => panel.set(panel() === label ? "" : label)}
        />
      ))}
      {panel() === "检查更新" ? (
        <Updates />
      ) : panel() === "微信机器人" ? (
        <Bot app={p.app} />
      ) : null}
    </View>
  );
}
