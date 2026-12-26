import { studyRequestText } from "../core/studyDisplay";
import { codeOnly } from "../core/modelProfiles";
import { StudyText } from "./StudyText";
import { TopCard } from "../ui/TopPrompt";
import { View, Text, Scroll, signal, cleanup, keymap } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";
type Review = NonNullable<ReturnType<ApplicationState["remote"]["pending"]>>;

export function RequestReview(p: { review: Review }) {
  const review = p.review;
  const material = review.study ? studyRequestText(review.body) : "";
  const raw = signal(false);
  const value = signal(""),
    remember = signal(review.saved);
  const valid = () =>
    value().length
      ? /^[!-~]{1,4096}$/.test(value().trim())
      : review.cli || review.saved || review.temporary;
  cleanup(
    keymap.bind(
      { escape: review.cancel },
      { when: "always", overFocused: true },
    ),
  );
  cleanup(() => value.set(""));
  return (
    <View class="absolute inset-0 bg-[#201b1777] items-center">
      <TopCard
        class="gap-3 rounded-2xl shadow-lg bg-[#fbfaf6] dark:bg-[#282722] p-5"
        style={{ width: "92%", maxWidth: 760, height: "92%", maxHeight: 810 }}
      >
        <Text class="font-bold text-xl dark:text-white">
          核对云端请求 · {review.provider}
        </Text>
        {review.study || review.waiting() ? (
          <View class="flex-row items-center gap-2">
            <Text class="flex-1 font-bold line-clamp-2 text-sm text-[#773729] dark:text-[#ffb99f]">
              {review.study ?? ""}
            </Text>
            {review.waiting() ? (
              <Text class="text-xs dark:text-white">
                另有 {review.waiting()} 条拆书请求待核对
              </Text>
            ) : null}
          </View>
        ) : null}
        <Text class="text-sm dark:text-white">{review.url}</Text>
        <Text class="text-sm text-[#873626] dark:text-[#ffb99f]">
          {review.listing
            ? "确认后仅请求此服务商的模型列表，不会发送作品和正文。"
            : "确认后会把以下内容发给所选服务商，可能按量收费。请核对稿件、上下文和工具参数。"}
        </Text>
        <Scroll class="flex-1 rounded-lg bg-[#97826415]">
          <View class="gap-2 p-3">
            {material ? (
              <View class="flex-row items-center gap-2">
                <Text class="flex-1 font-bold dark:text-white">{codeOnly(review.code)}</Text>
                <Action compact label={raw() ? "返回材料预览" : "查看完整请求"} run={() => raw.set(!raw())} />
              </View>
            ) : null}
            {material && !raw() ? (
              <View class="gap-2">
                <Text class="text-xs dark:text-white">以下为发送材料，完整请求还包含模型参数和拆解指令。</Text>
                <StudyText text={material} />
              </View>
            ) : (
              <Text class="text-sm dark:text-white">{JSON.stringify(JSON.parse(review.body), null, 2)}</Text>
            )}
          </View>
        </Scroll>
        {review.cli ? (
          <Text class="text-sm dark:text-white">
            使用 CLI 当前登录的账号和服务配置，可能消耗订阅额度。砚舟不读取登录密钥。
          </Text>
        ) : (<>
        <Text class="text-sm dark:text-white">
          API Key ·{" "}
          {review.temporary
            ? "已在表单输入临时密钥，留空使用本次输入"
            : review.saved
              ? "已记住此模型的密钥，留空继续使用"
              : "密钥不会写入书库或设备设置"}
        </Text>
        <Input
          testID="remoteKey"
          autoFocus
          autoComplete="off"
          masked
          class="h-10 px-3 rounded-lg bg-[#94866115] dark:text-white"
          value={value()}
          placeholder="输入服务商的 API Key"
          onChange={(e) => value.set(e.value)}
        />
        </>)}
        <View class="flex-row flex-wrap gap-2 items-center">
          {review.canRemember ? (
            <Action
              compact
              selected={remember()}
              label={
                remember() ? "本次运行记住密钥 · 开" : "本次运行记住密钥 · 关"
              }
              run={() => remember.set(!remember())}
            />
          ) : null}
          <View class="flex-1" />
          <Action label="取消请求" run={review.cancel} />
          <Action
            label="确认发送这一次"
            tone="primary"
            disabled={!valid()}
            run={() => review.send(value(), remember())}
          />
        </View>
      </TopCard>
    </View>
  );
}
