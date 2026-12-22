import { Weixin } from "./Weixin";
import { Updates } from "./Updates";
export { Updates };
import { signal, Text, View } from "nsh";
import { Action } from "../ui/Action";
import { Field } from "../ui/Field";
import { help } from "../core/weixin";
import type { ApplicationState } from "../state/application";
import { createRehearsal } from "../state/weixin";
export function Bot(p: { app: ApplicationState }) {
  return (
    <View class="gap-2">
      <Weixin app={p.app} />
      <Rehearsal app={p.app} />
    </View>
  );
}
export function Rehearsal(p: { app: ApplicationState; settings?: boolean }) {
  const m = createRehearsal(p.app.session);
  return (
    <View class="gap-2">
      {p.settings ? null : (
        <Text class="dark:text-white font-bold mt-3">
          微信机器人 · 离线预演
        </Text>
      )}
      <Text class="dark:text-white">
        下方预演不收发消息，不修改作品。仅显示本次面板最近 50 条预演记录。
      </Text>
      <Text class="dark:text-white">
        对话模型 · {p.app.models.slots.resolve("weixin") || "未选择"}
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
        <Updates app={p.app} />
      ) : panel() === "微信机器人" ? (
        <Bot app={p.app} />
      ) : null}
    </View>
  );
}
