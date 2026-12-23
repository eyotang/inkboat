import { interfaceFont } from "../ui/typography";
import { TopCard } from "../ui/TopPrompt";
import { View, Text, Scroll, computed, signal, windowSize } from "nsh";
import { Button, Input } from "nsh/base";
import type { ApplicationState } from "../state/application";
import {
  versionTime,
  versionSource,
  versionWords,
  type VersionMeta,
} from "../core/chapterVersions";
import { historyDiff } from "../core/historyDiff";
import { createChapterHistory } from "../state/chapterHistory";
import { Action, dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { themes } from "../core/skin";

const line = " border-[#998e7848]";
const ink = " text-[#26211d] dark:text-[#eee9df]";
const serif = { fontFamily: interfaceFont };
const muted = " text-[#60584f] dark:text-[#c0b5aa]";
const small = "text-xs" + muted;
const heading = "text-base font-bold" + ink;
const glass = " bg-[#f9f8f6eb] dark:bg-[#292722e0]";
const danger = "#a04432",
  success = "#566850";
const shortcut =
  "h-8 px-1.5 justify-center rounded-md hover:bg-[#9587781a] disabled:opacity-50" +
  feedback;
const info = (v?: VersionMeta | null) =>
  [
    versionSource(v),
    v?.remoteVersion ? "正文 v" + v.remoteVersion : "",
    v?.modelCode ? "模型 " + v.modelCode : "",
  ]
    .filter(Boolean)
    .join("    ");

function Difference(p: { before: string; after: string }) {
  const rows = computed(() => historyDiff(p.before, p.after));
  const hasChanges = computed(() => rows().some((r) => r.type !== "same"));
  const size = 96,
    page = signal(0);
  const pages = () => Math.ceil(rows().length / size);
  const index = () => Math.max(0, Math.min(pages() - 1, page()));
  const visible = computed(() =>
    rows().slice(index() * size, (index() + 1) * size),
  );
  return (
    <View class="gap-2.5">
      <View class="flex-row gap-2 h-[16.5px] items-center flex-wrap">
        <View
          class="rounded-full w-2 h-2"
          style={{ backgroundColor: danger }}
        />
        <Text class={small}>历史版本</Text>
        <View
          class="rounded-full w-2 h-2 ml-1"
          style={{ backgroundColor: success }}
        />
        <Text class={small}>当前正文</Text>
      </View>
      {!hasChanges() ? (
        <Text class={"text-sm py-8 text-center" + muted}>两版正文没有差异</Text>
      ) : (
        <>
          {pages() > 1 ? (
            <View class="flex-row gap-2 items-center flex-wrap">
              <Action
                compact
                label="上一页"
                disabled={index() === 0}
                run={() => page.set(index() - 1)}
              />
              <Text class={small}>
                {index() + 1} / {pages()}
              </Text>
              <Action
                compact
                label="下一页"
                disabled={index() === pages() - 1}
                run={() => page.set(index() + 1)}
              />
              <Action
                compact
                label="首处差异"
                run={() =>
                  page.set(
                    Math.floor(
                      rows().findIndex((row) => row.type !== "same") / size,
                    ),
                  )
                }
              />
            </View>
          ) : null}
          <View
            class={"border rounded-lg overflow-hidden" + line}
            testID="historyLines"
          >
            {visible().map((row, index, page) => {
              const removed = row.type === "removed",
                added = row.type === "added";
              const color = removed
                ? " text-[#783222] dark:text-[#ffbaab]"
                : added
                  ? " text-[#314d38] dark:text-[#a5dfb8]"
                  : muted;
              const strong = removed
                ? "bg-[#a0443266] dark:bg-[#df53477e]"
                : "bg-[#56685066] dark:bg-[#44aa7180]";
              return (
                <View
                  class={
                    "flex-row items-start border-[#302a2410] gap-2 px-2.5 py-1.5" +
                    (index + 1 < page.length ? " border-b" : "") +
                    (removed
                      ? " bg-[#a0443233] dark:bg-[#b7473647]"
                      : added
                        ? " bg-[#56685033] dark:bg-[#4d9e6c47]"
                        : "")
                  }
                >
                  {removed || added ? (
                    <View
                      class="absolute inset-y-0 left-0 w-[3px]"
                      style={{ backgroundColor: removed ? danger : success }}
                    />
                  ) : null}
                  <Text
                    class="text-xs font-bold"
                    style={{
                      width: windowSize().width < 720 ? 12 : 24,
                      fontFamily: "Menlo",
                      color: removed ? danger : success,
                    }}
                  >
                    {removed ? "-" : added ? "+" : " "}
                  </Text>
                  <Text
                    class={"leading-5 " + small}
                    style={{
                      width: windowSize().width < 720 ? 24 : 42,
                      fontFamily: "Menlo",
                    }}
                  >
                    {row.oldLine ?? ""}
                  </Text>
                  <Text
                    class={"leading-5 " + small}
                    style={{
                      width: windowSize().width < 720 ? 24 : 42,
                      fontFamily: "Menlo",
                    }}
                  >
                    {row.newLine ?? ""}
                  </Text>
                  <Text
                    class={
                      "flex-1 text-[13px] leading-[21px]" +
                      (removed || added ? color : ink)
                    }
                    style={serif}
                  >
                    {row.segments
                      ? row.segments.map((s) => (
                          <Text class={s.changed ? strong : ""}>{s.text}</Text>
                        ))
                      : row.text || " "}
                  </Text>
                </View>
              );
            })}
          </View>
        </>
      )}
    </View>
  );
}
function Review(p: { meta: VersionMeta | null }) {
  const review = () => p.meta?.reviewSnapshot;
  return (
    <View class="gap-2">
      <Text class={"text-[11px] leading-[15px]" + muted}>{info(p.meta)}</Text>
      {review() ? (
        <View class="rounded-lg p-3 gap-1 bg-[#a0473214]">
          <Text class={"text-sm font-bold" + ink}>当时审稿结果</Text>
          <Text class={small}>
            {review()!.requiresAction ? "需要确认" : "仅修改建议"} ·{" "}
            {review()!.issues.length} 项
          </Text>
          {review()!.issues.map((issue) => (
            <Text class={small}>
              {issue.blocking ? "需确认" : "建议"} · {issue.message}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}
export function History(p: { app: ApplicationState }) {
  const { app } = p;
  const {
    c,
    versions,
    current,
    input,
    selected,
    previous,
    comparing,
    locked,
    generating,
    protectedDraft,
    close,
    cancel,
    confirm,
    request,
    recover,
    select,
    keep,
  } = createChapterHistory(app);
  const theme = () => themes[dark() ? "dark" : app.desk.prefs().paperTone];
  type Bounds = { x: number; y: number; width: number; height: number };
  const resized = signal<Bounds | null>(null);
  const bounds = computed(() => {
    const { width: w, height: h } = windowSize();
    const saved = resized();
    const width = Math.min(
      w - 32,
      saved?.width ?? Math.max(720, Math.min(1360, w * 0.92)),
    );
    const height = Math.min(
      h - 32,
      saved?.height ?? Math.max(480, Math.min(900, h * 0.86)),
    );
    return {
      width,
      height,
      x: Math.min(saved?.x ?? (w - width) / 2, w - width - 16),
      y: Math.min(saved?.y ?? (h - height) / 2, h - height - 16),
    };
  });
  const width = () => bounds().width;
  const height = () => bounds().height;
  let start: (Bounds & { pointerX: number; pointerY: number }) | null = null;
  function resize(dx: number, dy: number) {
    if (!start) return;
    const { x, y, width, height } = start;
    const w = Math.min(windowSize().width - 32, Math.max(720, width + dx));
    const h = Math.min(windowSize().height - 32, Math.max(480, height + dy));
    resized.set({ x, y, width: w, height: h });
  }
  const narrow = () => width() < 720;
  const short = () => height() < 540;
  function tab(label: string, diff: boolean) {
    return (
      <Button
        testID={diff ? "historyDiff" : "historyPreview"}
        disabled={!current() && diff}
        selected={comparing() === diff}
        class={
          "justify-center items-center rounded-md h-[26.5px] px-2.5" +
          feedback +
          (comparing() === diff ? glass + " shadow-sm" : "")
        }
        onPress={() => comparing.set(diff)}
      >
        <Text
          style={serif}
          class={"text-xs" + (comparing() === diff ? ink : muted)}
        >
          {label}
        </Text>
      </Button>
    );
  }
  return (
    <View class="absolute inset-0 items-center justify-center">
      <View
        class="absolute inset-0 bg-[#00000061]"
        style={{
          backdropFilter: "blur(3px)",
          maskImage: "linear-gradient(#fff, #fff)",
        }}
        onPress={() => (confirm() ? cancel() : close())}
      />
      <View
        testID="historyModal"
        class={"absolute rounded-lg shadow-xl border" + line}
        style={{
          left: bounds().x,
          top: bounds().y,
          width: width(),
          height: height(),
          backgroundColor:
            theme().name === themes.new.name ? "#e8e6e2" : theme().paper,
        }}
      >
        <View
          class={
            "flex-row items-center pl-3.5 pr-2 border-b gap-3 h-[46px]" + line
          }
        >
          <View
            class="w-1 h-4 rounded"
            style={{ backgroundColor: theme().accent }}
          />
          <Text
            class={"flex-1 text-[18px] font-bold" + ink}
            style={{ ...serif, letterSpacing: 1.8, numberOfLines: 1 }}
          >
            {c().title || "当前章节"} · 历史版本
          </Text>
          <Button
            testID="historyClose"
            accessibilityLabel="收起历史"
            class={
              "h-8 w-8 items-center justify-center hover:bg-[#9989781c] rounded-lg" +
              feedback
            }
            onPress={close}
          >
            <Glyph name="close" size={14} color={theme().secondary} />
          </Button>
        </View>
        <View
          class={
            "flex-1" + (narrow() ? " gap-2 p-2" : " flex-row gap-4 px-3.5 py-3")
          }
        >
          <View
            class="group gap-2"
            testID="historyColumn"
            style={
              narrow()
                ? { height: short() ? 108 : 157 }
                : { width: Math.min(320, Math.round(width() * 0.34)) }
            }
          >
            {versions().length ? (
              <Scroll class="flex-1" horizontal={narrow()} testID="historyList">
                <View class={(narrow() ? "flex-row" : "pr-1.5") + " gap-2.5"}>
                  {versions().map(({ body, meta, index }, i) => (
                    <Button
                      class={
                        "p-3 rounded-[10px] border hover:border-[#a45f47]" +
                        feedback +
                        glass +
                        (i === selected()
                          ? " border-[#783529] dark:border-[#edb194] shadow-md"
                          : line)
                      }
                      testID={"historyItem-" + i}
                      selected={i === selected()}
                      style={narrow() ? { width: 238 } : {}}
                      onPress={() => select(String(i + 1))}
                    >
                      <View class="flex-row items-center gap-2 h-[18px]">
                        <Text
                          style={{ numberOfLines: 1 }}
                          class={"flex-1 text-[13px] font-bold" + ink}
                        >
                          {meta?.versionName || "本地快照 " + (i + 1)}
                        </Text>
                        <Text class={small}>
                          {versionWords(body)} 字
                          {c().formats?.[index] ? " · 排版" : ""}
                        </Text>
                      </View>
                      <View class="flex-row gap-2 justify-between h-[16.5px]">
                        <Text
                          style={{ numberOfLines: 1 }}
                          class={small + " flex-1"}
                        >
                          {versionSource(meta)}
                        </Text>
                        <Text class={small}>
                          {versionTime(meta?.createdAt)}
                        </Text>
                      </View>
                      {narrow() && short() ? null : (
                        <>
                          {meta?.remoteVersion || meta?.modelCode ? (
                            <Text
                              style={{ numberOfLines: 1 }}
                              class={"text-[11px]" + muted}
                            >
                              {[
                                meta?.remoteVersion
                                  ? "正文 v" + meta.remoteVersion
                                  : "",
                                meta?.modelCode,
                              ]
                                .filter(Boolean)
                                .join("    ")}
                            </Text>
                          ) : null}
                          <Text
                            style={{ numberOfLines: 1, lineHeight: 16.5 }}
                            class={small}
                          >
                            {meta?.remark || "无备注"}
                          </Text>
                          <Text
                            style={{
                              numberOfLines: narrow() ? 1 : undefined,
                              lineHeight: 19.2,
                            }}
                            class={"text-xs mt-2" + muted}
                          >
                            {body.slice(0, 80).replace(/\s+/g, " ") ||
                              "无内容预览"}
                          </Text>
                        </>
                      )}
                    </Button>
                  ))}
                </View>
              </Scroll>
            ) : (
              <View class="flex-1 items-center justify-center">
                <Text class={"text-sm" + muted}>暂无历史版本</Text>
              </View>
            )}
            <View
              class={
                "flex-row gap-1 items-center" +
                (narrow()
                  ? ""
                  : " opacity-0 group-hover:opacity-100 focus-within:opacity-100")
              }
            >
              {versions().length ? (
                <Input
                  class={"flex-1 h-7 border-b px-1 text-xs" + line + ink}
                  testID="versionIndex"
                  placeholder="版本序号"
                  value={input()}
                  onChange={(e) => select(e.value)}
                />
              ) : null}
              <Button class={shortcut} disabled={locked()} onPress={keep}>
                <Text class={small}>留存版本</Text>
              </Button>
              <Button
                class={shortcut}
                disabled={previous() < 0 || locked()}
                onPress={() => request(previous())}
              >
                <Text class={small}>恢复上版</Text>
              </Button>
            </View>
          </View>
          <View
            class={
              "flex-1 rounded-[10px] border overflow-hidden" + line + glass
            }
          >
            <View
              testID="historyHeader"
              class={
                "flex-row items-center gap-2.5 border-b" +
                line +
                (narrow() ? " px-2 py-2" : " px-4 py-3.5")
              }
            >
              {width() >= 900 ? (
                <Text class={"flex-1 " + heading} style={serif}>
                  {comparing() ? "与当前正文对比" : "版本内容预览"}
                </Text>
              ) : null}
              <View
                class={
                  "flex-row p-0.5 items-center rounded-lg border bg-[#9587780f]" +
                  line
                }
              >
                {tab("内容预览", false)}
                {tab("与当前对比", true)}
              </View>
              {width() < 900 ? <View class="flex-1" /> : null}
              <Button
                accessibilityLabel="恢复所选版本"
                testID="historyRestore"
                disabled={!current() || locked()}
                onPress={() => request(selected())}
                class={
                  "rounded-md items-center justify-center shadow-sm" + feedback
                }
                style={{
                  backgroundColor:
                    theme().name === themes.new.name
                      ? "#703629"
                      : theme().accent,
                  width: narrow() ? 92 : 112,
                  height: narrow() ? 32 : 38,
                  opacity: !current() || locked() ? 0.48 : 1,
                }}
              >
                <Text class="text-white text-sm font-bold" style={serif}>
                  恢复此版本
                </Text>
              </Button>
            </View>
            {generating() || protectedDraft() ? (
              <Text class={"px-4 py-2 border-b " + small + line}>
                {generating()
                  ? "正文生成期间可以查看和对比历史版本，暂停生成后才能恢复。"
                  : "当前章节受保护，仅可查看或对比历史版本。"}
              </Text>
            ) : null}
            {current() ? (
              <Scroll class="flex-1" testID="historyBody">
                <View class="gap-2.5 p-4">
                  <Review meta={current().meta} />
                  {comparing() ? (
                    <Difference before={current().body} after={c().body} />
                  ) : (
                    <Text
                      testID="historyText"
                      class={"text-base leading-[29px]" + ink}
                      style={serif}
                    >
                      {current().body || "该版本没有正文内容。"}
                    </Text>
                  )}
                </View>
              </Scroll>
            ) : (
              <View class="flex-1 justify-center items-center">
                <Text class={"text-sm" + muted}>请选择一个历史版本查看</Text>
              </View>
            )}
          </View>
        </View>
        <View
          class={
            "absolute -right-2 -bottom-2 w-[26px] h-[26px] rounded-full shadow-sm items-center justify-center" +
            glass
          }
          testID="historyResize"
          style={{ cursor: "nwse-resize" }}
          onPanStart={(e) => {
            start = { ...bounds(), pointerX: e.origin.x, pointerY: e.origin.y };
          }}
          onMouseMove={(e) => {
            if (start && e.pressedButton === "left")
              resize(
                e.pagePosition.x - start.pointerX,
                e.pagePosition.y - start.pointerY,
              );
          }}
          onPanEnd={(e) => {
            resize(
              e.cancelled ? 0 : e.translation.x,
              e.cancelled ? 0 : e.translation.y,
            );
            start = null;
          }}
        >
          <View class="gap-0.5" style={{ transform: [{ rotate: "-45deg" }] }}>
            <View
              class="h-px w-3"
              style={{ backgroundColor: theme().secondary }}
            />
            <View
              class="h-px w-3"
              style={{ backgroundColor: theme().secondary }}
            />
          </View>
        </View>
      </View>
      {confirm() ? (
        <View class="absolute inset-0 items-center">
          <View class="absolute inset-0 bg-[#00000080]" onPress={cancel} />
          <TopCard
            testID="historyPrompt"
            class={"p-3 rounded shadow-xl gap-3 border" + line}
            style={{
              width: Math.min(420, width() - 18),
              backgroundColor: dark() ? theme().surface : "#fbfaf6f2",
            }}
          >
            <View class="flex-row items-center h-6">
              <Text class={"flex-1 text-[18px] font-bold" + ink} style={serif}>
                恢复历史版本
              </Text>
              <Button
                accessibilityLabel="关闭此对话框"
                class={
                  "w-6 h-6 items-center justify-center rounded hover:bg-[#9587781a]" +
                  feedback
                }
                onPress={cancel}
              >
                <Glyph name="close" size={12} color={theme().secondary} />
              </Button>
            </View>
            <View class="flex-row gap-3 items-center">
              <View class="w-6 items-center">
                <Glyph name="circleExclamation" size={21} color="#986d37" />
              </View>
              <Text class={"flex-1 text-sm leading-6" + muted} style={serif}>
                恢复会用该历史版本覆盖当前章节正文，当前正文将被替换，是否继续？
              </Text>
            </View>
            {current()?.meta?.title && current().meta?.title !== c().title ? (
              <Text class={small}>
                章名也将恢复为「{current().meta?.title}」。
              </Text>
            ) : null}
            <View class="flex-row justify-end gap-3">
              <Button
                accessibilityLabel="取消恢复"
                class={
                  "w-[60px] h-8 items-center justify-center rounded-lg border border-[#b8b1a7] bg-[#9587780d] hover:bg-[#95877825]" +
                  feedback
                }
                onPress={cancel}
              >
                <Text class={"text-sm font-bold" + ink}>取消</Text>
              </Button>
              <Button
                testID="historyConfirm"
                accessibilityLabel="确认恢复"
                class={
                  "w-[60px] h-8 items-center justify-center rounded-lg shadow-sm bg-[#73362b] hover:opacity-90" +
                  feedback
                }
                onPress={recover}
                disabled={locked()}
              >
                <Text class="text-white text-sm font-bold">恢复</Text>
              </Button>
            </View>
          </TopCard>
        </View>
      ) : null}
    </View>
  );
}
