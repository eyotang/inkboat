import {chapterWords} from "../core/wordCount";
import { Scroll, Text, View, windowSize } from "nsh";
import { Input, Dialog } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
import { colors } from "./Skin";

export function SectionInfoDialog(p: {
  app: ApplicationState;
  saved: (volume: string, created: boolean) => void;
}) {
  const app = p.app,
    m = app.order.info;
  const tint = () => colors(app);
  const heading = () => (m.chapter() ? "编辑章节" : "分卷信息");
  const field =
    "rounded-md border border-[#98876d66] px-3 bg-[#fffc] dark:bg-[#26241e]";
  const text = "text-sm text-[#453e34] dark:text-[#eee6de]";
  const small = "text-xs text-[#827666] dark:text-[#c7b9a6]";
  const composing = app.closing.composing;
  const composition = (e: { composing: boolean }) => composing.set(e.composing);
  const blocked = () => m.busy() || composing();
  const save = () => {
    const created = !m.target();
    const volume = m.save();
    if (volume !== undefined) p.saved(volume, created);
  };
  const suggest = (kind: "title" | "summary" | "outline" | "expand") =>
    void m.suggest(kind, app.assistant.model());
  const hints = (kind: "beats" | "characters") => (
    <View class="gap-2">
      <Text class={text}>
        {kind === "beats"
          ? "情节拍子 · 每行一条，最多 8 条"
          : "出场人物 · 每行一位，最多 12 位"}
      </Text>
      <Input
        testID={"section-" + kind}
        class={field + " h-16 py-2"}
        style={{ color: tint().ink }}
        multiline
        value={m[kind]()}
        onChange={(e) => m[kind].set(e.value)}
        onCompositionChange={composition}
      />
    </View>
  );
  return (
    <Dialog
      open
      animation="fade"
      accessibilityLabel={heading()}
      class="m-auto rounded-xl border border-[#998e783b] shadow-md"
      backdropClass="bg-[#22180b55]"
      style={{
        width: Math.min(600, windowSize().width - 28),
        backgroundColor: tint().surface,
      }}
      onOpenChange={(e) => {
        if (!e.open && !blocked()) m.close();
      }}
    >
      <View class="flex-row items-center gap-3 px-5 py-3 border-b border-[#96867533]">
        <Text class="flex-1 text-base font-bold" style={{ color: tint().ink }}>
          {heading()}
        </Text>
        {m.chapter() ? (
          <Text class={small}>
            {chapterWords(m.chapter()!,app.desk.prefs())} 字
          </Text>
        ) : null}
      </View>
      <Scroll style={{ maxHeight: Math.max(100, windowSize().height - 185) }}>
        <View class="p-5 gap-3">
          {m.chapter() ? (
            <View class="gap-2">
              <Text class={text}>所属分卷</Text>
              <View class="flex-row flex-wrap gap-2">
                {app.order.volumes().map((v, i) => (
                  <Action
                    testID={"section-volume-option-" + i}
                    compact
                    label={v || "未分卷"}
                    selected={m.volume() === v}
                    run={() => m.volume.set(v)}
                  />
                ))}
              </View>
            </View>
          ) : null}
          <View class="gap-2">
            <View class="flex-row items-center gap-2">
              <Text class={"flex-1 " + text}>
                {m.chapter() ? "章节名称" : "分卷名称"}
              </Text>
              <Action
                compact
                label="AI 赐名"
                disabled={blocked()}
                run={() => suggest("title")}
              />
            </View>
            <View class={field + " flex-row items-center gap-2 h-10"}>
              <Input
                class="flex-1 h-10"
                style={{
                  color: tint().ink,
                  placeholderColor: tint().secondary + "99",
                }}
                testID={!m.target() ? "directoryVolume" : "section-info-name"}
                autoFocus
                maxLength={m.titleLimit()}
                placeholder={
                  m.chapter() ? "请输入章节名称" : "留空使用" + m.name()
                }
                value={m.title()}
                onChange={(e) => m.title.set(e.value)}
                onCompositionChange={composition}
                onSubmit={save}
              />
              <Text class={small}>
                {m.title().length} / {m.titleLimit()}
              </Text>
            </View>
          </View>
          <View class="gap-2">
            <View class="flex-row flex-wrap gap-2 items-center">
              <Text class={"flex-1 " + text} style={{minWidth:58}}>
                {m.chapter() ? "章节简介" : "分卷简介"}
              </Text>
              {m.chapter() ? (
                <Action
                  compact
                  label="AI 扩充细纲"
                  disabled={blocked()}
                  run={() => suggest("expand")}
                />
              ) : null}
              {m.chapter() ? (
                <Action
                  compact
                  label="提取章纲"
                  disabled={blocked()}
                  run={() => suggest("outline")}
                />
              ) : null}
              <Action
                compact
                label="AI 润色"
                disabled={blocked()}
                run={() => suggest("summary")}
              />
            </View>
            <View class={field + " gap-1 py-2"}>
              <Input
                multiline
                class={m.chapter()?.prosePlan?.planMeta ? "h-16" : "h-24"}
                style={{
                  color: tint().ink,
                  placeholderColor: tint().secondary + "99",
                }}
                testID="section-summary"
                maxLength={m.summaryLimit()}
                value={m.summary()}
                onChange={(e) => m.summary.set(e.value)}
                onCompositionChange={composition}
                placeholder={
                  m.chapter()
                    ? "请输入本章核心剧情…"
                    : "请输入分卷简介，概括本卷核心剧情…"
                }
              />
              <Text class={small + " text-right"}>
                {m.summary().length} / {m.summaryLimit()}
              </Text>
            </View>
            {m.busy() ? <Text class={small}>生成中…</Text> : null}
            {m.preview() ? (
              <View class="gap-2">
                <Text class={text}>建议预览</Text>
                <Input
                  testID="section-suggestion"
                  class={field + " h-24 py-2"}
                  style={{ color: tint().ink }}
                  multiline
                  value={m.preview()}
                  onChange={(e) => m.preview.set(e.value)}
                  onCompositionChange={composition}
                />
                <View class="flex-row gap-2">
                  <Action compact label="采用建议" run={m.useSuggestion} />
                  <Action
                    compact
                    label="放弃建议"
                    run={() => m.preview.set("")}
                  />
                </View>
              </View>
            ) : null}
            {m.intent() === "outline" ? (
              <Text class={small}>
                点击提取章纲后，将使用当前模型读取本章全文和简介。结果需采用并保存。
              </Text>
            ) : null}
          </View>
          {m.chapter()?.prosePlan?.planMeta ? (
            <View class="gap-3">
              {hints("beats")}
              {hints("characters")}
            </View>
          ) : null}
        </View>
      </Scroll>
      <View class="gap-2 border-t border-[#96867533] px-5 py-3">
        {m.error() ? (
          <Text class="text-sm text-[#ac3b31] dark:text-[#ffb9a5]">
            {m.error()}
          </Text>
        ) : null}
        <View class="flex-row gap-3 justify-end">
          <Action label="取消" disabled={composing()} run={m.close} />
          <Action
            tone="primary"
            label={m.target() ? "保存" : "创建卷"}
            disabled={blocked()}
            run={save}
          />
        </View>
      </View>
    </Dialog>
  );
}
