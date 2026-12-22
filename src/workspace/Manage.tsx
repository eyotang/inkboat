import {statLabel} from "../core/calendar";
import {Cover} from "../overlays/Cover";
import {bookLabel} from "../core/identity";
import type { ApplicationState } from "../state/application";
import { View, Text } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import { groupName } from "../core/catalog";
export function Manage(p: { app: ApplicationState }) {
  const { data, b } = p.app.session;
  const overview=p.app.backups.overview;
  const m = p.app.catalog;
  return (
    <View class="gap-2">
      <Text class="dark:text-[#faf7ef]">书架概览 · {p.app.session.untouched() ? 0 : data().books.length} 部 · 今日 {statLabel(overview().today)} 字 · 连续 {overview().streak} 天</Text>
      <Text class="dark:text-[#faf7ef]">近七天 · 模型 {statLabel(overview().ai)} 字 · 其他 {statLabel(overview().other)} 字 · 回收站 {data().trash.length} 部</Text>
      <Text class="dark:text-[#faf7ef]">
        当前作品分组 · {groupName(b()) || "未分组"}
      </Text>
      <Input
        testID="shelfGroup"
        placeholder="输入新分组或已有组名"
        value={m.group()}
        onChange={(e) => m.group.set(e.value)}
      />
      <View class="flex-row flex-wrap gap-3">
        <Action
          tone="primary"
          disabled={!m.group().trim()}
          label="加入分组"
          run={() => {
            if (m.group().trim()) m.changeGroup(m.group());
          }}
        />
        <Action label="创建空分组" run={()=>m.manage(false)}/>
        {m.filter()?<Action label={"改名 · "+m.filter()} run={()=>m.manage(true)}/>:null}
        <Action label="移出分组" run={() => m.changeGroup("")} />
        <Action label="选择封面" run={m.chooseCover} />
        <Action tone="danger" label="移除封面" run={m.clearCover} />
      </View>
      <View class="flex-row flex-wrap gap-3">
        <Action selected={!m.filter()} label="显示全部作品" run={() => m.filter.set("")} />
        {m.groups().map((name) => (
          <Action selected={m.filter()===name} label={"筛选 · " + name} run={() => m.filter.set(name)} />
        ))}
      </View>
      <View class="flex-row flex-wrap gap-3">
        <Action
          tone={m.target() === b() ? "destructive" : "danger"}
          label={m.target() === b() ? "确认移入回收站" : "移入回收站"}
          disabled={p.app.session.untouched()}
          run={m.remove}
        />
        {m.target() === b() ? (
          <Action label="取消删除" run={() => m.target.set(null)} />
        ) : null}
      </View>
      <Cover app={p.app}/>
      <Text class="dark:text-[#faf7ef]">{m.message()}</Text>
      {data().trash.map((x, i) => (
        <Action label={"恢复作品 · " + bookLabel(data(),x.book)} run={() => m.restore(i)} />
      ))}
    </View>
  );
}
