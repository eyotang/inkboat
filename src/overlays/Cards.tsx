import {worldTypes} from "../core/world";
import {Character} from "./Character";
import {eventFields,dateOf} from "../core/dates";
import {Field} from "../ui/Field";
import {Sparks} from "./Sparks";
import {Relations} from "./Relations";
import {CharacterCanvasDialog} from "./WritingLoreCanvasDialog";
import {StoryPanel} from "./StoryPanel";
import { Scroll, View, Text, windowSize } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";
import { kinds } from "../core/cards";
export function Cards(p: { app: ApplicationState; docked?:boolean; locate:(word:string)=>void }) {
  const m = p.app.cards;
  const height = () => Math.max(96, Math.min(288, windowSize().height - 268));
  const compact = () => !p.docked && height() < 224 && m.kind()==="灵感" && !m.editing() && !m.removed();
  return <>{p.app.relations.stories.active()?<StoryPanel {...p}/>:(
    <Scroll testID="cardScroll" style={p.docked?{flex:1}:{height:height()}}>
      <View class="gap-2">
        <View class="gap-2" style={{minHeight:compact()?height():0}}>
        <View class="flex-row flex-wrap gap-1.5">
          {kinds.map((kind) => (
            <Action compact selected={m.kind() === kind} label={kind + "卡"} run={() => m.show(kind)} />
          ))}
          <Action
            compact label="收起参考"
            run={() => p.app.navigation.section.set("")}
          />
          {m.kind()==="角色"&&!m.removed()?<CharacterCanvasDialog app={p.app}/>:null}
          {m.kind()==="大纲"&&!m.editing()?<Action compact label="打开故事线" run={p.app.relations.stories.show}/>:null}
        </View>
        {!m.editing() ? (
            <View class="flex-row items-center gap-2 pr-1">
              <Field grow
                testID="cardQuery"
                placeholder="查标题或内容"
                value={m.query()}
                change={(value) => m.query.set(value)}
              />
              {!m.global()||m.shared()?<Action tone="primary" compact label="新建卡片" run={m.add}/>:null}
              <Action
                compact selected={m.removed()} label={m.removed() ? "返回在用" : "查看废稿"}
                run={() => m.removed.set(!m.removed())}
              />
            </View>
        ) : null}
        <View class="flex-row items-center gap-2">
        <Text class="dark:text-[#faf7ef]">
          {m.global()?"全库":"本书"} · {m.kind()} · {m.results().length} 条
        </Text>
        {m.kind()==="灵感"&&!m.editing()?<Action compact selected={m.global()} label={m.global()?"只看本书":"查看全库灵感"} run={()=>m.global.set(!m.global())}/>:null}
        {m.kind()==="提示词"&&!m.editing()?<Action compact selected={m.shared()} label={m.shared()?"本书提示词":"全局提示词"} run={()=>{m.query.set("");m.removed.set(false);m.global.set(!m.global())}}/>:null}
        {compact()?<Text class="text-xs dark:text-white">下滑查看标签与速存</Text>:null}
        </View>
        </View>
        {m.active()&&!m.shared()&&(m.global()||m.active()?.syncJot)?<Text class="dark:text-white">正在编辑 · {m.source(m.active()!)}{m.active()?.syncJot?" · 同步至速记，移至废稿会解除关联":""}</Text>:null}
        {m.kind()==="灵感"&&!m.editing()&&!m.removed()?<Sparks app={p.app}/>:null}
        {m.editing() ? (
          <View class="gap-1">
            {m.removed() ? (
              <Text class="dark:text-[#faf7ef]">
                {m.active()?.title}　{m.active()?.content}
              </Text>
            ) : (
              <View class="gap-1">
                <Input
                  testID="cardTitle"
                  placeholder={m.kind()==="角色"?"角色姓名":
                    m.kind() === "时间线"
                      ? "如 2025-2-8 初见"
                      : "卡片标题"
                  }
                  value={m.active()?.title ?? ""}
                  onChange={(e) => m.update("title", e.value)}
                />
                {m.kind()==="时间线"?<Text class="dark:text-white">{dateOf(m.active()!)||"标题以年月日开头可按日期排序，未识别的排在后面"}</Text>:null}
                {m.kind()==="角色"&&m.active()?.content===""?<Action label="填入角色模板" run={m.characterTemplate}/>:null}
                <Input
                  testID="cardContent"
                  class="h-20"
                  multiline
                  placeholder="参考内容"
                  value={m.active()?.content ?? ""}
                  onChange={(e) => m.update("content", e.value)}
                />
              </View>
            )}
            {m.active()?.referenceId!==undefined&&!p.app.session.provenance.allowed(p.app.session.b(),m.active()!)?<Text class="dark:text-white">此卡来源待核对，仅保留本地资料。请在工具中查看旧卡来源。</Text>:null}
            {m.kind()==="角色"&&!m.removed()&&m.active()?.title?<Action label="高亮下一处角色名" run={()=>p.locate(m.active()?.title??"")}/>:null}
            {m.kind()==="角色"&&!m.removed()?<Character cards={m}/>:null}
            {m.kind()==="设定"&&!m.removed()?<View class="gap-2">
            <Field testID="worldGroup" placeholder="设定分组，留空移出" value={m.active()?.world?.group??""} change={group=>m.world({group})}/>
            <View class="flex-row flex-wrap gap-2">{worldTypes.map((name,type)=><Action label={((m.active()?.world?.type??5)===type?"✓ ":"")+name} run={()=>m.world({type})}/>)}</View>
            </View>:null}
            <Relations app={p.app}/>
            {m.kind()==="时间线"&&!m.removed()?<View class="gap-1">
            {(Object.keys(eventFields) as (keyof typeof eventFields)[]).map(k=><Field testID={"event-"+k} placeholder={eventFields[k]} value={m.active()?.event?.[k]??""} change={v=>m.editEvent(k,v)}/>)}
            </View>:null}

            <View class="flex-row flex-wrap gap-2">
              <Action label="返回列表" run={() => m.selected.set(null)} />
              {!m.removed() && m.kind() !== "时间线" ? (
                <View class="flex-row gap-2">
                  <Action label="卡片上移" run={() => m.move(-1)} />
                  <Action label="卡片下移" run={() => m.move(1)} />
                </View>
              ) : null}
              <Action
                tone={m.removed() ? "primary" : "danger"}
                label={m.removed() ? "恢复卡片" : "移至废稿"}
                run={m.toggle}
              />
              {!m.removed() && (m.kind() === "提示词"||m.kind()==="灵感") ? (
                <Action
                  tone="primary" label="填入模型草稿"
                  run={() => m.compose(m.active()?.content ?? "")}
                />
              ) : null}
            </View>
          </View>
        ) : (
          <View class="gap-1" style={{paddingBottom: compact() && m.results().length ? height()%40 : 0}}>
            {m.results().map((card) => (
              <Action
                row label={(m.global()&&!m.shared()?m.source(card)+" · ":"")+(m.labels().get(card)??card.title)}
                run={() => m.selected.set(card)}
              />
            ))}
          </View>
        )}
      </View>
    </Scroll>
  )}</>;
}
