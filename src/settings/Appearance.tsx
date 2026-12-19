import type { ApplicationState } from "../state/application";
import { Text, View } from "nsh";
import { Action } from "../ui/Action";
export function Appearance(p: { app: ApplicationState }) {
  const paper=p.app.paper
  const a = p.app.appearance;
  const prefs = p.app.desk.prefs;
  const themes = { system: "跟随系统", dark: "深色", light: "浅色" };
  const tones = ["关闭", "轻敲", "木键", "清脆"];
  return (
    <View class="gap-2">
      <Text class="dark:text-[#faf7ef]">外观 · {themes[prefs().theme]}</Text>
      <View class="flex-row flex-wrap gap-3">
        <Action label="跟随系统" run={() => a.theme("system")} />
        <Action label="深色" run={() => a.theme("dark")} />
        <Action label="浅色" run={() => a.theme("light")} />
      </View>
      <Text class="dark:text-[#faf7ef]">本机正文字体 · {p.app.fonts.family()||"系统"}</Text>
      <View class="flex-row flex-wrap gap-2">
      <Action label="导入本机字体" run={p.app.fonts.choose}/>
      <Action label="恢复系统字体" run={p.app.fonts.reset}/>
      </View>
      <Text class="dark:text-[#faf7ef]">{p.app.fonts.message()}</Text>
      <Text class="dark:text-[#faf7ef]">界面字号 · {prefs().scale?Math.round(prefs().scale*100)+"%":"系统"}</Text>
      <View class="flex-row flex-wrap gap-2">
        {[0,0.9,1,1.1].map(v=><Action label={v?"界面 "+Math.round(v*100)+"%":"系统字号"} run={()=>paper.scale(v)}/>)}
      </View>
      <View class="flex-row flex-wrap gap-2">
        <Action label={prefs().grid?"关闭网格线":"开启网格线"} run={()=>paper.toggle("grid")}/>
        <Action label={prefs().pulse?"关闭光标提示":"开启光标提示"} run={()=>paper.toggle("pulse")}/>
        <Action label="选择背景图片" run={paper.choose}/>
        {prefs().paper?<Action label="移除背景" run={paper.clear}/>:null}
        <Action label="记住本章位置" run={paper.bookmark}/>
      </View>
      <Text class="dark:text-[#faf7ef]">{paper.message()}</Text>
      <Text class="dark:text-[#faf7ef]">打字音 · {tones[prefs().tone]}</Text>
      <View class="flex-row flex-wrap gap-3">
        {tones.map((tone, i) => (
          <Action label={tone} run={() => a.selectTone(i)} />
        ))}
      </View>
      <Text class="dark:text-[#faf7ef]">{a.message()}</Text>
      <Action
        label={prefs().spaces ? "编辑字数 · 包含空白" : "编辑字数 · 忽略空白"}
        run={a.countSpaces}
      />
      <Action
        label="全屏专注"
        run={() => {
          a.full();
          p.app.desk.concentrate();
        }}
      />
    </View>
  );
}
