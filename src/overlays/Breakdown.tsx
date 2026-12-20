import { View, Text } from "nsh";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
import { tasks } from "../core/writing";
import { reportText } from "../core/analysis";
import { StudyIndex } from "./StudyIndex";
import { batchLimit, studyPosition } from "../core/studyWork";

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
function Compare(props: Props) {
  const m = props.app.studio.breakdown;
  const other = () =>
    props.app.session.data().books.filter((b) => b !== props.app.session.b());
  return (
    <View class="gap-2">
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
function Projects(props: Props) {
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
          run={() => p.add(b)}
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
export function Breakdown(p: Props) {
  const m = p.app.studio.breakdown;
  return (
    <View class="gap-2">
      <Action
        label={m.open() ? "收起结构化拆书" : "结构化拆书"}
        run={() => (m.open() ? m.reset() : m.show())}
      />
      {m.open() ? (
        <View class="gap-2">
          {m.running() ? (
            <View class="gap-1">
              <Text class="text-sm dark:text-[#faf7ef]">{m.message()}</Text>
              <Action label="停止后续生成并丢弃本次返回" run={m.cancel} />
            </View>
          ) : null}
          <View class="flex-row flex-wrap gap-2">
            {(["章节卡", "全书报告", "节奏对比", "项目交换"] as const).map(
              (v) => (
                <Action
                  label={(m.view() === v ? "● " : "") + v}
                  run={() => m.change(v)}
                />
              ),
            )}
          </View>
          {m.view() === "章节卡" ? (
            <ChapterCards app={p.app} />
          ) : m.view() === "节奏对比" ? (
            <Compare app={p.app} />
          ) : m.view() === "项目交换" ? (
            <Projects app={p.app} />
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
                      <Text class="text-sm dark:text-[#faf7ef]">
                        {reportText(part.review)}
                      </Text>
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
          {!m.running() ? (
            <Text class="text-sm dark:text-[#faf7ef]">{m.message()}</Text>
          ) : null}
          {m.preview() ? (
            <View class="gap-2 p-3 rounded bg-[#f2efe6] dark:bg-[#20393a]">
              {m.preview()!.estimate ? (
                <Text class="font-bold dark:text-white">
                  {m.preview()!.estimate}
                </Text>
              ) : null}
              <Text class="dark:text-[#faf7ef]">
                确认后向本机 127.0.0.1:11434 发送 {m.preview()!.jobs.length}{" "}
                次请求 · {m.preview()!.model || "请先填写本机模型名"}
                。每次发送下列材料和任务指令。
              </Text>
              {m.preview()!.jobs.map((j) => (
                <Text class="text-sm dark:text-[#faf7ef]">
                  {tasks[j.task] + "\n" + j.text}
                </Text>
              ))}
              <View class="flex-row flex-wrap gap-2">
                <Action label="确认结构化生成" run={m.confirm} />
                <Action label="取消结构化生成" run={m.cancel} />
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
