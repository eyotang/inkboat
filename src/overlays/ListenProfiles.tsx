import { View, Text, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Action, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import {
  speechProviders,
  speechEndpoint,
  providerIds,
  speechError,
  type SecretName,
} from "../core/speech";
import {
  ListenSelect,
  colors,
  serif,
  type ListenProps,
} from "./ListenControls";
const tips = {
  tencent: "使用腾讯云语音合成的 SecretId、SecretKey 和音色 ID。",
  aliyun: "使用阿里云百炼 API Key 和语音合成模型。",
  xfyun: "使用讯飞在线语音合成的 APPID、APIKey 和 APISecret。",
  openai: "使用 OpenAI 的语音模型、音色和 API Key。",
};
const voices = {
  tencent: ["1001", "1002", "101001"],
  aliyun: ["Cherry", "Serena", "Ethan"],
  openai: ["alloy", "nova", "onyx"],
  xfyun: ["xiaoyan", "xiaoyu", "xiaofeng"],
};
export function ListenProfiles(p: ListenProps) {
  const app = p.app,
    r = app.reading,
    c = r.cloud,
    profile = c.profile;
  const tone = () => colors(app),
    provider = () => profile().provider,
    meta = () => speechProviders[provider()];
  const advanced = signal(false);
  const ink = () => ({
    ...serif,
    fontSize: 12,
    color: tone().ink,
    lineHeight: 16.5,
  });
  const hint = () => ({
    ...serif,
    fontSize: 11,
    color: tone().secondary,
    lineHeight: 17,
  });
  const field = (
    id: string,
    label: string,
    value: string,
    change: (v: string) => void,
    placeholder = "",
    masked = false,
  ) => (
    <View class="gap-1.5">
      <Text style={ink()}>{label}</Text>
      <Input
        testID={id}
        class="px-3 border rounded h-8"
        accessibilityLabel={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => change(e.value)}
        autoComplete="off"
        masked={masked}
        style={{
          ...serif,
          fontSize: 13,
          color: tone().ink,
          backgroundColor: tone().surface,
          borderColor: tone().ink + "36",
          placeholderColor: tone().secondary + "99",
        }}
      />
    </View>
  );
  const credentials = (key: SecretName) => {
    const title =
      key === "appId"
        ? "APPID"
        : key === "apiKey"
          ? provider() === "xfyun"
            ? "APIKey"
            : "API Key"
          : key === "secretId"
            ? "SecretId"
            : provider() === "xfyun"
              ? "APISecret"
              : "SecretKey";
    return field(
      "reader-" + key,
      title,
      c.entered()[key] ?? "",
      (v) => c.entered.set({ ...c.entered(), [key]: v.trim() }),
      provider() === "tencent"
        ? "腾讯云 API 密钥中的 " + title
        : "语音服务的 " + title,
      true,
    );
  };
  return (
    <View class="gap-3.5">
      <Text
        class="font-bold"
        style={{ ...ink(), fontSize: 14, lineHeight: 20 }}
      >
        云端语音服务
      </Text>
      <View class="gap-1.5">
        <Text style={ink()}>语音服务</Text>
        <ListenSelect
          app={app}
          id="readerService"
          label="语音服务"
          value={meta().label}
          choices={providerIds.map((id) => speechProviders[id].label)}
          height={32}
          run={(v) => {
            const key = providerIds.find(
              (id) => speechProviders[id].label === v,
            );
            if (key) c.choose(key);
          }}
        />
      </View>
      <Text style={hint()}>{tips[provider()]}</Text>
      <Text style={ink()}>{c.activeLabel()}</Text>
      {c.saved().length ? (
        <View class="gap-1.5">
          <Text style={ink()}>已保存的配置</Text>
          <ListenSelect
            app={app}
            id="readerPresets"
            label="已保存的配置"
            value={
              c.saved().find((v) => v.id === c.activeId())?.name ?? "选择配置"
            }
            choices={c.saved().map((opt) => opt.name)}
            height={32}
            run={(v) => {
              const opt = c.saved().find((item) => item.name === v);
              if (opt) c.selectPreset(opt.id);
            }}
          />
        </View>
      ) : null}
      <Button
        class={
          "border self-start rounded-md h-[38px] px-5 justify-center hover:opacity-80" +
          feedback
        }
        style={{
          backgroundColor: tone().surface + "a0",
          borderColor: tone().ink + "3b",
        }}
        onPress={c.addPreset}
      >
        <Text style={ink()}>新增一套配置</Text>
      </Button>
      {field(
        "readerProfileName",
        "配置名称",
        c.name(),
        c.rename,
        "日常听书、备用服务",
      )}
      {provider() === "aliyun" ? (
        <View class="gap-1.5">
          <Text style={ink()}>服务地域</Text>
          <ListenSelect
            app={app}
            id="readerRegion"
            label="服务地域"
            value={profile().region ? "新加坡" : "中国内地（北京）"}
            choices={["中国内地（北京）", "新加坡"]}
            height={32}
            run={(v) => c.setRegion(v === "新加坡")}
          />
        </View>
      ) : null}
      {meta().fields.map(credentials)}
      {meta().model
        ? field(
            "speechModel",
            "语音模型",
            profile().model,
            (model) => c.change({ model }),
            meta().model,
          )
        : null}
      {field(
        "speechVoice",
        provider() === "tencent" ? "音色 ID（VoiceType）" : "音色 ID",
        profile().voice,
        (voice) => c.change({ voice }),
        meta().voice,
      )}
      {provider() === "openai" || provider() === "tencent" ? (
        <View class="gap-1.5">
          <Text style={ink()}>音频格式</Text>
          <ListenSelect
            app={app}
            id="readerFormat"
            label="音频格式"
            value={profile().format.toUpperCase()}
            choices={["MP3", "WAV"]}
            height={32}
            run={(v) => c.change({ format: v === "WAV" ? "wav" : "mp3" })}
          />
        </View>
      ) : null}
      <Button
        class={"flex-row gap-1 items-center py-1" + feedback}
        onPress={() => advanced.set(!advanced())}
      >
        <Glyph name={advanced() ? "angleDown" : "angleRight"} size={9} />
        <Text style={ink()}>接口与高级配置</Text>
      </Button>
      {advanced() ? (
        <View class="gap-2">
          <Text style={hint()}>{speechEndpoint(profile())}</Text>
          <View class="flex-row gap-2 items-center">
            <Text class="flex-1" style={ink()}>
              请求超时（秒）
            </Text>
            <Action
              compact
              label="−"
              disabled={(profile().timeoutSeconds ?? 60) <= 5}
              run={() =>
                c.change({
                  timeoutSeconds: Math.max(
                    5,
                    (profile().timeoutSeconds ?? 60) - 5,
                  ),
                })
              }
            />
            <Text style={ink()}>{profile().timeoutSeconds ?? 60}</Text>
            <Action
              compact
              label="+"
              disabled={(profile().timeoutSeconds ?? 60) >= 300}
              run={() =>
                c.change({
                  timeoutSeconds: Math.min(
                    300,
                    (profile().timeoutSeconds ?? 60) + 5,
                  ),
                })
              }
            />
          </View>
        </View>
      ) : null}
      <Text style={hint()}>
        {provider() === "tencent"
          ? "填写已开通的腾讯云音色数字 ID，例如 1001。不同音色的权限和价格可能不同。"
          : "填写服务商提供的音色名称或编号。"}
      </Text>
      <View class="flex-row gap-2 flex-wrap">
        {voices[provider()].map((voice) => (
          <Action
            compact
            label={voice}
            selected={profile().voice === voice}
            run={() => c.change({ voice })}
          />
        ))}
      </View>
      {speechError(profile()) || c.notice() ? (
        <Text style={ink()}>{speechError(profile()) || c.notice()}</Text>
      ) : null}
      <View class="flex-row gap-2 flex-wrap">
        <Action
          compact
          label="保存配置"
          disabled={!!speechError(profile())}
          tone="primary"
          run={c.save}
        />
        <Action
          compact
          label={r.previewing() ? "停止试听" : "连接测试与试听"}
          disabled={!!speechError(profile()) || r.playing()}
          run={() => void r.preview()}
        />
        {c.remembered() || Object.values(c.entered()).some(Boolean) ? (
          <Action compact label="忘记语音密钥" run={c.forget} />
        ) : null}
        <Action
          compact
          label={c.settings().cache ? "关闭音频缓存" : "开启音频缓存"}
          run={() => c.configure({ cache: !c.settings().cache })}
        />
      </View>
      <Text style={hint()}>
        配置名称、模型和音色保存在本机。密钥只用于本次运行，发送前可核对朗读内容。服务商可能按量收费。
      </Text>
    </View>
  );
}
