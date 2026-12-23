import { interfaceFont } from "../ui/typography";
import { Text, View } from "nsh";
import { Input, Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { launch } from "../state/commands";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { themes } from "../core/skin";

const font = { fontFamily: interfaceFont };
export function RankToolbar(p: { app: ApplicationState; width: number }) {
  const m = p.app.charts;
  const colors = () => themes[dark() ? "dark" : p.app.desk.prefs().paperTone];
  const empty = () => !m.currentRows().length;
  const canExport = () =>
    m.canExport && !m.exporting() && !!m.filtered().length;
  const compact = () => p.width < 700;
  return (
    <View
      class={
        compact() ? "gap-2" : "flex-row items-center justify-between gap-3"
      }
    >
      <View
        class={"flex-row items-center gap-2" + (compact() ? "" : " flex-1")}
        style={{ maxWidth: 420 }}
      >
        <Text
          class="text-sm font-bold"
          style={{ ...font, color: colors().ink }}
        >
          搜索：
        </Text>
        <View class="flex-1 h-[34px] rounded-lg overflow-hidden flex-row">
          <View
            class="flex-1 flex-row items-center rounded-l-lg border border-r-0 border-[#ddd9d1] dark:border-[#514f49]"
            style={{ backgroundColor: colors().surface }}
          >
            <Input
              testID="rankSearch"
              class="flex-1 px-2 h-8 text-[13px]"
              style={{
                color: colors().ink,
                placeholderColor: colors().secondary,
                backgroundColor: "#00000000",
              }}
              placeholder="搜索作者名或作品名"
              value={m.searchInput()}
              onChange={(e) => m.searchInput.set(e.value)}
              onSubmit={m.submitSearch}
            />
            {m.searchInput() ? (
              <Button
                accessibilityLabel="清空搜索"
                class={"h-8 w-7 items-center justify-center" + feedback}
                onPress={m.clearSearch}
              >
                <Glyph name="close" size={12} color={colors().secondary} />
              </Button>
            ) : null}
          </View>
          <Button
            accessibilityLabel="搜索榜单"
            class={
              "h-[34px] w-11 bg-[#344e96] hover:bg-[#1e3a8a] items-center justify-center" +
              feedback
            }
            onPress={m.submitSearch}
          >
            <Glyph name="search" size={13} color="#ffffff" />
          </Button>
        </View>
      </View>
      <View class="flex-row flex-wrap items-center justify-end gap-3">
        <Button
          testID="rankFeedback"
          class={"hover:opacity-75" + feedback}
          onPress={() =>
            launch(p.app, "问题反馈", p.app.palette.fromHome(), "rank")
          }
        >
          <Text
            class="text-xs"
            style={{ ...font, color: dark() ? "#ffc4aa" : colors().accent }}
          >
            没找到我的作品，去反馈&gt;&gt;
          </Text>
        </Button>
        <Text class="text-xs" style={{ ...font, color: colors().secondary }}>
          共 {m.filtered().length} 本作品
        </Text>
        <Button
          testID="rankExport"
          disabled={!canExport()}
          class={
            "flex-row gap-1.5 h-8 px-3 items-center rounded-md " +
            (canExport() ? "hover:opacity-80" : "opacity-50") +
            feedback
          }
          style={{ backgroundColor: colors().accent }}
          accessibilityLabel={
            !canExport() && empty()
              ? "导出数据"
              : m.combined()
                ? "汇总 CSV"
                : "本页 CSV"
          }
          onPress={m.exportRanks}
        >
          <Glyph name="exportFile" color="#fffdf8" size={13} />
          <Text class="text-xs text-[#fffdf8] font-bold" style={font}>
            导出数据
          </Text>
        </Button>
      </View>
    </View>
  );
}
