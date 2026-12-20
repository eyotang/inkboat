import { View, Text, signal } from "nsh";
import { Input, Button } from "nsh/base";
import { Action } from "../ui/Action";
import { Field } from "../ui/Field";
import { checkEdit, scenes, slotCount, slotKey, renderPrompt } from "../core/prompts/catalog";
import type { PromptFileDef, PromptSlotDef } from "../core/prompts/types";
import type { ApplicationState } from "../state/application";

export function PromptScenes(p: {app: ApplicationState}) {
  const app = p.app;
  const { data, edit, failed, ready } = app.session;
  const group = signal<PromptFileDef | null>(null);
  const slot = signal<PromptSlotDef | null>(null);
  const text = signal(""), temperature = signal(""), query = signal("");
  const values = signal<Record<string,string>>({});
  const message = signal(""), restore = signal(false), replace = signal(false);
  const key = () => slotKey(group()!.id,slot()!.key);
  const modified = (scene: PromptFileDef, part: PromptSlotDef) =>
    !!data().promptEdits[slotKey(scene.id,part.key)];
  function clear() {
    message.set("");
    restore.set(false);
    replace.set(false);
  }
  function select(part: PromptSlotDef | null) {
    clear();
    slot.set(part);
    values.set({});
    if (!part) return;
    const override = data().promptEdits[key()];
    text.set(override?.text ?? part.defaultText);
    temperature.set(String(override?.temperature ?? part.defaultTemperature ?? ""));
  }
  function draft() {
    return {
      text: text(),
      temperature: slot()?.defaultTemperature === undefined ? undefined :
        temperature().trim() ? Number(temperature()) : NaN,
    };
  }
  function save(reset = false) {
    const part = slot();
    if (!part || !ready() || failed()) return;
    const value = draft();
    const error = checkEdit(part, value);
    if (!reset && error) { message.set(error); return; }
    edit(() => {
      if (reset || (value.text === part.defaultText && value.temperature === part.defaultTemperature))
        delete data().promptEdits[key()];
      else data().promptEdits[key()] = value;
    });
    if (reset) select(part);
    clear();
    message.set(reset ? "已恢复内置提示词" : "本段已更新");
  }
  function apply() {
    const part = slot();
    if (!part) return;
    const error = checkEdit(part,draft());
    if (error) { message.set(error); return; }
    for (const name of part.variables ?? [])
      if (!values()[name]?.trim()) { message.set("请填写" + name); return; }
    if (app.assistant.idea() && !replace()) {
      replace.set(true);
      message.set("当前作品已有模型草稿，再次确认将替换该草稿。");
      return;
    }
    const rendered = renderPrompt(text(),values());
    app.palette.toggle();
    app.cards.compose(rendered, false, draft().temperature);
  }
  function cards(global: boolean, add = false) {
    app.palette.toggle();
    app.cards.show("提示词");
    app.cards.global.set(global);
    if (add) app.cards.add();
  }
  const matches = (g: PromptFileDef) => {
    const q = query().trim().toLowerCase();
    return [g.group,g.name,g.description,...g.slots.map(s => s.label)].some(s => s.toLowerCase().includes(q));
  };
  return <View class="gap-3 pb-8">
    {slot() ? <View class="gap-2">
      <Action label="返回场景" run={() => select(null)}/>
      <Text class="font-bold text-lg dark:text-white">{group()?.name} · {slot()?.label}</Text>
      <Text class="text-sm dark:text-white">修改保存到本地书库。按需填入模型草稿，手动选择「自定义」生成。</Text>
      <Input testID="sceneText" multiline class="rounded h-44 p-2 bg-white text-[#232822] dark:bg-[#20393a] dark:text-white"
        value={text()} onChange={e=>{clear();text.set(e.value)}}/>
      {slot()?.defaultTemperature !== undefined ? <View class="gap-1">
        <Text class="text-sm dark:text-white">采样温度 · 0 至 2</Text>
        <Field testID="sceneTemp" placeholder="采样温度" value={temperature()} change={s=>{clear();temperature.set(s)}}/>
      </View> : null}
      <View class="flex-row flex-wrap gap-3">
        <Button class="rounded bg-[#215c50] px-3 py-2" onPress={()=>save()}><Text class="text-white">保存修改</Text></Button>
        <Action label={restore()?"确认恢复本段":"恢复默认"} run={()=>restore()?save(true):restore.set(true)}/>
        {restore()?<Action label="取消恢复" run={clear}/>:null}
      </View>
      {message() ? <Text class="text-sm dark:text-white">{message()}</Text> : null}
      <Text class="text-xs dark:text-white">{app.session.status()}</Text>
      {(slot()?.variables ?? []).map((name,i) => <View class="gap-1">
        <Text class="text-sm dark:text-white">{"仅本次代入 {{" + name + "}}"}</Text>
        <Field testID={"sceneVar"+i} placeholder={name} value={values()[name] ?? ""}
          change={s=>{clear();values.set({...values(),[name]:s})}}/>
      </View>)}
      <Action label={replace()?"确认替换模型草稿":"填入模型草稿"} run={apply}/>
    </View> : <View class="gap-2">
      <Text class="font-bold text-lg dark:text-white">{scenes.length} 个场景 · {slotCount} 段提示词</Text>
      <View class="flex-row gap-3 flex-wrap">
        <Action label="全局提示词" run={()=>cards(true)}/>
        <Action label="本书提示词" run={()=>cards(false)}/>
        <Action label="新建卡片" run={()=>cards(true,true)}/>
      </View>
      <Field testID="sceneSearch" placeholder="搜索场景或指令" value={query()} change={s=>{query.set(s);group.set(null)}}/>
      {group() ? <View class="gap-2">
        <Action label="返回全部场景" run={()=>group.set(null)}/>
        <Text class="font-bold dark:text-white">{group()?.name}</Text>
        <Text class="text-sm dark:text-white">{group()?.description}</Text>
        {group()?.slots.map(part=><View class="flex-row items-center gap-2">
          <Action label={part.label} run={()=>select(part)}/>
          {modified(group()!,part)?<Text class="text-xs dark:text-white">已修改</Text>:null}
        </View>)}
      </View> : <View class="gap-2">
        {!scenes.some(matches)?<Text class="dark:text-white">未找到匹配项</Text>:null}
        {[...new Set(scenes.map(g=>g.group))].map(title=>{
          const items=scenes.filter(g=>g.group===title && matches(g));
          return items.length?<View class="rounded p-3 gap-1 bg-[#edf2ee] dark:bg-[#20393a]">
            <Text class="font-bold text-sm text-[#24544c] dark:text-white">{title}</Text>
            {items.map(g=><View class="flex-row gap-2 items-center">
              <Action label={g.name} run={()=>group.set(g)}/>
              <Text class="text-xs text-[#575c53] dark:text-[#d8d6ca]">{g.slots.length} 段{g.slots.some(s=>modified(g,s))?" · 已修改":""}</Text>
            </View>)}
          </View>:null;
        })}
      </View>}
    </View>}
  </View>;
}
