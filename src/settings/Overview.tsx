import type { ApplicationState } from "../state/application";
import { View, Text } from "nsh";
import { Action } from "../ui/Action";
export function Overview(p:{app:ApplicationState}){
  const a=p.app.appearance;
  const prefs=p.app.desk.prefs;
  const cache=p.app.cache,challenge=p.app.challenge
  return <View class="gap-2">
    <Text class="dark:text-[#faf7ef]">设置总览 · 正文 {prefs().fontSize} · 行高 {prefs().lineHeight} · 日目标 {prefs().daily} 字 · 月目标 {prefs().monthly} 字</Text>
    <Text class="dark:text-[#faf7ef]">{p.app.session.hasFiles?"文件归档 · 每 "+prefs().minutes+" 分钟 · 保留 "+prefs().copies+" 份":"宿主未提供文件目录，无法定时归档"}</Text>
    <View class="flex-row flex-wrap gap-2">
      {a.menus.map((name,i)=><Action label={(a.shown(i)?"隐藏":"显示")+name+"入口"} run={()=>a.toggleMenu(i)}/>)}
      <Action label={prefs().quickPolish?"关闭快捷润色":"开启快捷润色"} run={a.polish}/>
    </View>
    <Text class="dark:text-[#faf7ef]">自爆挑战 · {challenge.duration()?challenge.duration()+" 秒停笔后警告":"关闭"}</Text>
    <View class="flex-row flex-wrap gap-2">
    {[0,10,20,60,300].map(v=><Action label={v?"停笔 "+v+" 秒":"关闭挑战"} run={()=>challenge.select(v)}/>)}
    </View>
    <Action label="查看榜单缓存" run={cache.scan}/>
    <Text class="dark:text-[#faf7ef]">{cache.status()}</Text>
    {cache.confirm()?<View class="flex-row gap-2">
    <Action label="确认清理榜单缓存" run={cache.clear}/>
    <Action label="取消清理" run={cache.cancel}/>
    </View>:null}
  </View>
}
