import { signal, Text, View } from "nsh";
import type { ScriptReview } from "../core/skillScript";
import { Action } from "../ui/Action";

export function ScriptRequest(p: {
  review: ScriptReview;
  busy: boolean;
  accept: () => void;
  cancel: () => void;
}) {
  const page = signal(0);
  const count = () => Math.ceil(p.review.source.length / 2000);
  const caption = "text-sm text-[#6b6156] dark:text-[#ddd3c5]";
  return (
    <View class="gap-2">
      <Text class="font-bold dark:text-white">
        运行技能脚本 · {p.review.skill}
      </Text>
      <Text class="dark:text-white">{p.review.path}</Text>
      <Text class={caption}>用途 · {p.review.reason || "模型未提供"}</Text>
      <Text class={caption}>参数 · {JSON.stringify(p.review.args)}</Text>
      <Text class={caption}>
        仅在本机执行独立 JavaScript 计算，最多 3 秒。脚本无法使用 Node
        模块、读取本机文件或联网。结果将先展示给你。
      </Text>
      <View class="flex-row gap-2 flex-wrap">
        <Action
          compact
          label={page() ? "收起代码" : "查看代码"}
          run={() => page.set(page() ? 0 : 1)}
        />
        {page() > 1 ? (
          <Action compact label="上一段代码" run={() => page.set(page() - 1)} />
        ) : null}
        {page() && page() < count() ? (
          <Action compact label="下一段代码" run={() => page.set(page() + 1)} />
        ) : null}
      </View>
      {page() ? (
        <View class="gap-1">
          <Text class={caption}>
            第 {page()} / {count()} 段
          </Text>
          <Text class="text-xs dark:text-white">
            {p.review.source.slice((page() - 1) * 2000, page() * 2000)}
          </Text>
        </View>
      ) : null}
      <View class="flex-row gap-2 flex-wrap">
        <Action
          label={p.busy ? "脚本计算中" : "仅运行这一次"}
          disabled={p.busy}
          run={p.accept}
          tone="primary"
        />
        <Action label={p.busy ? "停止脚本" : "拒绝并停止"} run={p.cancel} />
      </View>
    </View>
  );
}
