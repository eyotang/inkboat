import { View, Text, signal } from "nsh";
import { Slider } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
import { Field } from "../ui/Field";
import { providerIds, speechProviders, speechError } from "../core/speech";
const hint = "text-sm text-[#665946] dark:text-[#efe8db]";
export function CloudSpeech(p: { app: ApplicationState }) {
  const r = p.app.reading,
    c = r.cloud,
    profile = c.profile;
  const preset = () => speechProviders[profile().provider];
  const names = {
    tencent: ["1001", "1002", "101001"],
    aliyun: ["Cherry", "Serena", "Ethan"],
    openai: ["alloy", "nova", "onyx"],
    xfyun: ["xiaoyan", "xiaoyu", "xiaofeng"],
  };
  return (
    <View class="gap-2">
      <Text class="font-bold dark:text-white">云端语音服务</Text>
      <Text class={hint}>
        仅本次运行启用。朗读前核对本次发送的文字，服务商可能按量收费。
      </Text>
      <View class="flex-row gap-2 flex-wrap">
        {providerIds.map((id) => (
          <Action
            compact
            label={speechProviders[id].label}
            selected={profile().provider === id}
            run={() => c.choose(id)}
          />
        ))}
      </View>
      <Text class={hint}>{preset().url}</Text>
      {preset().model ? (
        <View class="gap-1">
          <Text class={hint}>语音模型</Text>
          <Field
            testID="speechModel"
            placeholder={preset().model}
            value={profile().model}
            change={(model) => c.change({ model })}
          />
        </View>
      ) : null}
      <Text class={hint}>音色 ID</Text>
      <Field
        testID="speechVoice"
        placeholder={preset().voice}
        value={profile().voice}
        change={(voice) => c.change({ voice })}
      />
      <View class="flex-row gap-2 flex-wrap">
        {names[profile().provider].map((voice) => (
          <Action
            compact
            label={voice}
            selected={profile().voice === voice}
            run={() => c.change({ voice })}
          />
        ))}
      </View>
      <View class="flex-row gap-2 items-center flex-wrap">
        <Text class={hint}>音频格式</Text>
        {profile().provider === "openai" || profile().provider === "tencent" ? (
          (["mp3", "wav"] as const).map((format) => (
            <Action
              compact
              label={format.toUpperCase()}
              selected={profile().format === format}
              run={() => c.change({ format })}
            />
          ))
        ) : (
          <Text class={hint}>{profile().format.toUpperCase()}</Text>
        )}
      </View>
      {speechError(profile()) ? (
        <Text class={hint}>{speechError(profile())}</Text>
      ) : null}
      <View class="flex-row gap-2 flex-wrap">
        <Action
          compact
          label="保存语音配置"
          disabled={!!speechError(profile())}
          run={c.save}
        />
        <Action
          compact
          tone="primary"
          disabled={r.playing() || !!speechError(profile())}
          label={r.previewing() ? "停止试听" : "连接测试与试听"}
          run={() => void r.preview()}
        />
        {c.remembered() ? (
          <Action compact label="忘记语音密钥" run={c.forget} />
        ) : null}
      </View>
      {c.notice() ? <Text class={hint}>{c.notice()}</Text> : null}
      <View class="flex-row gap-2 items-center flex-wrap">
        <Action
          compact
          label={c.settings().cache ? "关闭音频缓存" : "开启音频缓存"}
          run={() => c.configure({ cache: !c.settings().cache })}
        />
        <Action
          compact
          label="清空音频缓存"
          disabled={!c.count()}
          run={c.clearCache}
        />
      </View>
      <Text class={hint}>
        本次缓存 {c.count()} 段 · {(c.bytes() / 1048576).toFixed(2)}{" "}
        MB，退出后清空。试听不缓存。
      </Text>
    </View>
  );
}
export function SpeechLevel(p: {
  title: string;
  id: string;
  value: number;
  min: number;
  max: number;
  change: (v: number) => void;
}) {
  const draft = signal<number | null>(null);
  const value = () => draft() ?? p.value;
  return (
    <View class="gap-1">
      <Text class={hint}>
        {p.title} ·{" "}
        {p.id === "speechVolume"
          ? Math.round(value() * 100) + "%"
          : value().toFixed(2) + "x"}
      </Text>
      <Slider
        testID={p.id}
        accessibilityLabel={p.title}
        min={p.min}
        max={p.max}
        step={0.05}
        value={value()}
        trackClass="h-6 justify-center"
        indicatorClass="h-1 rounded-full bg-[#9e896642]"
        rangeClass="h-1 rounded-full bg-[#93412e]"
        thumbClass="w-3 h-3 rounded-full bg-[#93412e] focus-visible:ring-2"
        onChange={(e) => {
          if (typeof e.value === "number") draft.set(e.value);
        }}
        onChangeEnd={(e) => {
          draft.set(null);
          if (typeof e.value === "number")
            p.change(Math.round(e.value * 100) / 100);
        }}
      />
    </View>
  );
}
