import { View, Image, Text } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";
export function Cover(p: { app: ApplicationState }) {
  const m = p.app.cover;
  return (
    <View class="gap-2">
      <Action
        label={m.opened() ? "收起封面生成" : "本机 AI 封面"}
        run={m.toggle}
      />
      {m.opened() ? (
        <View class="gap-2">
          <Text class="dark:text-white">
            请确认本机 127.0.0.1:7860 已运行离线 Stable Diffusion
            WebUI。仅发送下方描述与 512 × 768 单图参数。图片限 2 MB。
          </Text>
          <Input
            testID="coverPrompt"
            placeholder="手填画面描述"
            value={m.prompt()}
            onChange={(e) => {
              m.clear();
              m.update(e.value);
            }}
          />
          {m.busy() ? (
            <Text class="dark:text-white">正在生成</Text>
          ) : (
            <Action label="确认本机生成封面" run={m.generate} />
          )}
          {m.preview() ? (
            <View class="gap-2">
              <Image
                testID="coverPreview"
                src={m.preview()}
                style={{ width: 156, height: 234, objectFit: "contain" }}
                onError={m.failed}
              />
              <Action label="应用预览封面" run={m.apply} />
              <Action label="丢弃预览" run={m.clear} />
            </View>
          ) : null}
          <Text class="dark:text-white">{m.message()}</Text>
        </View>
      ) : null}
    </View>
  );
}
