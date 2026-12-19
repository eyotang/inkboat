import { View, Text } from "nsh";
import { Action } from "../ui/Action";
import { voices, rates } from "../core/reading";
import type { ApplicationState } from "../state/application";
export function Listening(p: { app: ApplicationState }) {
  const r = p.app.reading,
    prefs = p.app.desk.prefs;
  return (
    <View class="gap-2">
      <Text class="dark:text-[#faf7ef]">
        听书 · macOS 本地语音 · {prefs().voice} · {prefs().rate}
      </Text>
      <View class="flex-row flex-wrap gap-2">
        {voices.map((v, i) => (
          <Action
            label={["普通话", "粤语", "台湾中文", "英语"][i]}
            run={() => r.voice(v)}
          />
        ))}
      </View>
      <View class="flex-row flex-wrap gap-2">
        {rates.map((n) => (
          <Action label={"语速 " + n} run={() => r.rate(n)} />
        ))}
      </View>
      {r.playing() ? (
        <Action label={"暂停并记住本段 · " + r.position()} run={r.pause} />
      ) : (
        <View class="flex-row gap-2">
          <Action label="从头朗读本章" run={() => r.play(false)} />
          <Action label="从上次暂停处继续" run={() => r.play(true)} />
        </View>
      )}
      <Text class="dark:text-[#faf7ef]">{r.message()}</Text>
    </View>
  );
}
