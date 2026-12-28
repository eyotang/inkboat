import { OCRReview } from "./OCRReview";
import { studyPercent } from "../core/studyWork";
import { interfaceFont } from "../ui/typography";
import { historyEntry, filterHistory } from "../core/studyHistory";
import { bookDate } from "./BookArt";
import { studyImportSummary } from "../core/studyImport";
import {
  List,
  type ListRef,
  type Signal,
  Canvas,
  computed,
  signal,
  Text,
  View,
  windowSize,
} from "nsh";
import { Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { bookLabel } from "../core/identity";
import { Action, dark, feedback } from "../ui/Action";
import { Field } from "../ui/Field";
import { Glyph } from "../ui/Glyph";
import { themes } from "../core/skin";

export const ink = "text-sm text-[#413b32] dark:text-[#ebe4d8]";
export const subtle = "text-xs text-[#6c6257] dark:text-[#d5cabb]";
export const heading = "text-base font-bold text-[#322a23] dark:text-[#efeae0]";
export const card =
  "gap-3 rounded-xl border border-[#998e7840] bg-[#fbfaf6] dark:bg-[#282722]";
type Book = ReturnType<ApplicationState["session"]["b"]>;
type Props = {
  app: ApplicationState;
  enter: (owner?: Book, select?: boolean) => void;
};
function StudyResult(p: Props & { book: Book }) {
  const m = p.app.studio;
  const width = signal(600),
    stack = () => width() <= 920,
    narrow = () => width() <= 680;
  const info = computed(() =>
    studyImportSummary(p.book, m.studyProgress(p.book).state, m.reusedStudy()),
  );
  const accent = () => (dark() ? "#ffb896" : "#8c4030");
  const preview = signal(false);
  const tile = "rounded-xl border border-[#998e7835] bg-[#998e780d]";
  return (
    <View class="gap-4" onLayout={(e) => width.set(e.bounds.size.width)}>
      <View
        testID="studySuccess"
        class={
          "gap-6 rounded-[20px] border-2 border-[#998e7840] bg-[#fbfaf6] dark:bg-[#282722] " +
          (stack() ? "p-5" : "p-[30px] flex-row items-center")
        }
        style={{ borderStyle: "dashed", minHeight: 360 }}
      >
        <View
          testID="studyResultBook"
          class={
            tile +
            " p-4 items-center " +
            (stack() ? "gap-4 flex-row" : "gap-2.5 w-[180px]")
          }
        >
          <View
            class="items-center justify-center rounded-2xl border border-[#9a554326] bg-[#9a55431a]"
            style={{ width: narrow() ? 52 : 110, height: narrow() ? 52 : 110 }}
          >
            <Glyph name="books" size={narrow() ? 22 : 30} color={accent()} />
          </View>
          <View
            class={"gap-2.5 " + (stack() ? "flex-1" : "w-full items-center")}
          >
            <Text class={heading + " line-clamp-3"}>{info().title}</Text>
            <Text class={subtle}>{info().author}</Text>
            <View class="w-full flex-row flex-wrap justify-between gap-1">
              <Text class={subtle}>{info().stage}</Text>
              <Text class={subtle}>{info().progress}</Text>
            </View>
          </View>
        </View>
        <View
          testID="studyResultDetails"
          class={"gap-4 " + (stack() ? "" : "flex-1")}
        >
          {m.reusedStudy() ? (
            <Text class={ink}>已找到相同内容，沿用已有拆书项目和进度。</Text>
          ) : null}
          <Text class={ink}>{info().description}</Text>
          {p.book.studyScan ? <Text class={ink}>
            {p.book.studyScan.pages} 页 · 本机 OCR {p.book.studyScan.ocr} 页 · 未读到文字 {p.book.studyScan.blank} 页。请预览正文，若图文混排有遗漏可重新上传并选择整页识别。
          </Text> : null}
          {[0, 2].map((start) => (
            <View class={"gap-3.5 " + (narrow() ? "" : "flex-row")}>
              {info()
                .stats.slice(start, start + 2)
                .map(([key, value]) => (
                  <View
                    testID={"studyStat-" + key}
                    class={tile + " gap-1.5 p-3 " + (narrow() ? "" : "flex-1")}
                  >
                    <Text class={subtle}>{key}</Text>
                    <Text
                      class={heading}
                      style={{
                        color: key === "情感基调" ? accent() : undefined,
                      }}
                    >
                      {value}
                    </Text>
                  </View>
                ))}
            </View>
          ))}
          <View class="flex-row flex-wrap gap-2">
            {info().tags.map((tag) => (
              <Text class={subtle + " rounded-full px-3 py-1 bg-[#9a554315]"}>
                {tag}
              </Text>
            ))}
          </View>
          <View class="flex-row flex-wrap items-center gap-3">
            <Action
              label="进入拆解工作台"
              tone="primary"
              disabled={m.studyLocked() || p.app.session.failed()}
              run={() => p.enter(p.book)}
            />
            <Action label="重新上传" run={m.discardFile} />
            <Action
              label={preview() ? "收起章节预览" : "查看章节预览"}
              compact
              run={() => preview.set(!preview())}
            />
          </View>
        </View>
      </View>
      {preview() ? <Preview book={p.book} /> : null}
    </View>
  );
}

function Preview(p: { book: Book }) {
  const index = signal(0), page=signal(0);
  function chapter(i:number) {page.set(0); index.set(i);}
  const list = () => p.book.chapters,
    row = () => list()[index()];
  const chars=computed(()=>Array.from(row().body));
  const count=()=>Math.max(1,Math.ceil(chars().length/700));
  return (
    <View class={card + " p-5"}>
      <Text class={heading}>
        预览 {index() + 1} / {list().length} · {row().title}
      </Text>
      <Text class={subtle}>{row().volume}</Text>
      <Text class={ink}>
        {chars().slice(page()*700,page()*700+700).join("")}
      </Text>
      <View class="flex-row flex-wrap gap-2">
        {count()>1?<View class="flex-row flex-wrap items-center gap-2">
          <Action compact label="上页正文" disabled={!page()} run={()=>page.set(page()-1)}/>
          <Text class={subtle}>{page()+1} / {count()}</Text>
          <Action compact label="下页正文" disabled={page()+1>=count()} run={()=>page.set(page()+1)}/>
        </View>:null}
        {index() ? (
          <Action label="首章" compact run={() => chapter(0)} />
        ) : null}
        {index() ? (
          <Action label="上一章" compact run={() => chapter(index() - 1)} />
        ) : null}
        {index() + 1 < list().length ? (
          <Action label="下一章" compact run={() => chapter(index() + 1)} />
        ) : null}
        {index() + 1 < list().length ? (
          <Action
            label="末章"
            compact
            run={() => chapter(list().length - 1)}
          />
        ) : null}
      </View>
    </View>
  );
}

export function StudyHistory(p: Props & { close: () => void; query: Signal<string>; resume?: Book }) {
  const { session, studio: m, catalog } = p.app;
  const query = p.query;
  let list: ListRef | undefined;
  let resume = p.resume;
  const deletion = signal<Book | null>(null);
  const label = (b: Book) => bookLabel(session.data(), b);
  const narrow = () => windowSize().width < 620;
  const canDelete = (b: Book) =>
    b.studySource &&
    !(p.app.palette.studyWorkbench() && session.b() === b) &&
    session.data().books.includes(b) &&
    !m.studyLocked() &&
    !m.breakdown.isRunning(b) &&
    !session.failed();
  const accent = () => (dark() ? "#dfa085" : "#854333");
  // Search never re-hashes manuscripts or rebuilds analysis plans.
  const projects = computed(() =>
    m
      .studyBooks()
      .slice()
      .reverse()
      .map((b) => historyEntry(b, label(b), m.studyProgress(b)))
      .sort((a, b) => b.updated - a.updated),
  );
  const rows = computed(() => filterHistory(projects(), query()));
  const height = () =>
    Math.min(
      Math.max(128, windowSize().height - 222),
      Math.max(86, rows().length * 76),
    );
  function recycle() {
    const owner = deletion();
    if (!owner || !canDelete(owner)) return;
    catalog.recycleBook(owner);
    if (!session.data().books.includes(owner) && m.studyFile() === owner)
      m.discardFile();
    deletion.set(null);
  }
  return (
    <View class={card}>
      <View class="flex-row gap-3 items-center px-6 py-4 border-b border-[#998e7838]">
        <Text class={"flex-1 " + heading}>拆书记录</Text>
        <Button
          accessibilityLabel="关闭拆书历史"
          class="w-7 h-7 rounded-md items-center justify-center hover:bg-[#998e781a]"
          onPress={p.close}
        >
          <Glyph name="close" size={14} color={accent()} />
        </Button>
      </View>
      <View class={narrow() ? "p-3 gap-3" : "px-6 py-5 gap-4"}>
        <View class="flex-row items-center gap-3">
          <Text class={subtle}>共 {rows().length} 条记录</Text>
          <Field
            grow
            testID="studySearch"
            placeholder="搜索书名、作者、标签或编号"
            value={query()}
            change={(v) => {
              resume = undefined;
              query.set(v);
              list?.scrollToOffset({ offset: 0, animated: false });
              deletion.set(null);
            }}
          />
        </View>
        {deletion() ? (
          <View class="gap-3 rounded-md p-3 bg-[#a8372512]">
            <Text class={heading}>删除记录</Text>
            <Text class={"line-clamp-2 " + ink}>《{label(deletion()!)}》</Text>
            <Text class={ink}>
              将拆书项目、正文与笔记一同移入回收站？可在「我的作品」恢复。
            </Text>
            <View class="flex-row flex-wrap justify-end gap-2">
              <Action label="取消删除" compact run={() => deletion.set(null)} />
              <Action
                label="确认移入回收站"
                compact
                tone="destructive"
                disabled={!canDelete(deletion()!)}
                run={recycle}
              />
            </View>
          </View>
        ) : (
          <List
            testID="studyHistoryList"
            initialScrollIndex={Math.max(
              0,
              rows().findIndex((row) => row.b === resume),
            )}
            style={{ height: height() }}
            ref={(ref) => {
              list = ref;
            }}
            each={rows()}
            keyExtractor={(row) => String(row.b.localBookId)}
            estimatedItemSize={76}
            empty={() => (
              <Text class={"text-center py-8 " + subtle}>
                {query().trim() ? "没有匹配的拆书项目" : "暂无拆书记录"}
              </Text>
            )}
          >
            {(entry) => (
              <View class="h-[76px] flex-row items-center gap-2 border-b border-[#998e782d]">
                <Button
                  class={"flex-1 flex-row items-center gap-3 rounded-lg hover:bg-[#998e7814] px-2 py-2" + feedback}
                  accessibilityLabel={"继续拆书 · " + entry().title}
                  disabled={m.studyLocked()}
                  onPress={() => p.enter(entry().b)}
                >
                  <View class="flex-1 gap-1.5">
                    <Text class={"font-bold line-clamp-1 " + ink}>{entry().title}</Text>
                    <View class="flex-row items-center gap-2">
                      {entry().state === "失败" || entry().state === "拆解中" ? (
                        <Text class="text-xs font-bold" style={{color:accent()}}>{entry().state}</Text>
                      ) : null}
                      <Text class={"line-clamp-1 " + subtle}>{entry().progress}</Text>
                      {!narrow() && entry().author !== "未知作者" ? (
                        <Text class={"flex-1 line-clamp-1 " + subtle}>{entry().author}</Text>
                      ) : null}
                    </View>
                  </View>
                  {!narrow() && entry().updated ? <Text class={subtle}>{bookDate(entry().updated)}</Text> : null}
                  <Glyph name="arrowRight" size={14} color={accent()} />
                </Button>
                {entry().b.studySource ? (
                  <Button
                    testID={"studyDelete-" + entry().b.localBookId}
                    accessibilityLabel="删除"
                    class={"w-8 h-8 items-center justify-center rounded-md hover:bg-[#a8372512]" + feedback}
                    disabled={!canDelete(entry().b)}
                    onPress={() => {
                      list = undefined;
                      resume = entry().b;
                      deletion.set(resume);
                    }}
                  >
                    <Glyph name="trash" size={14} color={dark() ? "#c4baaa" : "#877f73"} />
                  </Button>
                ) : null}
              </View>
            )}
          </List>
        )}
      </View>
    </View>
  );
}

export function StudyProgress(p: { app: ApplicationState; done: number; count: number; failed?: number }) {
  const percent = () => p.count ? 100 * p.done / p.count : 0;
  return (
    <View class="flex-row items-center gap-3" testID="studyProgress">
      <Text class={ink}>拆解进度</Text>
      <View class="flex-1 h-2 rounded-full overflow-hidden bg-[#998e7838]">
        <View testID="studyProgressFill" style={{
          height: 8, minWidth: p.done ? 2 : 0, width: (percent() + "%") as `${number}%`,
          backgroundColor: dark() ? "#e0a58d" : themes[p.app.desk.prefs().paperTone].accent,
        }} />
      </View>
      <Text class={ink}>{p.done} / {p.count} 章 · {studyPercent(p.done, p.count)}</Text>
      {p.failed ? <Text class="text-sm text-[#a33928] dark:text-[#ffa78d]">{p.failed} 章失败</Text> : null}
    </View>
  );
}

export function StudySource(p: Props) {
  const { studio: m, session, desk } = p.app;
  const summary = m.breakdown.indexSummary;
  const drag = signal(false);
  const compact = () => windowSize().height < 625;
  const contentWidth = signal(900),
    stacked = () => contentWidth() <= 680 && !compact();
  const palette = () => themes[dark() ? "dark" : desk.prefs().paperTone];
  const accent = () => (dark() ? "#e0a58d" : palette().accent);
  const label = () => bookLabel(session.data(), session.b());
  function reviewCard(row: NonNullable<ReturnType<typeof m.importReview>>) {
    const go = (index: number) => {
      if (m.importReview() === row) m.reviewPage(index);
    };
    return (
      <View class={card + " p-4 gap-3"}>
        <Text class={heading}>请核对拆书记录 · 新输入尚未保存</Text>
        <Text class={subtle}>来源不明、名称不同或有多条相似记录。另建不会继承旧进度，取消将放弃本次输入。</Text>
        <Text class={ink}>本次《{row.input.name}》 · {row.input.chapters.length} 章 · {row.input.chapters[0]?.title} · {row.input.chapters[0]?.body.slice(0, 80)}</Text>
        {row.index < 0 ? (
          <Action label={"查看旧记录（" + row.records.length + "）"} run={() => go(0)} />
        ) : row.records.slice(row.index, row.index + 1).map(old => (
          <View class="gap-2">
            <Text class={heading}>旧记录 #{old.localBookId} 《{old.name}》 · {old.chapters.length} 章</Text>
            <Text class={ink}>{old.chapters[0]?.title} · {old.chapters[0]?.body.slice(0, 80)}</Text>
            <View class="flex-row flex-wrap gap-2">
              <Action label="返回本次输入" run={() => go(-1)} />
              {row.records.length > 1 ? <Action label="下一条旧记录" run={() => go((row.index + 1) % row.records.length)} /> : null}
            </View>
          </View>
        ))}
        <View class="flex-row flex-wrap gap-2">
          {row.editable ? <Action label="继续校对" run={() => { if (m.importReview() === row) row.finish("edit"); }} /> : null}
          <Action label="另建独立项目" run={() => { if (m.importReview() === row) row.finish(true); }} />
          <Action label="取消导入" run={() => { if (m.importReview() === row) m.cancelUpload(); }} />
        </View>
      </View>
    );
  }
  function pick() {
    if (m.studyLocked()) return;
    if (!m.breakdown.running()) m.breakdown.cancel();
    void m.pick(true);
  }
  return (
    <View
      class={compact() ? "gap-3" : "gap-6 px-2 py-3"}
      onLayout={(e) => contentWidth.set(e.bounds.size.width)}
    >
      <View
        class={
          "rounded-2xl border border-[#998e7840] shadow-sm " +
          (stacked() ? "" : "flex-row ") +
          (compact() ? "p-4 gap-3" : "py-6 px-7 gap-5")
        }
        style={{ backgroundColor: palette().surface }}
      >
        <View class={stacked() ? "gap-2" : "flex-1 gap-2"}>
          <Text
            class="font-bold"
            style={{
              fontSize: compact() ? 20 : stacked() ? 25 : 30,
              fontFamily: interfaceFont,
              color: palette().ink,
            }}
          >
            AI 深度拆书 · 洞察爆款逻辑
          </Text>
          <Text class={compact() ? subtle : ink}>
            上传本地小说，AI 自动提取大纲、分析节奏爽点、总结人物关系
          </Text>
        </View>
      </View>
      {session.data().books.filter(owner=>m.breakdown.notices().has(owner)).map(owner=>
        <Text class={ink}>《{bookLabel(session.data(),owner)}》{m.breakdown.notices().get(owner)}</Text>
      )}
      {summary().books > 1 && summary().rounds ? (
        <View class={card + " px-4 py-3 gap-1"} testID="studyMixedSummary">
          <Text class={heading}>
            本机索引 · {summary().books} 本书 · {summary().rounds} 批
          </Text>
          <Text class={ink}>
            已保存 {summary().completed} 章 · 重新排队 {summary().retried} 次 · 达到重试上限 {summary().givenUp} 章
          </Text>
          {summary().completed ? (
            <Text class={subtle}>
              {summary().input + summary().output
                ? "已保存章节用量 · 输入 " + summary().input + " · 输出 " + summary().output + " tokens" + (summary().missing ? "（部分请求未报告用量）" : "")
                : "模型未报告已保存章节的用量"}
            </Text>
          ) : null}
        </View>
      ) : null}
      {m.breakdown.active().map((task) => (
        <View class={card + " flex-row flex-wrap items-center gap-3 p-4"}>
          <View class="flex-1 gap-1">
            <Text class={heading}>
              《{bookLabel(session.data(), task.owner)}》
              {task.indexing
                ? task.processing() ? "正在后台生成章节索引" : "章节索引已排队"
                : "正在后台拆解"}
            </Text>
            <Text class={subtle}>{task.message()}</Text>
            {!task.indexing ? <StudyProgress app={p.app} done={m.studyProgress(task.owner).done} count={m.studyProgress(task.owner).count} /> : null}
          </View>
          <Action
            compact
            label="返回拆解工作台"
            disabled={m.studyLocked()}
            testID={"studyTask-" + task.owner.localBookId}
            run={() => p.enter(task.owner)}
          />
        </View>
      ))}
      {m.studyFile() ? (
        <StudyResult app={p.app} enter={p.enter} book={m.studyFile()!} />
      ) : m.importReview() ? (
        reviewCard(m.importReview()!)
      ) : m.ocrReview() ? (
        <OCRReview row={m.ocrReview()!} cancel={m.cancelUpload} name={m.studyStep().name} />
      ) : m.readingStudy() ? (
        <View class={card + " p-6 items-center"}>
          <Text class={heading}>{m.studyStep().name || "正在读取文件..."}</Text>
          <View class="w-full h-2 rounded-full overflow-hidden bg-[#998e7826]">
            <View
              class="h-2 rounded-full"
              style={{
                width: `${m.studyStep().percent}%` as const,
                backgroundColor: accent(),
              }}
            />
          </View>
          <View class="w-full flex-row justify-between">
            <Text class={subtle}>{m.studyStep().stage}</Text>
            <Text class={subtle}>{m.studyStep().percent}%</Text>
          </View>
          <Text class={subtle}>
            全书在本机解析章节结构，创建后进入工作台发起 AI 拆解。
          </Text>
          <Action
            label="取消上传"
            disabled={!m.studyStep().cancellable}
            run={m.cancelUpload}
          />
        </View>
      ) : (
        <View
          testID="studyUpload"
          class="rounded-2xl border-2"
          style={{
            backgroundColor: palette().surface,
            borderStyle: "dashed",
            borderColor: drag() ? accent() : "#998e7850",
          }}
          onFileDragEnter={() => drag.set(true)}
          onFileDragLeave={() => drag.set(false)}
          onFileDrop={(e) => {
            drag.set(false);
            if (e.links.length || e.uris.length !== 1) {
              m.message.set("请一次拖入一个本地文档，暂不支持链接");
              return;
            }
            if (!m.breakdown.running()) m.breakdown.cancel();
            void m.pick(true, e.uris[0]);
          }}
        >
          <Button
            class={
              "rounded-2xl items-center justify-center gap-3 px-4 hover:bg-[#998e780f]" +
              feedback
            }
            style={{ minHeight: compact() ? 220 : 355 }}
            disabled={m.studyLocked()}
            onPress={pick}
          >
            <View
              class="rounded-full items-center justify-center"
              style={{
                width: compact() ? 48 : 80,
                height: compact() ? 48 : 80,
                backgroundColor: accent() + "19",
              }}
            >
              <Canvas
                class="w-9 h-9"
                draw={(ctx) => {
                  ctx.strokeStyle = accent();
                  ctx.lineWidth = 2.4;
                  ctx.lineJoin = "round";
                  ctx.lineCap = "round";
                  ctx.beginPath();
                  ctx.moveTo(11, 27);
                  ctx.bezierCurveTo(1, 27, 1, 13, 10, 13);
                  ctx.bezierCurveTo(12, 2, 27, 4, 28, 15);
                  ctx.bezierCurveTo(36, 16, 35, 27, 25, 27);
                  ctx.moveTo(18, 30);
                  ctx.lineTo(18, 16);
                  ctx.moveTo(12.5, 21.5);
                  ctx.lineTo(18, 16);
                  ctx.lineTo(23.5, 21.5);
                  ctx.stroke();
                }}
              />
            </View>
            <Text class={heading}>
              {drag() ? "松开以解析文件" : "点击或拖拽文件到此处"}
            </Text>
            <Text
              class={
                "px-3 py-1.5 rounded-full bg-[#998e7815] text-center " + subtle
              }
            >
              TXT、Markdown、DOCX、EPUB 限 50 MB。PDF 按校对后正文计，UTF-8 上限 8 MiB，源文件读取上限 50 MiB。PNG、JPEG、WebP、DOC 限 8 MiB。本机解析，不上传。
            </Text>
            <View
              class="rounded-md px-5 py-2"
              style={{ backgroundColor: palette().accent }}
            >
              <Text class="text-sm text-white font-bold">选择文件</Text>
            </View>
            <Text class={subtle}>自动分章，扫描页使用本机 OCR</Text>
          </Button>
          <View class="flex-row flex-wrap gap-2 p-3 items-center">
            <Action compact label="PDF 整页识别" selected={m.forceOCR()} run={()=>m.forceOCR.set(!m.forceOCR())}/>
            <Text class={subtle+" flex-1"}>{m.forceOCR()?"每页重新识别，耗时较长":"优先提取文字，无文本页自动识别"}</Text>
          </View>
        </View>
      )}
      {!session.untouched() &&
      !m.studyFile() &&
      (!m.busy() || m.breakdown.otherWindow()) ? (
        <View class={card + " flex-row flex-wrap p-4 items-center"}>
          <View class="flex-1 gap-1">
            <Text class={heading}>当前作品 · {label()}</Text>
            <Text class={subtle}>也可直接拆解书架中的当前作品</Text>
          </View>
          <Action
            label="筛选与选章"
            compact
            run={() => p.enter(session.b(), true)}
          />
          <Action
            label="进入拆解工作台"
            compact
            run={() => p.enter(session.b())}
          />
        </View>
      ) : null}
    </View>
  );
}
