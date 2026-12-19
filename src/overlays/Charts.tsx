import type { ApplicationState } from "../state/application";
import { View, Text } from "nsh";
import { Action, dark } from "../ui/Action";
import { ranking } from "../core/tools";
import { charts, Chart } from "../core/charts";
export function Charts(p: { app: ApplicationState }) {
  const { data } = p.app.session;
  const {
    ranks,
    rankTitle,
    rankPage,
    female,
    currentRows,
    exportRanks,
    loadRanks,
  } = p.app.charts;
  return (
    <View class="gap-3">

      <Text class="dark:text-[#faf7ef]">{rankTitle()}</Text>
      <View class="flex-row gap-2">
        <Action label="读取男频" run={() => loadRanks(false, 1)} />
        <Action label="读取女频" run={() => loadRanks(true, 1)} />
        <Action
          label="上一页"
          run={() => loadRanks(female(), rankPage() - 1)}
        />
        <Action
          label="下一页"
          run={() => loadRanks(female(), rankPage() + 1)}
        />
      </View>
      <View class="flex-row gap-2">
        {([1, 2, 4] as Chart[]).map((k) => (
          <Action label={charts[k]} run={() => loadRanks(female(), 1, k)} />
        ))}
        {currentRows().length ? (
          <Action label="本页 CSV" run={exportRanks} />
        ) : null}
      </View>
      <Text class="dark:text-[#faf7ef]">{ranks()}</Text>
      <Text class="dark:text-[#faf7ef]">本地作品字数榜</Text>
      <Text class="dark:text-[#faf7ef]">{ranking(data())}</Text>
    </View>
  );
}
