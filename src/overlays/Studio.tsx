import {Journal} from "./Journal";
import {BookTools} from "./BookTools";
import {Revision} from "./Revision";
import {Queue} from "./Queue";
import {Breakdown} from "./Breakdown";
import {Input} from "nsh/base";
import {Skills} from "./Skills";
import {Context} from "./Context";
import { Threads } from "./Threads";
import type { ApplicationState } from "../state/application";
import {Field} from "../ui/Field";
import { View, Text, signal } from "nsh";
import { bookLabel } from "../core/identity";
import { Action } from "../ui/Action";
export function Studio(p: { app: ApplicationState }) {
  const m = p.app.studio;
  const homeAgent = () => p.app.palette.fromHome() && p.app.palette.detail() === "Agent 写作";
  const showStudy = signal(false);
  const study = () => !homeAgent() || showStudy() || m.breakdown.running();
  const model = p.app.assistant.model;
  const chat = p.app.models.scenes.chat;
  return (
    <View class="gap-2">
      {!homeAgent() || !m.opened() ? <Action
        label={m.opened() ? "收起工作台" : "拆解与写作对话"}
        run={m.toggle}
      /> : null}
      {p.app.assistant.idea()&&!m.question()?<Action label="带入模型草稿预览对话" run={()=>{
        if(!m.opened())m.toggle()
        m.question.set(p.app.assistant.idea())
        m.prepare("写作对话")
      }}/>:null}
      {m.opened() ? (
        <View class="gap-2">
          <Text class="dark:text-[#faf7ef]">{(homeAgent() ? "当前作品 · " : "拆解工作台 · 当前作品 ") + bookLabel(p.app.session.data(),p.app.session.b())}</Text>
          {homeAgent() ? <View class="gap-2">
            {chat.saved() ? <Text class="text-sm dark:text-white">对话模型 · {chat.saved()}</Text> :
              <Field testID="agentModel" value={model()} placeholder="本机模型名，兼容接口加 [v1] 前缀" change={value=>{model.set(value);m.cancel()}}/>}
          </View> : null}
          {study() ? <View class="gap-2">
          <Breakdown app={p.app}/>
          <Journal app={p.app}/>
          <Action label="选择 TXT 分章拆解" run={m.pick} />
          <Action label="选择 Markdown、Word DOCX 或 EPUB 提取文字" run={m.pick}/>
          {m.staged() ? (
            <View class="gap-1">
              <Text class="dark:text-[#faf7ef]">
                {m.staged()?.name} · 共 {m.staged()?.chapters.length} 章
              </Text>
              <Text class="dark:text-white">{m.staged()?.chapters[0].body.slice(0,120)}</Text>
              <Action label={m.context.file()?"移除本轮文件":"仅本轮带入文件文字"} run={m.attachFile}/>
              <Action label="另建拆解作品" run={m.add} />
            </View>
          ) : null}
          <View class="flex-row flex-wrap gap-2">
            <Action label="预览下一章拆解" run={() => m.prepare("拆解")} />
            <Action label="预览全书汇总" run={() => m.prepare("全书报告")} />
            <Action label="导出拆书 Markdown" run={m.report.save}/>
          </View>
          {m.report.status()?<View><Text class="dark:text-white">{m.report.status()}</Text>
          {m.report.raw()?<Input testID="reportMarkdown" readonly multiline class="h-20 text-[#282621] bg-white" value={m.report.raw()}/>:null}
          <Action label="收起导出结果" run={m.report.close}/></View>:null}
          </View> : null}
          <Text class="dark:text-[#faf7ef]">
            写作对话 · 预览最近六轮和新问题，确认后问题和回答存入本书
          </Text>
          <View class="flex-row flex-wrap gap-2">
            <Action label="新对话" run={m.newThread} />
            {m.threads().map((id, i) => (
              <Action
                label={
                  "对话 " + (i + 1) + (m.threadId() === id ? " · 当前" : "")
                }
                run={() => m.select(id)}
              />
            ))}
          </View>
          {!homeAgent() ? <View class="gap-2"><Threads app={p.app}/><Skills app={p.app}/><Context app={p.app}/></View> : null}
          <Field
            testID="studioQuestion"
            placeholder="本轮问题"
            value={m.question()}
            change={(value) => {
              m.question.set(value);
              m.cancel();
            }}
          />
          {m.question().startsWith("/") ? <View class="gap-1">
            {m.context.skills.list().filter(s=>s.enabled&&s.name.includes(m.question().slice(1).split(/\s/)[0])).map(s=>
              <Action label={"使用 /"+s.name} run={()=>{
                m.context.skills.choose(s);
                m.question.set(m.question().replace(/^\/\S*\s*/,""));
              }}/>)}
          </View>:null}
          <View class="flex-row flex-wrap gap-3">
            <Action label="预览对话输入" run={() => m.prepare("写作对话")} />
            <Action label="预览本书工具对话" run={m.previewTools}/>
          </View>
          <BookTools app={p.app}/>
          <Text class="dark:text-[#faf7ef]">{m.message()}</Text>
          {p.app.palette.detail()==="Agent 写作"?<Queue app={p.app} agent/>:null}
          {m.preview() && !m.busy() ? (
            <View class="gap-1">
              <Text class="dark:text-[#faf7ef]">
                确认后发送以下数据、模型名和任务指令到本机 127.0.0.1:11434 · {m.preview()?.model || "尚未选择模型"}
              </Text>
              <Text class="dark:text-[#faf7ef]">{m.preview()?.text}</Text>
              <Action label="确认本机生成" run={m.confirm} />
              <Action label="取消本次生成" run={m.cancel} />
            </View>
          ) : null}
          {homeAgent() ? <View class="gap-1">
            <Context app={p.app}/><Skills app={p.app}/><Threads app={p.app}/>
            <Action label={showStudy()?"收起拆书与文件":"展开拆书与文件"} run={()=>showStudy.set(!showStudy())}/>
          </View> : null}
          {[...m.history(), ...(study()?m.reports():[])].map((r) => (
            <View class="gap-1">
              <Text class="dark:text-[#faf7ef]">
                {r.turn?.question || (r.studyPart ? "章节小结" : r.task)}
              </Text>
              {r.revision?<Revision app={p.app} run={r}/>:<Text class="dark:text-[#faf7ef]">{m.historyText(r)}</Text>}
              {r.batchGoals&&!p.app.queue.next()&&!p.app.queue.planning()?<Action label="编辑这份连写计划" run={()=>p.app.queue.plan(r.batchGoals)}/>:null}
              {!r.applied&&!r.revision ? (
                <Action
                  label={r.turn ? "留作灵感卡" : "保存为参考卡"}
                  run={() => m.retain(r)}
                />
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
