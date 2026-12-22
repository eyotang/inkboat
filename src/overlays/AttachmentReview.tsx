import { Text, View } from "nsh";
import type { ReparseReview } from "../state/attachments";
import { headingNames } from "../core/attachments";
import { Action } from "../ui/Action";
export function AttachmentReview(p: {
  review: ReparseReview;
  accept: () => void;
  cancel: () => void;
  disabled?: boolean;
}) {
  const { before, after, sample } = p.review;
  return (
    <View class="gap-2 p-3 rounded-lg border border-[#99765345] bg-[#fffdf8] dark:bg-[#2b2724]">
      <Text class="font-bold text-sm text-[#48352a] dark:text-white">
        重新识别目录 · {before.filename}
      </Text>
      <Text class="text-sm text-[#503d31] dark:text-[#e6ded3]">
        {headingNames[before.headingStyle]} · {before.chapterCount} 章 →{" "}
        {headingNames[after.headingStyle]} · {after.chapterCount} 章
      </Text>
      {sample.map((name) => (
        <Text class="text-sm line-clamp-1 dark:text-[#e6ded3]">{name}</Text>
      ))}
      {after.chapterCount > sample.length ? (
        <Text class="text-xs dark:text-[#ccc3b8]">
          另有 {after.chapterCount - sample.length} 章
        </Text>
      ) : null}
      {after.notes.map((note) => (
        <Text class="text-xs text-[#9a5636] dark:text-[#ffc593]">{note}</Text>
      ))}
      <Text class="text-xs text-[#736358] dark:text-[#ddd3c5]">
        保留原始文件和已有分析。已保存到工作台的附件会同步新目录，旧项目保留。不会自动启动拆书。
      </Text>
      <View class="flex-row flex-wrap gap-2">
        <Action
          compact
          tone="primary"
          label="确认重新识别目录"
          disabled={p.disabled}
          run={p.accept}
        />
        <Action
          compact
          label="保留原目录"
          disabled={p.disabled}
          run={p.cancel}
        />
      </View>
    </View>
  );
}
