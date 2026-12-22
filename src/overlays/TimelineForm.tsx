import { Scroll, Text, View, windowSize, signal, cleanup } from "nsh";
import { Dialog, Input, Select } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { lineTitle } from "../core/stories";
import { Action } from "../ui/Action";
import { ink, muted, heading, input } from "./WorkflowView";
const row = "flex-row items-center flex-wrap gap-2";
export function TimelineForm(p: { app: ApplicationState }) {
  const { app } = p,
    m = app.timeline,
    { b, provenance } = app.session;
  const form = () => m.draft()!;
  const chapters = () => b().chapters;
  const change = m.change;
  const discarding = signal(false);
  cleanup(
    app.closing.beforeLeave(() => {
      if (!m.draft() || !m.touched()) return true;
      m.message.set("时间节点尚未保存，请先保存或取消");
      return false;
    }),
  );
  const close = () => {
    if (!app.closing.composing()) {
      if (m.touched()) discarding.set(true);
      else m.cancel();
    }
  };
  const field = (
    key:
      | "title"
      | "summary"
      | "timeLabel"
      | "timeOrder"
      | "timePoint"
      | "location"
      | "cause"
      | "effect"
      | "note",
    title: string,
    placeholder: string,
    multi = false,
  ) => (
    <View class="flex-1 gap-1">
      <Text class={heading}>{title}</Text>
      <Input
        testID={"time-" + key}
        class={input + (multi ? " h-[68px]" : " h-9")}
        multiline={multi}
        placeholder={placeholder}
        value={form()?.[key] ?? ""}
        onCompositionChange={(e) => app.closing.composing.set(e.composing)}
        onChange={(e) => {
          if (form()) {
            form()[key] = e.value;
            m.touch();
          }
        }}
      />
    </View>
  );
  const related = (
    key: "characters" | "settings" | "related",
    name: "角色" | "设定" | "时间线",
  ) => {
    const candidates = () =>
      b().cards.filter(
        (c) =>
          c.kind === name &&
          !c.removed &&
          form()?.card !== c &&
          provenance.allowed(b(), c),
      );
    return (
      <View class={row}>
        <Text class={heading}>
          {key === "related" ? "关联事件" : "关联" + name}
        </Text>
        {!candidates().length ? <Text class={muted}>暂无</Text> : null}
        {candidates().map((c, i) => (
          <Action
            compact
            label={c.title || "未命名"}
            testID={"time-" + key + "-" + i}
            selected={form()?.[key].includes(c)}
            run={() => {
              const list = form()[key];
              change({
                [key]: list.includes(c)
                  ? list.filter((x) => x !== c)
                  : [...list, c],
              });
            }}
          />
        ))}
      </View>
    );
  };
  const pick = (
    key: string,
    options: { title: string; value: string }[],
    value: string,
    choose: (v: string) => void,
  ) => (
    <Select
      testID={"time-" + key}
      items={options}
      value={value}
      cover={false}
      onChange={(e) => choose(e.value ?? "")}
      popupClass="p-1 bg-[#fffefa] dark:bg-[#35312a] rounded-md border border-[#95826755]"
      itemClass={ink + " h-8 px-3 hover:bg-[#98734322] selected:font-bold"}
      trigger={
        <View class={input + " h-9 justify-center min-w-[146px]"}>
          <Text class={ink + " line-clamp-1"}>
            {options.find((o) => o.value === value)?.title ?? "请选择"} ▾
          </Text>
        </View>
      }
    />
  );
  return (
    <Dialog
      open={true}
      onOpenChange={(e) => {
        if (!e.open) close();
      }}
      class="m-auto rounded-xl p-5 gap-3 bg-[#faf8f3] dark:bg-[#25241f] shadow-lg"
      backdropClass="bg-[#13100c66]"
      style={{
        width: Math.min(730, windowSize().width - 34),
        height: Math.min(798, windowSize().height - 48),
      }}
    >
      <Text class={heading + " text-base"}>
        {form()?.card ? "编辑时间节点" : "新增时间节点"}
      </Text>
      <Scroll class="flex-1">
        <View class="gap-3 pb-3 pr-2">
          <View class={row}>
            {field("title", "事件名称", "例如：主角第一次进入宗门")}
            {field("timeLabel", "时间标记", "例如：第七日 / 春末")}
          </View>
          <View class={row}>
            {field("timeOrder", "时间顺序", "10")}
            {field("timePoint", "时间点", "时间点")}
            {field("location", "地点", "事件发生地点")}
          </View>
          <View class={row}>
            {["主线", "支线"].map((s, i) => (
              <Action
                compact
                label={s}
                selected={form()?.lineType === (i ? "branch" : "main")}
                run={() => change({ lineType: i ? "branch" : "main" })}
              />
            ))}
            <Text class={heading}>冲突强度</Text>
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <Action
                compact
                label={String(n)}
                selected={form()?.conflictLevel === n}
                run={() => change({ conflictLevel: n })}
              />
            ))}
          </View>
          <View class={row}>
            <Text class={heading}>关联故事线</Text>
            {pick(
              "line",
              [
                { title: "未关联", value: "" },
                ...(b().stories?.storylines ?? []).map((l) => ({
                  title: lineTitle(l),
                  value: String(l.id),
                })),
              ],
              form()?.line ?? "",
              (line) => change({ line }),
            )}
            <Text class={heading}>章节</Text>
            {pick(
              "chapter",
              [
                { title: "未关联章节", value: "-1" },
                ...(form()?.retainedChapterId
                  ? [
                      {
                        title: m.chapterLabel(form().retainedChapterId),
                        value: "keep",
                      },
                    ]
                  : []),
                ...chapters().map((ch, i) => ({
                  title: ch.title,
                  value: String(i),
                })),
              ],
              form()?.retainedChapterId
                ? "keep"
                : String(
                    form()?.chapter ? chapters().indexOf(form().chapter!) : -1,
                  ),
              (value) => {
                if (value && value !== "keep")
                  change({
                    chapter: chapters()[Number(value)],
                    retainedChapterId: undefined,
                  });
              },
            )}
          </View>
          {related("characters", "角色")}
          {related("settings", "设定")}
          {related("related", "时间线")}
          <View class={row}>
            {field("summary", "事件摘要", "这件事发生了什么", true)}
            {field("cause", "起因", "为什么发生", true)}
          </View>
          <View class={row}>
            {field("effect", "结果", "带来什么变化", true)}
            {field("note", "备注", "可记录伏笔、矛盾点、待补充信息", true)}
          </View>
          <View class={row}>
            <Text class={heading}>并列事件</Text>
            <Action
              compact
              label="添加"
              testID="time-addParallel"
              run={() =>
                change({
                  parallel: [
                    ...form().parallel,
                    { title: "", lineType: "branch" },
                  ],
                })
              }
            />
          </View>
          {!form()?.parallel.length ? (
            <Text class={muted}>同一时间点没有并列事件</Text>
          ) : null}
          <Each of={form()?.parallel} key="index">
            {(item, index) => {
              const update = (patch: { title?: string; lineType?: string }) =>
                change({
                  parallel: form().parallel.map((v, i) =>
                    i === index() ? { ...v, ...patch } : v,
                  ),
                });
              return (
                <View class={row}>
                  <Input
                    class={input + " flex-1 h-9"}
                    testID={"time-parallel-" + index()}
                    placeholder="并列事件标题"
                    value={item().title}
                    onChange={(e) => {
                      item().title = e.value;
                      m.touch();
                    }}
                    onCompositionChange={(e) =>
                      app.closing.composing.set(e.composing)
                    }
                  />
                  <Action
                    compact
                    label={item().lineType === "main" ? "主线" : "支线"}
                    run={() =>
                      update({
                        lineType:
                          item().lineType === "main" ? "branch" : "main",
                      })
                    }
                  />
                  <Action
                    compact
                    label="移除"
                    run={() =>
                      change({
                        parallel: form().parallel.filter(
                          (_, i) => i !== index(),
                        ),
                      })
                    }
                  />
                </View>
              );
            }}
          </Each>
          <Text class={muted}>
            {form()?.timeLabel || "未设置时间"} ·{" "}
            {form()?.title || "未命名事件"}
          </Text>
        </View>
      </Scroll>
      {m.message() ? <Text class={muted}>{m.message()}</Text> : null}
      {m.conflict() ? (
        <View class={row}>
          <Text class={ink + " flex-1"}>{m.conflict()}</Text>
          <Action
            compact
            label="转为手动新增"
            disabled={app.closing.composing()}
            run={m.asNew}
          />
        </View>
      ) : null}
      {discarding() ? (
        <View class="flex-row items-center gap-2">
          <Text class={ink + " flex-1"}>放弃未保存的节点修改？</Text>
          <Action label="继续编辑" run={() => discarding.set(false)} />
          <Action
            label="放弃修改"
            tone="destructive"
            disabled={app.closing.composing()}
            run={m.cancel}
          />
        </View>
      ) : (
        <View class="flex-row justify-end gap-2">
          <Action label="取消" run={close} />
          <Action
            label="保存节点"
            testID="time-save"
            tone="primary"
            disabled={app.closing.composing() || !!m.conflict()}
            run={m.save}
          />
        </View>
      )}
    </Dialog>
  );
}
