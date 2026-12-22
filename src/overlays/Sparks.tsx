import { isRemote } from "../core/providers";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
import { View, Text } from "nsh";
import { Input } from "nsh/base";
import { tagOf } from "../core/cards";
export function Sparks(p: { app: ApplicationState }) {
  const m = p.app.sparks,
    c = p.app.cards;
  return (
    <View class="gap-1">
      <View class="flex-row flex-wrap gap-2">
        <Action compact selected={!c.tag()} label="全部标签" run={() => c.tag.set("")} />
        {c.tags().map((t) => (
          <Action compact selected={c.tag() === t} label={"#" + t} run={() => c.tag.set(t)} />
        ))}
        <Action
          compact selected={c.sparkOpen()} label="每日推荐与速存"
          run={() => {
            m.reset();
            c.sparkOpen.set(!c.sparkOpen());
          }}
        />
      </View>
      {c.sparkOpen() && m.active() ? (
        <View class="gap-2">
          <Input
            testID="spark"
            multiline
            class="h-16 dark:text-white"
            placeholder="#标签 空格 灵感"
            value={m.draft()}
            onChange={(e) => m.draft.set(e.value)}
          />
          <Text class="dark:text-white">
            标签 · {tagOf(m.draft()) || "未分类"}
          </Text>
          <Action
            tone="primary" label="保存灵感"
            run={() => {
              m.save();
              c.tag.set("");
              c.query.set("");
            }}
          />
          <Action label="预览推荐输入" run={m.prepare} />
          {m.preview() ? (
            <View>
              <Text class="dark:text-white">{m.preview()}</Text>
              <Action tone="primary" label={isRemote(p.app.assistant.model())?"核对云端请求":"确认本机推荐"} run={m.generate} />
            </View>
          ) : null}
          {m.answer() ? (
            <View>
              <Text class="dark:text-white">{m.answer()}</Text>
              <Action label="采纳到灵感输入框" run={m.adopt} />
            </View>
          ) : null}
          <Text class="dark:text-white">{m.message()}</Text>
        </View>
      ) : null}
    </View>
  );
}
