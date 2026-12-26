import { cliTarget } from "../core/cliModels";
import { codeOnly } from "../core/modelProfiles";
import { StudyText } from "./StudyText";
import { studyMaterial } from "../core/studyDisplay";
import { groupSize, indexRounds } from "../core/indexRounds";
import { IndexPacing } from "./IndexPacing";
import { View, Text, Scroll, signal, cleanup } from "nsh";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
import { tasks } from "../core/writing";
import { reportText } from "../core/analysis";
import { StudyIndex } from "./StudyIndex";
import { batchLimit, studyPosition } from "../core/studyWork";
import { destination, isRemote } from "../core/providers";
import { StudyPacing } from "./StudyPacing";
import { StudyColumns, type chapterDirectory } from "./StudyColumns";

type Props = { app: ApplicationState };
function ChapterCards(props: Props) {
  const m = props.app.studio.breakdown;
  const chapters = () => props.app.session.b().chapters;
  const index = () => chapters().indexOf(m.current());
  const page = () => Math.max(0, Math.floor(index() / 8) * 8);
  return (
    <View class="gap-2">
      <Text class="text-xs text-[#655e52] dark:text-[#d8d6ca]">
        已生成 {m.plan().count - m.missing().length} / {m.plan().count} 张卡 ·
        跳过空章
      </Text>
      {m.missing().length > batchLimit ? (
        <Text class="text-xs text-[#655e52] dark:text-[#d8d6ca]">
          还有 {m.missing().length} 章待拆，每批最多 {batchLimit} 章
        </Text>
      ) : null}
      <StudyIndex app={props.app} />
      <View class="flex-row flex-wrap gap-2">
        {page() > 0 ? (
          <Action label="上页" run={() => m.choose(chapters()[page() - 1])} />
        ) : null}
        {chapters()
          .slice(page(), page() + 8)
          .map((c, i) => (
            <Action
              label={
                (c === m.current() ? "● " : "") +
                (page() + i + 1) +
                (m.plan().items.some((r) => r.chapter === c && r.analysis)
                  ? " ✓"
                  : "")
              }
              run={() => m.choose(c)}
            />
          ))}
        {page() + 8 < chapters().length ? (
          <Action label="下页" run={() => m.choose(chapters()[page() + 8])} />
        ) : null}
      </View>
      {index() >= 0 ? (
        <View class="gap-2">
          <Text class="text-base font-bold dark:text-[#faf7ef]">
            {studyPosition(index() + 1, chapters().length, m.current())}
          </Text>
          <View class="flex-row flex-wrap gap-2">
            <Action
              label={
                m.item()?.analysis ? "预览重新拆解本章" : "预览本章结构化拆解"
              }
              run={() => m.prepare("chapter")}
            />
            {m.missing().length ? (
              <Action
                label={
                  "预览待拆 " + Math.min(batchLimit, m.missing().length) + " 章"
                }
                run={() => m.prepare("next")}
              />
            ) : null}
          </View>
          <View class="gap-2 p-3 rounded bg-[#f2efe6] dark:bg-[#20393a]">
            {m
              .details()
              .split("\n\n")
              .map((line) =>
                line.startsWith("### ") ? (
                  <Text class="font-bold text-[#285650] dark:text-[#add8cd]">
                    {line.slice(4)}
                  </Text>
                ) : (
                  <Text class="text-sm dark:text-[#faf7ef]">{line}</Text>
                ),
              )}
          </View>
          <View class="flex-row flex-wrap gap-2">
            {m
              .item()
              ?.analysis?.outline.filter((o) => o.startPara)
              .map((o) => (
                <Action
                  label={"查看原文 · " + o.title + " · " + o.range}
                  run={() => m.highlight.set(m.highlight() === o.id ? 0 : o.id)}
                />
              ))}
          </View>
          {m.reference() ? (
            <Text class="text-sm dark:text-[#d8d6ca]">{m.reference()}</Text>
          ) : null}
        </View>
      ) : (
        <Text class="dark:text-[#faf7ef]">请先选择章节</Text>
      )}
    </View>
  );
}
export function Compare(props: Props & { workbench?: boolean }) {
  const m = props.app.studio.breakdown;
  const manual = signal(false);
  const empty = () => props.workbench && !indexed() && !m.ownStats().count;
  const indexed = () => m.ownStats().index.summary.indexedChapters > 0;
  return (
    <View class="gap-2">
      <View class="flex-row flex-wrap gap-4 items-center py-3 px-3.5 rounded-lg border border-[#998e7840]">
        <View class="flex-1 min-w-[190px] gap-1">
          <Text class="font-bold dark:text-white">
            已生成章节卡 {m.ownStats().index.summary.indexedChapters} /{" "}
            {m.plan().items.length} 章
          </Text>
          <Text class="text-xs text-[#655e52] dark:text-[#d8d6ca]">
            Agent
            索引按非空章节提取事件、钩子、爽点、新信息和线索。可在后台生成，独立于工作台拆解进度。
          </Text>
        </View>
        <Action
          tone="primary"
          label={
            m.unindexed().length
              ? "生成缺少的 " + m.unindexed().length + " 章"
              : "章节卡已齐"
          }
          disabled={!m.unindexed().length || m.running() || !!m.preview()}
          run={() => m.prepare("index")}
        />
      </View>
      {m.pausedIndex() && !m.running() && !m.preview() ? (
        <View class="flex-row flex-wrap items-center gap-2">
          <Text class="text-xs dark:text-white">
            排队满一分钟后自动重试，重开时也会续建。
          </Text>
          <Action compact label="继续索引" run={() => m.controlIndex(false)} />
          <Action compact label="取消续建" run={() => m.controlIndex(true)} />
        </View>
      ) : null}
      {indexed() || empty() ? (
        <View class="flex-row flex-wrap gap-2">
          <Action
            compact
            selected={!manual()}
            label="章节卡节奏"
            run={() => manual.set(false)}
          />
          <Action
            compact
            selected={manual()}
            label="手评与拆解评分"
            run={() => manual.set(true)}
          />
        </View>
      ) : null}
      {indexed() && !manual() ? (
        <IndexPacing app={props.app} />
      ) : empty() && !manual() ? (
        <Text class="text-sm text-[#655e52] dark:text-[#d8d6ca]">
          还没有章节卡。生成后可查看逐章爽点曲线、章末钩子与爽点类型分布、开篇三章，也可以和自己的作品对比节奏。
        </Text>
      ) : (
        <ManualCompare app={props.app} workbench={props.workbench} />
      )}
    </View>
  );
}
function ManualCompare(props: Props & { workbench?: boolean }) {
  const m = props.app.studio.breakdown;
  const other = () =>
    props.app.session.data().books.filter((b) => b !== props.app.session.b());
  return (
    <View class="gap-2">
      {props.workbench ? <StudyPacing app={props.app} /> : null}
      <Text class="dark:text-[#faf7ef]">
        本书 · 已评 {m.ownStats().count} 章 · 均分 {m.ownStats().average} ·
        伏笔平均回收间隔 {m.ownStats().interval} 章
      </Text>
      <Text class="text-xs text-[#655e52] dark:text-[#d8d6ca]">
        按目录顺序对齐。优先采用手评，其次取章节卡和全书报告。未评章节不计入均分。
      </Text>
      {m.ownStats().tags ? (
        <Text class="dark:text-white">{m.ownStats().tags}</Text>
      ) : null}
      <View class="flex-row flex-wrap gap-2">
        {other().map((b) => (
          <Action label={"对比 · " + m.label(b)} run={() => m.compareWith(b)} />
        ))}
      </View>
      {m.otherStats() ? (
        <View class="gap-2">
          <Text class="dark:text-white">
            {m.label(m.other()!)} · 已评 {m.otherStats()!.count} 章 · 均分{" "}
            {m.otherStats()!.average} · 伏笔平均回收间隔{" "}
            {m.otherStats()!.interval} 章
          </Text>
          {m.otherStats()!.tags ? (
            <Text class="dark:text-white">{m.otherStats()!.tags}</Text>
          ) : null}
          {m
            .matched()
            .slice(m.page() * 10, m.page() * 10 + 10)
            .map((row) => (
              <View class="gap-1 p-2 rounded bg-[#f2efe6] dark:bg-[#20393a]">
                <Text class="text-sm dark:text-[#faf7ef]">
                  第{row.no}章 · 本书　{row.left}
                </Text>
                <Text class="text-sm text-[#285650] dark:text-[#add8cd]">
                  对比书　{row.right}
                </Text>
              </View>
            ))}
          <View class="flex-row gap-2">
            {m.page() > 0 ? (
              <Action label="上一组" run={() => m.page.set(m.page() - 1)} />
            ) : null}
            {(m.page() + 1) * 10 < m.matched().length ? (
              <Action label="下一组" run={() => m.page.set(m.page() + 1)} />
            ) : null}
          </View>
        </View>
      ) : (
        <Text class="dark:text-white">
          {other().length ? "请选择另一本作品" : "另建或导入第二本书即可对比"}
        </Text>
      )}
    </View>
  );
}
function Projects(props: Props & { workbench?: boolean }) {
  const p = props.app.studio.breakdown.projects;
  return (
    <View class="gap-2">
      <Text class="text-sm dark:text-[#faf7ef]">
        从砚舟备份 ZIP 读取拆书项目。只追加所选项目，保留现有作品。
      </Text>
      <View class="flex-row flex-wrap gap-2">
        <Action label="选择砚舟拆书 ZIP" run={p.pick} />
        <Action label="导出本书拆书项目" run={p.prepare} />
      </View>
      <Text class="dark:text-white">{p.status()}</Text>
      {p.staged().map((b, i) => (
        <Action
          label={
            "另建项目 " +
            (i + 1) +
            " · " +
            b.name +
            " · " +
            b.chapters.length +
            " 章"
          }
          run={() => {
            p.add(b);
            if (props.workbench && props.app.session.b() === b)
              props.app.studio.openStudy(b);
          }}
        />
      ))}
      {p.confirming() ? (
        <View class="gap-1">
          <Text class="dark:text-[#faf7ef]">
            将导出《{props.app.session.b().name}
            》全部正文、有效结构化章节卡和对应全书报告。手填笔记与普通文字拆解请另行保存。此包仅含拆书项目，在砚舟中请选择合并导入，切勿覆盖书库。
          </Text>
          <Action label="确认导出拆书 ZIP" run={p.save} />
        </View>
      ) : null}
      {p.confirming() || p.staged().length ? (
        <Action label="取消项目交换" run={p.reset} />
      ) : null}
    </View>
  );
}
export function Breakdown(p: Props & { directory?: ReturnType<typeof chapterDirectory> }) {
  const workbench = !!p.directory;
  const m = p.app.studio.breakdown;
  const taskHeight = signal(0);
  if (!workbench) cleanup(m.windows.watch());
  const panel = () => workbench && m.view() === "章节卡" && !m.pacingOpen();
  const chapterPreview = () =>
    panel() && !!m.preview()?.jobs[0]?.source && !m.preview()?.jobs[0]?.index;
  const notice = () =>
    !m.running() && !m.pacingOpen() && !shortNotice() ? m.message() : "";
  const chapterTask = () =>
    workbench && m.view() === "章节卡" && !m.indexing() && !!m.processing();
  const shortNotice = () =>
    workbench &&
    !m.running() &&
    !m.pacingOpen() &&
    /^已保存 \d+ 份拆解结果$/.test(m.message());
  if (workbench)
    p.app.toast.bind(
      "studyDone",
      () => (shortNotice() ? m.message() : ""),
      "success",
    );
  return (
    <View class="gap-2">
      {!workbench ? (
        <Action
          label={m.open() ? "收起结构化拆书" : "结构化拆书"}
          run={() => (m.open() ? m.reset() : m.show())}
        />
      ) : null}
      {m.open() ? (
        <View class="gap-2">
          {m.running() && !m.pacingOpen() && !chapterTask() ? (
            <View
              class="flex-row flex-wrap items-center gap-2"
              onLayout={(event) => taskHeight.set(event.bounds.size.height)}
            >
              <Text class="text-sm dark:text-[#faf7ef]">
                {m.otherWindow()
                  ? "此项目正在其他窗口拆解，进度会自动更新"
                  : m.message()}
              </Text>
              {!m.otherWindow() && (!workbench || m.indexing()) ? (
                <Action compact label={m.stopLabel()} run={m.cancel} />
              ) : null}
            </View>
          ) : null}
          {!workbench ? (
            <View class="flex-row flex-wrap gap-2 items-center">
              {(["章节卡", "全书报告", "节奏对比", "项目交换"] as const).map(
                (v) => (
                  <Action
                    label={(m.view() === v ? "● " : "") + v}
                    selected={m.view() === v}
                    run={() => m.change(v)}
                  />
                ),
              )}
            </View>
          ) : null}
          {!panel() && notice() ? (
            <Text class="text-sm dark:text-[#faf7ef]">{m.message()}</Text>
          ) : null}
          {m.preview() && !m.pacingOpen() && !chapterPreview() ? (
            <ReviewBatch app={p.app} compact={workbench} />
          ) : null}
          {m.view() === "章节卡" ? (
            workbench ? (
              <StudyColumns
                directory={p.directory!}
                app={p.app}
                notice={notice()}
                review={() =>
                  chapterPreview() ? (
                    <ReviewBatch app={p.app} compact inPanel />
                  ) : null
                }
                taskHeight={
                  m.running() && !m.pacingOpen() && !chapterTask()
                    ? taskHeight() + 8
                    : 0
                }
              />
            ) : (
              <ChapterCards app={p.app} />
            )
          ) : m.view() === "节奏对比" ? (
            <Compare app={p.app} workbench={workbench} />
          ) : m.view() === "项目交换" ? (
            <Projects app={p.app} workbench={workbench} />
          ) : (
            <View class="gap-2">
              {m
                .plan()
                .sections()
                .map((part) => (
                  <View class="gap-1">
                    {!part.full ? (
                      <Text class="text-sm dark:text-[#faf7ef]">
                        {part.label} · 第{part.numbers.join("、")}
                        章，仅覆盖列出的章节。
                      </Text>
                    ) : null}
                    {part.brief ? (
                      <Text class="text-xs text-[#655e52] dark:text-[#d8d6ca]">
                        完整章节卡超过单次输入上限，本次仅使用章题、细纲、强度和节奏。
                      </Text>
                    ) : null}
                    <Action
                      label={
                        part.full ? "预览结构化全书报告" : "预览" + part.label
                      }
                      run={() =>
                        m.prepare("book", part.full ? undefined : part.key)
                      }
                    />
                    {part.review ? (
                      <StudyText text={reportText(part.review)} />
                    ) : null}
                  </View>
                ))}
              {m
                .fullText()
                .split("\n\n")
                .map((line) =>
                  line.startsWith("### ") ? (
                    <Text class="font-bold text-[#285650] dark:text-[#add8cd]">
                      {line.slice(4)}
                    </Text>
                  ) : (
                    <Text class="text-sm dark:text-[#faf7ef]">{line}</Text>
                  ),
                )}
              <Text class="text-xs dark:text-[#d8d6ca]">
                下方「导出拆书 Markdown」会合并当前有效报告与逐章结果。
              </Text>
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}

export function ReviewBatch(
  p: Props & { compact?: boolean; inPanel?: boolean },
) {
  const cursor = signal(0);
  const raw = signal(false);
  const m = p.app.studio.breakdown;
  const indexPreview = () => m.preview()?.jobs[0]?.index;
  const compact = () => p.compact && !indexPreview();
  const expanded = signal(false);
  const configured = () =>
    !!cliTarget(m.preview()?.model) ||
    (compact() && p.app.remote.canApproveStudy(m.preview()?.model ?? ""));
  function confirm() {
    const batch = m.preview();
    if (!batch) return;
    const approval = configured()
      ? p.app.remote.approveStudy(batch.model, batch.jobs.length * (indexPreview() ? 2 : 1))
      : undefined;
    return m.confirm(approval);
  }
  const visibleJobs = () =>
    indexPreview()
      ? m.preview()?.jobs.slice(cursor(), cursor() + 1)
      : m.preview()?.jobs;
  let timer: number | undefined;
  cleanup(() => clearTimeout(timer));
  return (
    <View
      class="gap-2 p-3 rounded-xl bg-[#f2efe6] dark:bg-[#282722]"
      ref={(ref) => {
        if (p.inPanel) return;
        timer = setTimeout(
          () => ref.reveal({ vertical: "nearest", animated: false }),
          16,
        );
      }}
    >
      {compact() ? (
        <View
          class={p.inPanel ? "gap-2" : "flex-row flex-wrap items-center gap-2"}
          testID="studyConfirm"
        >
          <View class="flex-row flex-wrap gap-2 items-center">
            <Text class="font-bold dark:text-white">
              {m.preview()?.estimate}
            </Text>
            <Text class="text-xs dark:text-[#d5cabb]">
              {m.preview()?.jobs.length} 次请求
            </Text>
          </View>
          <Text class="text-sm dark:text-white">
            {isRemote(m.preview()?.model) ? "发送至" : ""}
            {destination(m.preview()?.model)} ·{" "}
            {codeOnly(m.preview()?.model ?? "")}
          </Text>
          {configured() && (m.preview()?.jobs.length ?? 0) > 1 ? (
            <Text class="text-xs dark:text-[#d5cabb]">仅授权本批所选章节，按顺序逐章发送。</Text>
          ) : null}
          <View class="flex-row flex-wrap gap-2 items-center">
            <Action
              compact
              label={expanded() ? "收起材料" : "查看材料"}
              run={() => expanded.set(!expanded())}
            />
            <Action compact label="取消" run={m.cancel} />
            <Action
              compact
              tone="primary"
              label={
                isRemote(m.preview()?.model) && !configured()
                  ? "核对云端请求"
                  : !m.preview()?.jobs[0].source
                    ? "开始生成"
                    : "确认拆解"
              }
              run={confirm}
            />
          </View>
        </View>
      ) : (
        <>
          {m.preview()?.jobs[0].messages && !m.preview()?.jobs[0].source ? (
            <Text class="font-bold dark:text-white">
              将基于全部已拆解章节生成全书报告（大纲反推/人物弧线/伏笔账本/爽点曲线/编辑手记）。
            </Text>
          ) : null}
          {m.preview()?.estimate ? (
            <Text class="font-bold dark:text-white">
              {m.preview()?.estimate}
            </Text>
          ) : null}
          <Text class="dark:text-[#faf7ef]">
            确认后向{destination(m.preview()?.model)} 发送{" "}
            {indexPreview()
              ? (isRemote(m.preview()?.model) ? "最多 " : "不中断时最多 ") +
                (m.preview()?.jobs.length ?? 0) *
                  2 *
                  (isRemote(m.preview()?.model) ? 1 : indexRounds)
              : m.preview()?.jobs.length}{" "}
            次请求 · {m.preview()?.model || "请先填写模型名"}
            。将发送下列材料和拆解指令。
          </Text>
          {indexPreview() && !isRemote(m.preview()?.model) ? (
            <Text class="text-xs dark:text-white">
              本机每批最多 {groupSize} 章，每章最多尝试 {indexRounds}{" "}
              轮。整批服务故障或连续两批格式错误会暂停。退出中断不计失败，排队满一分钟后会自动检查，原稿和模型未变时重开会续建。点击停止可取消续建。
            </Text>
          ) : null}
          {indexPreview() ? (
            <Text class="text-sm dark:text-white">
              每轮请求一次，格式错误时附校验提示再试一次。后续章节会沿用前章摘要、人物名与未回收线索。{configured() ? "本批只需确认一次。" : "云端请求逐次核对。"}
            </Text>
          ) : null}
          {indexPreview() ? (
            <View class="flex-row items-center gap-2">
              <Action
                compact
                label="上一份材料"
                disabled={cursor() === 0}
                run={() => cursor.set(cursor() - 1)}
              />
              <Text class="dark:text-white">
                第 {visibleJobs()?.[0]?.number} 章
                {visibleJobs()?.[0]?.index?.truncated
                  ? " · 已截取前 40000 个字符"
                  : ""}
              </Text>
              <Action
                compact
                label="下一份材料"
                disabled={cursor() + 1 >= (m.preview()?.jobs.length ?? 0)}
                run={() => cursor.set(cursor() + 1)}
              />
            </View>
          ) : null}
        </>
      )}
      {visibleJobs()?.map((j) =>
        j.paragraphLimit ? (
          <Text class="text-sm font-bold text-[#8f432e] dark:text-[#feb897]">
            第{j.number}章共{j.paragraphLimit.total}段，本次仅发送前
            {j.paragraphLimit.sent}段
          </Text>
        ) : null,
      )}
      {!compact() || expanded() ? (
        <>
          <Scroll class="h-40">
            <View class="gap-2">
              {visibleJobs()?.map((j) => (
                <StudyText
                  text={
                    (j.index
                      ? "章节索引"
                      : j.messages
                        ? j.source
                          ? "拆书·单章拆解"
                          : "拆书·全书报告"
                        : tasks[j.task]) +
                    (j.temperature === undefined
                      ? ""
                      : " · 温度 " + j.temperature) +
                    "\n\n" +
                    (raw()
                      ? j.messages
                        ? j.messages.system + "\n\n" + j.messages.user
                        : j.text
                      : studyMaterial(j.messages?.user ?? j.text))
                  }
                />
              ))}
            </View>
          </Scroll>
          <View class="flex-row flex-wrap gap-2">
            {!compact() ? (
              <>
                <Action
                  label={
                    isRemote(m.preview()?.model) && !configured()
                      ? "核对云端请求"
                      : indexPreview()
                        ? "确认生成章节索引"
                        : m.preview()?.jobs[0].messages &&
                            !m.preview()?.jobs[0].source
                          ? "开始生成"
                          : "确认结构化生成"
                  }
                  tone="primary"
                  run={confirm}
                />
                <Action label="取消结构化生成" run={m.cancel} />
              </>
            ) : null}
            <Action
              compact
              label={raw() ? "返回材料预览" : "查看完整指令"}
              run={() => raw.set(!raw())}
            />
          </View>
        </>
      ) : null}
    </View>
  );
}
