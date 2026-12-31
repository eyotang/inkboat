import { signal, View, Text } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
// Native selection and Copy keep clipboard access under the writer's control.
export function RescueCopy(p: { label: string; raw: () => string }) {
  const raw = signal("");
  return (
    <View>
      <Action label={p.label} run={() => raw.set(p.raw())} />
      {raw() ? <RescueSnapshot value={raw()} /> : null}
    </View>
  );
}

export function RescueSnapshot(p: { value: string }) {
  return (
    <View>
      <Text class="text-[#282621] bg-white">
        快照已展开，请在下框全选复制到安全位置并核对。重新点击可刷新。
      </Text>
      <Input
        testID="rescue"
        autoFocus
        readonly
        multiline
        class="h-20 text-[#282621] bg-white"
        value={p.value}
      />
    </View>
  );
}
