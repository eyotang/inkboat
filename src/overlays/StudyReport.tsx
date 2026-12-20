import { View, Text } from "nsh";
import { Input } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";

export function StudyReport(p: { app: ApplicationState }) {
  const m = p.app.studio;
  return <View class="gap-2">
    <View class="flex-row flex-wrap gap-2">
      <Action label="预览下一章拆解" run={() => m.prepare("拆解")} />
      <Action label="预览全书汇总" run={() => m.prepare("全书报告")} />
      <Action label="导出拆书 Markdown" run={m.report.save}/>
    </View>
    {m.report.status()?<View><Text class="dark:text-white">{m.report.status()}</Text>
    {m.report.raw()?<Input testID="reportMarkdown" readonly multiline class="h-20 text-[#282621] bg-white" value={m.report.raw()}/>:null}
    <Action label="收起导出结果" run={m.report.close}/></View>:null}
  </View>;
}
