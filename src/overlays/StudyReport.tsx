import { Clipboard, View, Text } from "nsh";
import { Input } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";

export function StudyReport(p: { app: ApplicationState }) {
  const m = p.app.studio;
  return (
    <View class="gap-2">
      <View class="flex-row flex-wrap gap-2">
        {m.studyTask() ? (
          <Action
            label={m.studyTask() === "全书报告" ? "停止生成报告" : "停止拆解"}
            tone="destructive"
            run={m.stopStudy}
          />
        ) : (
          <>
            <Action label="预览下一章拆解" run={() => m.prepare("拆解")} />
            <Action label="预览全书汇总" run={() => m.prepare("全书报告")} />
          </>
        )}
        <Action label="导出拆书 Markdown" run={m.report.save} />
      </View>
      <ReportResult app={p.app} />
    </View>
  );
}

export function ReportResult(p: { app: ApplicationState }) {
  const m = p.app.studio;
  return (
    <>
      {m.report.status() ? (
        <View class="gap-2">
          <Text class="dark:text-white">{m.report.status()}</Text>
          {m.report.raw() ? (
            <View class="rounded-md px-3 py-2 bg-[#f6f4ef] dark:bg-[#233638]">
              <Input
                testID="reportMarkdown"
                readonly
                multiline
                class="h-[102px] text-sm leading-[17px] text-[#282621] bg-[#f6f4ef] dark:text-[#f6f3ea] dark:bg-[#233638]"
                value={m.report.raw()}
              />
            </View>
          ) : null}
          {m.report.copyStatus() ? <Text class="dark:text-white">{m.report.copyStatus()}</Text> : null}
          <View class="flex-row flex-wrap gap-2">
            {m.report.available() ? (
              <>
                <Action compact testID="copyReport" label="复制报告"
                  run={() => void m.report.copy(text => Clipboard.writeText(text))} />
                <Action compact testID="retryReport" label="重新导出" run={m.report.retry} />
              </>
            ) : null}
            <Action compact label="收起导出结果" run={m.report.close} />
          </View>
        </View>
      ) : null}
    </>
  );
}
