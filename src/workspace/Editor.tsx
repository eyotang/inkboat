import {Paper,Pulse} from "./Paper";
import {Ghost} from "./Ghost";
import {Suggestion} from "../overlays/Suggestion";
import {Cards} from "../overlays/Cards";
import {ModelTools} from "../overlays/ModelTools";
import {Scroll,cleanup} from "nsh";
import {bookLabel} from "../core/identity";
import type { ApplicationState } from "../state/application";
import { View, Text } from "nsh";
import { Input } from "nsh/base";
import { Action, dark } from "../ui/Action";
import { splitTitle } from "../core/library";
export function Editor(p: { app: ApplicationState }) {
  let mounted = true;
  let pending:{chapter:ReturnType<ApplicationState["session"]["c"]>;before:string;source:"key"|"paste"}|null=null;
  function mark(source:"key"|"paste"){
    if(!acceptsInput())return;
    pending={chapter:c(),before:c().body,source};
  }
  const acceptsInput = () => mounted && p.app.session.ready();
  const copilot=p.app.copilot;
  cleanup(()=>{mounted=false;copilot.focus(false);p.app.closing.composing.set(false)})
  let draft: {focus():void;setSelection(start:number,end:number):void}|undefined;
  const { b, c } = p.app.session;
  const {
    version,
    query,
    replacement,
    wide,
    section,
    replaceRequest,
    replacementToken,
    replaceBook,
  } = p.app.navigation;
  return (
    <View class="flex-1">
      {section()==="参考"?<Cards app={p.app} locate={(word)=>{const range=p.app.assistant.selection.next(word);if(!range)return;draft?.focus();draft?.setSelection(range.start,range.end)}}/>:null}
      {section()==="模型草稿"?<View class="h-72 overflow-hidden pb-2"><Scroll class="flex-1"><View class="pb-8 gap-2">
      <Action label="收起模型草稿" run={()=>section.set("")}/>
      <ModelTools app={p.app}/>
      </View></Scroll></View>:null}
      {section() === "设定" ? (
        <View class="gap-2 pb-4">
          <Text class="dark:text-[#faf7ef]">作品名</Text>
          <Input
            class="h-9"
            placeholder="作品名"
            value={b().name}
            onChange={(e) =>
              p.app.manuscript.setBook("name", e.value)
            }
          />
          <Text class="dark:text-[#faf7ef]">完整章题</Text>
          <Input
            placeholder="含章号的章题"
            value={c().title}
            onChange={(e) =>
              p.app.manuscript.setChapter("title", e.value)
            }
          />
          <Text class="dark:text-[#faf7ef]">作品设定</Text>
          <Input
            class="dark:text-[#faf7ef] h-24 bg-white dark:bg-[#20393a] p-2"
            multiline
            placeholder="人物与大纲"
            testID="workNotes"
            value={b().notes}
            onChange={(e) =>
              p.app.manuscript.setBook("notes", e.value)
            }
          />
        </View>
      ) : null}
      {section() === "替换" ? (
        <View class="gap-2">
          <Input
            class="dark:text-[#faf7ef] h-9 border-b border-[#aaa397]"
            autoFocus
            testID="find"
            placeholder="查找正文"
            value={query()}
            onChange={(e) => query.set(e.value)}
          />
          <View class="flex-row gap-2 items-center flex-wrap">
            <Input
              class="dark:text-[#faf7ef] flex-1 h-9 border-b border-[#aaa397]"
              testID="replacement"
              placeholder="替换为"
              value={replacement()}
              onChange={(e) => replacement.set(e.value)}
            />
            <Action
              label="找下一处"
              run={()=>{
                const range=p.app.assistant.selection.next(query());
                if(!range)return;
                draft?.focus();draft?.setSelection(range.start,range.end);
              }}/>
            <Action
              label="本章替换"
              run={p.app.manuscript.replaceChapter}
            />
            {query() ? (
              <Action
                label={
                  replaceRequest() === replacementToken()
                    ? "确认替换 " +
                      b().chapters.filter((x) => x.body.includes(query()))
                        .length +
                      " 章"
                    : "全书替换"
                }
                run={replaceBook}
              />
            ) : null}
          </View>
        </View>
      ) : null}
      {section() === "历史" ? (
        <View>
          <View class="flex-row gap-4 items-center">
            <Text class="dark:text-[#faf7ef]">
              已留存 {c().history.length} 版
            </Text>
            <Action label="留存版本" run={p.app.manuscript.keep} />
            <Action label="恢复上版" run={() => p.app.manuscript.recover(0)} />
          </View>
          <View class="flex-row items-center gap-2">
            <Input
              testID="versionIndex"
              class="flex-1 h-9 dark:text-[#faf7ef]"
              placeholder="版本序号，1 为最新"
              value={version()}
              onChange={(e) => version.set(e.value)}
            />
            <Action
              label="恢复所选版本"
              run={() => p.app.manuscript.recover(Number(version()) - 1)}
            />
          </View>
          <Text class="dark:text-[#faf7ef]">
            {c().history[Number(version()) - 1]?.slice(0, 60) ?? ""}
          </Text>
        </View>
      ) : null}
      <Text class="text-xs text-[#81796d] dark:text-[#d8d6ca] mt-3 mb-3">
        {bookLabel(p.app.session.data(),b())}　 /　 {c().volume}
      </Text>
      <View class="flex-row gap-4">
        {splitTitle(c().title).number ? (
          <Text
            style={{
              fontFamily: "Songti SC",
              fontSize: wide() ? 26 : 21,
              lineHeight: 33,
              color: dark() ? "#faf7ef" : "#211e19",
            }}
          >
            {splitTitle(c().title).number}
          </Text>
        ) : null}
        <Input
          style={{
            flex: 1,
            fontFamily: "Songti SC",
            fontSize: wide() ? 26 : 21,
            color: dark() ? "#faf7ef" : "#211e19",
            height: 68,
            lineHeight: 33,
          }}
          multiline
          testID="chapterTitle"
          placeholder="章节名"
          value={splitTitle(c().title).name}
          onChange={(e) =>
            p.app.manuscript.rename(e.value)
          }
        />
      </View>
      {p.app.desk.prefs().quickPolish && p.app.assistant.selection.selected() && section()!=="模型草稿"?<Action label="润色选区 · 先预览" run={()=>{if(p.app.assistant.selection.selected())p.app.cards.shortcut(false)}}/>:null}
      {p.app.suggestion.valid()&&!section()?<Suggestion app={p.app}/>:null}
      {copilot.enabled()&&!section()?<View class="flex-row items-center">
        <Text class="flex-1 text-xs text-[#47675f] dark:text-[#bfd6ce]">{copilot.ghost()?"Tab 采纳 · Esc 放弃":copilot.message()||"本章行内续写 · 章末停笔触发"}</Text>
        <Action label="关闭行内续写" run={copilot.toggle}/>
      </View>:null}
      {p.app.challenge.remaining()>=0?<Text class="bg-[#923d24] text-white p-2">{p.app.challenge.remaining()?"停笔警告 · "+p.app.challenge.remaining():"本轮挑战结束 · 继续输入重新开始"}</Text>:null}
      {c().bookmark>=0?<Action label="回到本章标记" run={()=>{const at=Math.min(c().bookmark,c().body.length);draft?.focus();draft?.setSelection(at,at)}}/>:null}
      <View class="flex-1 overflow-hidden">
      <Paper app={p.app}/>
      <Input
        class="flex-1"
        style={{
          fontFamily:p.app.fonts.family()||undefined,
          fontSize: p.app.desk.prefs().fontSize,
          lineHeight: p.app.desk.prefs().lineHeight,
          color: dark() ? "#faf7ef" : "#282621",
        }}
        multiline
        testID="draft"
        ref={(ref)=>{draft=ref}}
        onLayout={(e)=>copilot.frame.set(e.bounds.size)}
        onFocus={()=>copilot.focus(true)}
        onBlur={()=>{pending=null;copilot.focus(false)}}
        onPaste={e=>{if(e.text)mark("paste")}}
        onKeyPress={e=>{if(/^(Arrow|Escape|Left|Right|Up|Down)/i.test(e.key))copilot.cancel();else if(e.key!=="Backspace")mark("key")}}
        onCompositionChange={(e)=>{if(acceptsInput()){p.app.closing.composing.set(e.composing);if(e.composing)copilot.cancel()}}}
        onSelectionChange={(e)=>{if(!acceptsInput())return;copilot.selection(e.start,e.end);p.app.assistant.selection.mark(e);p.app.paper.mark(e.start)}}
        onCaretMove={(e)=>{const {x,y}=e.bounds.origin,height=e.bounds.size.height;
          if(copilot.enabled())copilot.point.set({x,y,height});
          p.app.paper.pulse(x,y,height)}}
        placeholder="开始写作"
        value={c().body}
        onChange={(e) =>
          {if(!acceptsInput())return;const source=pending?.chapter===c()&&pending.before===c().body?pending.source:p.app.closing.composing()?"key":undefined;
          pending=null;p.app.manuscript.input(e.value,source);p.app.challenge.input();
          if(source==="key"&&!p.app.closing.composing())copilot.schedule();else copilot.cancel()}
        }
      />
      <Pulse app={p.app}/>
      {copilot.ghost()?<Ghost app={p.app} move={offset=>draft?.setSelection(offset,offset)}/>:null}
      </View>
    </View>
  );
}
