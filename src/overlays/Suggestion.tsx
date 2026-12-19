import { View, Text, cleanup, keymap, Scroll } from "nsh";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
export function Suggestion(p: { app: ApplicationState }) {
  const s = p.app.suggestion;
  cleanup(
    keymap.bind(
      { tab: s.accept, escape: s.discard },
      { when: "always", overFocused: true },
    ),
  );
  return (
    <View class="gap-1">
      <Scroll class="h-24">
        <Text class="text-[#548780]">{s.text()}</Text>
      </Scroll>
      <View class="flex-row gap-3">
        <Action label="Tab 采纳续写" run={s.accept} />
        <Action label="放弃续写" run={s.discard} />
      </View>
    </View>
  );
}
