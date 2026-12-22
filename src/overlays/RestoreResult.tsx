import { Scroll, Text, View, windowSize } from "nsh";
import type { RestoreReport } from "../state/exchange";
import { CenterTheme, centerSerif as serif } from "../settings/CenterParts";
import { Glyph } from "../ui/Glyph";

export function RestoreResult(p: { report: RestoreReport; restart: boolean }) {
  const c = CenterTheme(),
    r = p.report;
  const line = (text: string, warning = false) => (
    <Text
      class="text-sm leading-[22px]"
      style={{ ...serif, color: warning ? c().accent : c().muted }}
    >
      {text}
    </Text>
  );
  return (
    <Scroll style={{ maxHeight: Math.max(100, windowSize().height - 248) }}>
      <View class="gap-3">
        <View class="flex-row items-center gap-2">
          <Glyph name="circleCheck" size={18} color={c().accent} />
          <Text
            testID="sync-result"
            class="text-base font-bold"
            style={{ ...serif, color: c().ink }}
          >
            恢复完成
          </Text>
        </View>
        <View
          class="gap-1.5 rounded-lg p-3"
          style={{ backgroundColor: c().subtle }}
        >
          <Text
            class="text-sm leading-[22px]"
            style={{ ...serif, color: c().ink }}
          >
            {(r.replace ? "完整覆盖" : "合并到现有数据") +
              " · 作品 " +
              r.books +
              " 本、章节 " +
              r.chapters +
              " 章、版本历史 " +
              r.versions +
              " 条、" +
              (r.replace ? "字体 " : "新增字体 ") +
              r.fonts +
              " 个。"}
          </Text>
          {r.records !== "无"
            ? line(
                "随备份保留的资料：" +
                  r.records +
                  "。仅已支持的资料会在工作台显示。",
              )
            : null}
          {r.rankCount ? line((r.replace?"恢复":"新增")+"榜单历史 "+r.rankCount+" 份。") : null}
          {r.studyCount ? line((r.replace?"恢复":"新增")+"拆书项目 "+r.studyCount+" 个。") : null}
          {r.callCount ? line((r.replace?"恢复":"新增")+" AI 调用记录 "+r.callCount+" 条。") : null}
          {r.modelCount ? line((r.replace?"恢复":"新增")+"模型配置 "+r.modelCount+" 个。") : null}
          {r.listening ? line("恢复听书记录 "+r.listening+" 本。") : null}
          {line("写入提示词与技能文件 " + r.prompts + " 个。")}
        </View>
        {r.warnings.map((message) => line(message, true))}
        {r.safetyPath ? (
          <View class="gap-1">
            {line("恢复前的安全备份")}
            <Text
              class="text-[13px] leading-5"
              style={{ ...serif, color: c().ink }}
            >
              {r.safetyPath}
            </Text>
          </View>
        ) : null}
        {line(
          p.restart
            ? "请重新启动应用，加载恢复后的数据。"
            : "恢复后的数据已载入。",
        )}
      </View>
    </Scroll>
  );
}
