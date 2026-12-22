import { CenterListening } from "./CenterListening";
import { CloudSpeech, SpeechLevel } from "./CloudSpeech";
import { View, Text, cleanup } from "nsh";
import { Action } from "../ui/Action";
import { voices, rates, intervals } from "../core/reading";
import type { ApplicationState } from "../state/application";
export function Listening(p: {
  app: ApplicationState;
  settingsOnly?: boolean;
  center?: boolean;
}) {
  const r = p.app.reading,
    prefs = p.app.desk.prefs,
    c = r.cloud;
  cleanup(() => {
    r.stopPreview();
    if (!p.settingsOnly) r.pause();
  });
  if (p.center) return <CenterListening app={p.app} />;
  return (
    <View class="gap-2">
      <View class="flex-row gap-2 flex-wrap">
        <Action
          compact
          label="系统朗读"
          selected={!c.enabled()}
          run={() => c.enable(false)}
        />
        <Action
          compact
          label="云端朗读"
          selected={c.enabled()}
          run={() => c.enable(true)}
        />
      </View>
      {c.enabled() ? (
        <View class="gap-2">
          <CloudSpeech app={p.app} />
          <SpeechLevel
            id="speechRate"
            title="语速"
            value={c.settings().speed}
            min={0.5}
            max={2}
            change={(speed) => r.adjust({ speed })}
          />
          {r.playing() ? (
            <Text class="text-sm dark:text-white">语速与音量从下一句生效</Text>
          ) : null}
        </View>
      ) : (
        <View class="gap-2">
          <Text class="dark:text-[#faf7ef]">
            听书 · macOS 本地语音 · {prefs().voice} · {prefs().rate}
          </Text>
          <View class="flex-row flex-wrap gap-2">
            {voices.map((v, i) => (
              <Action
                selected={prefs().voice === v}
                label={["普通话", "粤语", "台湾中文", "英语"][i]}
                run={() => r.voice(v)}
              />
            ))}
          </View>
          <View class="flex-row flex-wrap gap-2">
            {rates.map((n) => (
              <Action
                selected={prefs().rate === n}
                label={"语速 " + n}
                run={() => r.rate(n)}
              />
            ))}
          </View>
          <SpeechLevel
            id="speechPitch"
            title="音高"
            value={c.settings().pitch}
            min={0.5}
            max={2}
            change={(pitch) => r.adjust({ pitch })}
          />
          <View class="flex-row gap-2 flex-wrap">
            <Action
              compact
              label={r.previewing() ? "停止试听" : "试听"}
              disabled={r.playing()}
              run={() => void r.preview()}
            />
            <Action
              compact
              label="恢复默认音高"
              disabled={c.settings().pitch === 1}
              run={() => r.adjust({ pitch: 1 })}
            />
          </View>
        </View>
      )}
      <SpeechLevel
        id="speechVolume"
        title="音量"
        value={c.settings().volume}
        min={0}
        max={1}
        change={(volume) => r.adjust({ volume })}
      />
      {p.settingsOnly ? (
        <View class="gap-3 pt-2">
          <Text class="font-bold dark:text-[#faf7ef]">独立听书页</Text>
          <View class="flex-row flex-wrap gap-2">
            <Action
              label={
                r.options().continuous ? "关闭自动下一章" : "开启自动下一章"
              }
              selected={r.options().continuous}
              run={() => r.configure({ continuous: !r.options().continuous })}
            />
            <Action
              label={r.options().title ? "跳过章节标题" : "朗读章节标题"}
              selected={r.options().title}
              run={() => r.configure({ title: !r.options().title })}
            />
          </View>
          <Text class="text-sm dark:text-[#faf7ef]">章节间隔</Text>
          <View class="flex-row flex-wrap gap-2">
            {intervals.map((gap) => (
              <Action
                label={gap ? gap / 1000 + " 秒" : "立即"}
                selected={r.options().gap === gap}
                run={() => r.configure({ gap })}
              />
            ))}
          </View>
        </View>
      ) : r.playing() ? (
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
