import { TopCard } from "../ui/TopPrompt";
import { View, Text, Scroll, signal, cleanup, keymap } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import {
  speechProviders,
  speechEndpoint,
  validSecrets,
  type SpeechSecrets,
  type SpeechReviewState,
} from "../core/speech";

export function SpeechReview(p: { review: SpeechReviewState }) {
  const review = p.review,
    profile = review.profile,
    preset = speechProviders[profile.provider];
  const values = signal<SpeechSecrets>({ ...review.entered }),
    remember = signal(review.saved);
  const valid = () =>
    (review.saved && Object.values(values()).every((v) => !v)) ||
    validSecrets(profile.provider, values());
  const labels = {
    appId: "APPID",
    apiKey: "API Key",
    secretId: "SecretId",
    secretKey: profile.provider === "xfyun" ? "APISecret" : "SecretKey",
  };
  const text = "text-sm text-[#544637] dark:text-[#efe8db]";
  cleanup(
    keymap.bind(
      { escape: review.cancel },
      { when: "always", overFocused: true },
    ),
  );
  cleanup(() => values.set({}));
  return (
    <View class="absolute inset-0 bg-[#201b1777] items-center">
      <TopCard
        class="rounded-2xl gap-3 bg-[#fbfaf6] dark:bg-[#282722] p-4 shadow-lg"
        style={{ width: "92%", maxWidth: 720, height: "92%", maxHeight: 790 }}
      >
        <Text class="text-lg font-bold dark:text-white">
          核对云端朗读 · {preset.label}
        </Text>
        <Scroll class="flex-1">
          <View class="gap-2">
            <Text class={text}>{speechEndpoint(profile)}</Text>
            <Text class={text}>
              {profile.model ? profile.model + " · " : ""}音色 {profile.voice} ·{" "}
              {profile.format.toUpperCase()}
            </Text>
            <Text class="text-sm text-[#873626] dark:text-[#ffb99f]">
              {review.sample
                ? "仅发送以下固定试听句。"
                : "仅本次朗读，以下内容将按句发送。暂停或切章后需再次确认。"}
              服务商可能按量收费。
            </Text>
            <Text class={text}>
              {review.lines.length} 段 ·{" "}
              {review.lines.reduce((sum, s) => sum + s.length, 0)} 字符
            </Text>
            <Text class="p-3 bg-[#94866115] rounded-md dark:text-white">
              {review.lines.join("\n")}
            </Text>
          </View>
        </Scroll>
        <Scroll style={{ maxHeight: "48%" }}>
          <View class="gap-2">
            <Text class={text}>
              {review.saved
                ? "留空沿用本次运行的密钥，或重新填写全部凭据"
                : "密钥仅在本次运行使用，不写入书库和偏好设置"}
            </Text>
            {preset.fields.map((f, i) => (
              <Input
                autoFocus={i === 0}
                masked
                autoComplete="off"
                class="h-9 px-3 rounded-lg bg-[#94866115] dark:text-white"
                placeholder={labels[f]}
                testID={"speech-" + f}
                value={values()[f] ?? ""}
                onChange={(e) =>
                  values.set({ ...values(), [f]: e.value.trim() })
                }
              />
            ))}
            <Action
              compact
              label={
                remember()
                  ? "本次运行记住语音密钥 · 开"
                  : "本次运行记住语音密钥 · 关"
              }
              selected={remember()}
              run={() => remember.set(!remember())}
            />
          </View>
        </Scroll>
        <View class="flex-row items-center justify-end gap-2 flex-wrap">
          <Action compact label="取消发送" run={review.cancel} />
          <Action
            compact
            tone="primary"
            label="确认发送本次朗读"
            disabled={!valid()}
            run={() => review.send(values(), remember())}
          />
        </View>
      </TopCard>
    </View>
  );
}
