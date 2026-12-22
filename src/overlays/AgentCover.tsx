import { Text, View } from "nsh";
import type { CoverRequest } from "../state/coverRequest";
import { sizeLabel } from "../core/cover";
import { negativeCoverPrompt } from "../core/agentCoverTask";
import { Action } from "../ui/Action";
export function AgentCover(p: {
  title: string;
  request: CoverRequest;
  accept: () => void;
  cancel: () => void;
}) {
  const b = p.request.brief;
  return (
    <View class="gap-3 p-4 rounded-lg bg-[#fffdf8] dark:bg-[#2b2724]">
      <Text class="font-bold dark:text-white">封面制作 · 《{p.title}》</Text>
      <Text class="dark:text-white">{b.summary}</Text>
      <Text class="text-sm dark:text-[#e6ded3]">
        本机 Stable Diffusion · {sizeLabel(b.size)} · 1 张
      </Text>
      <Text class="text-sm dark:text-[#e6ded3]">画面 · {b.prompt}</Text>
      <Text class="text-sm dark:text-[#e6ded3]">
        避免 · {b.negativePrompt || negativeCoverPrompt}
      </Text>
      <Text class="text-xs dark:text-[#ddd3c5]">
        确认后将上述画面描述和尺寸发送至本机
        127.0.0.1:7860。生成期间可以继续对话，预览并采用后才会替换本书封面。
      </Text>
      <Text class="text-xs dark:text-[#ddd3c5]">
        生成后自动接着说，可在任务卡关闭。
      </Text>
      <View class="flex-row flex-wrap gap-2">
        <Action label="确认生成本书封面" run={p.accept} tone="primary" />
        <Action label="取消本次封面" run={p.cancel} />
      </View>
    </View>
  );
}
