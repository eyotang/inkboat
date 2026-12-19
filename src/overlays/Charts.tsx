import type { ApplicationState } from "../state/application";
import { View, Text } from "nsh";
import { Action, dark } from "../ui/Action";
import { ranking } from "../core/tools";
import { charts, Chart } from "../core/charts";
export function Charts(p: { app: ApplicationState }) {
  const { data } = p.app.session;
  const {
    collect,combined,
    ranks,
    rankTitle,
    rankPage,
    female,
    preview,prepare,currentRows,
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
          p.app.charts.canExport?<Action label={combined()?"汇总 CSV":"本页 CSV"} run={exportRanks} />:<Text class="dark:text-white">无文件目录，CSV 导出不可用</Text>
        ) : null}
      </View>
      <Action label="读取当前榜前五页并对比历史" run={collect}/>
      {currentRows().length?<Action label={combined()?"预览汇总解读数据":"预览本页解读数据"} run={prepare}/>:null}
      {preview()?<View class="gap-2">
        <Text class="dark:text-[#faf7ef]">确认后仅向上方填写的本机模型发送以下榜单数据和分析指令，结果存入本书工作流历史。</Text>
        <Text class="dark:text-[#faf7ef]">{preview()}</Text>
        <Action label="确认本机解读" run={()=>{const brief=p.app.charts.consume();if(!brief)return;p.app.assistant.generate("榜单解读",brief)}}/>
        <Action label="取消解读" run={()=>preview.set("")}/>
      </View>:null}
      {p.app.charts.notice()?<Text class="text-[#9b361c] dark:text-[#ffc4aa]">{p.app.charts.notice()}</Text>:null}
      <Text class="dark:text-[#faf7ef]">{ranks()}</Text>
      <Text class="dark:text-[#faf7ef]">本地作品字数榜</Text>
      <Text class="dark:text-[#faf7ef]">{ranking(data())}</Text>
    </View>
  );
}
