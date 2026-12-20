import { View, Text, signal, cleanup } from "nsh";
import { Button } from "nsh/base";
import { Action } from "../ui/Action";
import { Field } from "../ui/Field";
import { bookLabel } from "../core/identity";
import type { ApplicationState } from "../state/application";
import { Breakdown } from "./Breakdown";
import { Journal } from "./Journal";
import { StudyReport } from "./StudyReport";

type Props = { app: ApplicationState };

function Preview(p: Props) {
  const m = p.app.studio;
  const index = signal(0);
  const file = () => m.studyFile()!;
  const list = () => file().chapters;
  const row = () => list()[index()];
  return (
    <View class="gap-2 p-4 rounded bg-[#edf2ee] dark:bg-[#20393a]">
      <Text class="font-bold dark:text-white">{file().name} · 共 {list().length} 章</Text>
      <Text class="text-sm dark:text-white">预览 {index() + 1} / {list().length} · {row().title}</Text>
      <Text class="text-xs dark:text-[#d8d6ca]">{row().volume}</Text>
      <Text class="text-sm dark:text-white">{row().body.slice(0, 160)}{row().body.length > 160 ? "…" : ""}</Text>
      <View class="flex-row gap-3 flex-wrap">
        {index() ? <Action label="首章" run={() => index.set(0)} /> : null}
        {index() ? <Action label="上一章" run={() => index.set(index() - 1)} /> : null}
        {index() + 1 < list().length ? <Action label="下一章" run={() => index.set(index() + 1)} /> : null}
        {index() + 1 < list().length ? <Action label="末章" run={() => index.set(list().length - 1)} /> : null}
      </View>
      <Text class="text-xs dark:text-[#d8d6ca]">确认后另存为一本作品，保留原文件和同名作品。</Text>
      <View class="flex-row gap-3 flex-wrap">
        <Button class="rounded bg-[#215c50] px-3 py-2" onPress={() => m.add(true)}>
          <Text class="text-sm text-white">另建拆解作品</Text>
        </Button>
        <Action label="取消导入" run={m.discardFile} />
      </View>
    </View>
  );
}

export function StudyPage(p: Props) {
  const { studio: m, session, assistant, models } = p.app;
  const history = signal(!p.app.palette.fromHome() && p.app.palette.text().includes("拆书历史"));
  const query = signal("");
  const limit = signal(8);
  const label = (b: ReturnType<typeof session.b>) => bookLabel(session.data(), b);
  const rows = () => m.studyBooks().filter(b => label(b).includes(query().trim()));
  const preview = () => m.preview();
  cleanup(m.discardFile);
  return (
    <View class="gap-3 pb-8">
      <View class="p-4 rounded gap-2 bg-[#edf2ee] dark:bg-[#20393a]">
        <Text class="text-lg font-bold text-[#153e37] dark:text-[#faf7ef]">从一本书开始拆解</Text>
        <Text class="text-sm text-[#525d55] dark:text-[#d8d6ca]">TXT、Markdown、DOCX 或 EPUB，最大 50 MB。先在本机分章，核对后再导入。</Text>
        <View class="flex-row gap-4 flex-wrap">
          <Button class="rounded bg-[#215c50] px-4 py-2" onPress={() => {
            if (m.busy()) return;
            history.set(false);
            m.breakdown.cancel();
            void m.pick(true);
          }}>
            <Text class="text-sm text-white">选择文件</Text>
          </Button>
          {!m.studyFile() ? <Action label={history() ? "收起历史" : "拆书历史"} run={() => {
            if (m.busy()) return;
            m.breakdown.cancel();
            m.cancel();
            history.set(!history());
          }} /> : null}
        </View>
      </View>
      {m.message() ? <Text class="text-sm dark:text-white">{m.message()}</Text> : null}
      {m.studyFile() ? <Preview app={p.app} /> : history() ? (
        <View class="gap-2">
          <Field testID="studySearch" placeholder="按作品名搜索拆书历史" value={query()}
            change={s => { query.set(s); limit.set(8); }} />
          {!rows().length ? <Text class="dark:text-white">{query().trim() ? "没有匹配的拆书项目" : "暂无拆书记录，请先选择文件或拆解当前作品。"}</Text> : null}
          {rows().slice(0, limit()).map(b => (
            <View class="gap-1">
              <Action label={"继续拆书 · " + label(b)} run={() => {
                m.openStudy(b);
                history.set(false);
              }}/>
              <Text class="text-xs text-[#625e54] dark:text-[#d8d6ca]">{b.chapters.length} 章 · {b.chapters[0]?.title || "暂无章节"}</Text>
            </View>
          ))}
          {rows().length > limit() ? <Action label="显示更多项目" run={() => limit.set(limit() + 8)} /> : null}
        </View>
      ) : (
        <View class="gap-2">
          <Text class="text-base font-bold dark:text-white">当前拆书 · {label(session.b())}</Text>
          {models.scenes.analysis.saved() ?
            <Text class="text-sm dark:text-white">拆书模型 · {models.scenes.analysis.saved()}</Text> :
            <Field testID="studyModel" placeholder="本机模型名，离线笔记无需填写" value={assistant.model()}
              change={s => { assistant.model.set(s); m.cancel(); m.breakdown.cancel(); }} />}
          <Breakdown app={p.app} />
          <Journal app={p.app} />
          <StudyReport app={p.app} />
          {preview() && preview()?.task !== "写作对话" && !m.busy() ? (
            <View class="gap-1">
              <Text class="dark:text-white">确认后发送至本机 127.0.0.1:11434 · {preview()?.model || "尚未选择模型"}</Text>
              <Text class="dark:text-white">{preview()?.text}</Text>
              <Action label="确认本机生成" run={m.confirm} />
              <Action label="取消本次生成" run={m.cancel} />
            </View>
          ) : null}
          {m.reports().map(r => (
            <View class="gap-1">
              <Text class="font-bold dark:text-white">{r.studyPart ? "章节小结" : r.task}</Text>
              <Text class="dark:text-white">{m.historyText(r)}</Text>
              {!r.applied ? <Action label="保存为参考卡" run={() => m.retain(r)} /> : null}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
