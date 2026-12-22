import { Scroll, Text, View, signal, computed } from "nsh";
import { Input, Button } from "nsh/base";
import { Action, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { volumeTargetCount } from "../core/workflowVolume";
import {
  type FlowProps,
  group,
  heading,
  muted,
  input,
  ink,
} from "./WorkflowView";

function EditOutline(p: FlowProps) {
  const f = p.flow,
    m = f.w.outline,
    composing = f.app.closing.composing;
  const detail = () => m.editing() === "beats";
  const chapter = () => m.editing() === "chapter";
  const indices = computed(() => Array.from({ length: m.rows() }, (_, i) => i));
  const update = (i: number, s: string) =>
    m.beats.set(m.beats().map((x, n) => (n === i ? s : x)));
  return (
    <View class="gap-2.5 py-1">
      {detail() ? (
        <>
          <Text class={heading}>本章细纲</Text>
          <Text class={muted}>
            3–10 拍，每拍最多 80 字。保存后，自动生文将按手写细纲执行。
          </Text>
          {indices().map((i) => (
            <View class="flex-row items-center gap-1">
              <Text class={muted}>{i + 1}</Text>
              <Input
                class={input + " flex-1 h-10"}
                value={m.beats()[i] ?? ""}
                testID={"workflowBeat" + i}
                placeholder="这一拍谁做什么、冲突如何推进"
                maxLength={Math.max(80, m.beats()[i]?.length ?? 0)}
                onCompositionChange={(e) => composing.set(e.composing)}
                onChange={(e) => update(i, e.value)}
              />
              <Button
                class={
                  "w-6 h-9 items-center justify-center hover:opacity-70" +
                  feedback
                }
                disabled={composing()}
                accessibilityLabel={"删除第" + (i + 1) + "拍"}
                onPress={() => m.beats.set(m.beats().filter((_, n) => i !== n))}
              >
                <Glyph name="close" size={11} color={f.theme().ink} />
              </Button>
            </View>
          ))}
          <Action
            compact
            label="新增一拍"
            disabled={composing() || m.rows() >= 10}
            run={() => m.beats.set([...m.beats(), ""])}
          />
          <Text class={muted}>章末钩子</Text>
          <Input
            class={input + " h-10"}
            value={m.hook()}
            testID="workflowEndHook"
            placeholder="选填，下一章从哪里接起"
            maxLength={Math.max(80, m.hook().length)}
            onCompositionChange={(e) => composing.set(e.composing)}
            onChange={(e) => m.hook.set(e.value)}
          />
        </>
      ) : (
        <>
          <Input
            testID="workflowOutlineName"
            class={input + " h-10"}
            value={m.title()}
            readonly={m.titlesLocked()}
            placeholder={chapter() ? "章名" : "卷名"}
            onCompositionChange={(e) => composing.set(e.composing)}
            onChange={(e) => {
              if (!m.titlesLocked()) m.title.set(e.value);
            }}
          />
          <Input
            testID="workflowSynopsis"
            class={input + " h-24"}
            multiline
            value={m.summary()}
            placeholder={chapter() ? "章纲" : "卷纲"}
            onCompositionChange={(e) => composing.set(e.composing)}
            onChange={(e) => m.summary.set(e.value)}
          />
        </>
      )}
      {m.error() ? (
        <Text role="alert" class={muted}>
          {m.error()}
        </Text>
      ) : null}
      <View class="flex-row justify-end gap-2">
        <Action
          compact
          label="取消编辑"
          disabled={composing()}
          run={m.cancel}
        />
        <Action
          compact
          label={detail() ? "保存细纲" : chapter() ? "保存章纲" : "保存卷纲"}
          tone="primary"
          disabled={f.blocked()}
          run={() => {
            if (f.flush()) m.save();
          }}
        />
      </View>
    </View>
  );
}
export function WorkflowOutline(p: FlowProps) {
  const f = p.flow,
    m = f.w.outline,
    app = f.app,
    { c } = app.session;
  const picked = signal(m.chapter() ?? c());
  const closed = signal<string[]>([]);
  const chapter = () => m.chapter() ?? picked();
  const open = (name: string) => !closed().includes(name);
  const toggle = (name: string) =>
    closed.set(
      open(name) ? [...closed(), name] : closed().filter((s) => s !== name),
    );
  const disabled = () => f.blocked() || !!m.draft();
  return (
    <Scroll class="flex-1" testID="workflowOutline">
      <View class={group}>
        <Text class={muted}>
          {m.titlesLocked()
            ? "章名和卷名已锁定，暂停生成后可修改"
            : "卷纲、章纲、细纲都可以直接修改"}
        </Text>
      </View>
      {m.volumes().map((v) => (
        <View class={group}>
          <View class="flex-row items-center gap-2">
            <Button
              class={"flex-row flex-1 items-center gap-1 min-h-8" + feedback}
              disabled={!!m.draft()}
              onPress={() => toggle(v.name)}
            >
              <Glyph
                name={open(v.name) ? "down" : "right"}
                size={10}
                color={f.theme().ink}
              />
              <Text class={heading + " flex-1"}>{v.name}</Text>
              <Text class={muted}>
                {v.chapters.length}
                {v.target &&
                volumeTargetCount(v.target, v.chapters.length) >
                  v.chapters.length
                  ? " / " + volumeTargetCount(v.target, v.chapters.length)
                  : ""}{" "}
                章
              </Text>
            </Button>
            <Action
              compact
              label="编辑卷纲"
              disabled={disabled() || v.chapters.some((r) => m.locked(r.c))}
              run={() => {
                closed.set(closed().filter((x) => x !== v.name));
                m.begin("volume", v.i);
              }}
            />
          </View>
          {m.editing() === "volume" && m.draft()?.item.volume === v.name ? (
            <EditOutline flow={f} />
          ) : (
            <Text class={muted}>{v.summary || "暂无卷纲"}</Text>
          )}
          {open(v.name)
            ? v.chapters.map(({ c: item, n }) => (
                <View class="gap-2">
                  <Button
                    class={"p-2 rounded-md hover:bg-[#93826917]" + feedback}
                    disabled={!!m.draft()}
                    selected={item === chapter()}
                    style={{
                      backgroundColor:
                        item === chapter()
                          ? f.theme().accent + "16"
                          : undefined,
                    }}
                    testID={"workflow-outline-" + n}
                    onPress={() => picked.set(item)}
                  >
                    <View class="flex-row items-center gap-1">
                      <Text class={ink + " flex-1"}>{item.title}</Text>
                      <Text class={muted}>
                        {m.locked(item)
                          ? "写入中"
                          : f.reviewing() && f.target() === n
                            ? "待确认"
                            : item.workflowIncomplete || !item.body
                              ? "待生成"
                              : "已写"}
                      </Text>
                    </View>
                    <Text
                      class={muted}
                      style={{
                        numberOfLines: item === chapter() ? undefined : 1,
                      }}
                    >
                      {item.prosePlan?.summary || "暂无章纲"}
                    </Text>
                  </Button>
                  {item === chapter() ? (
                    m.draft() && m.editing() !== "volume" ? (
                      <EditOutline flow={f} />
                    ) : (
                      <View class="gap-2">
                        <View class="flex-row gap-2 flex-wrap">
                          <Action
                            compact
                            label="打开正文"
                            disabled={disabled()}
                            run={() => f.select(n)}
                          />
                          <Action
                            compact
                            label="编辑章纲"
                            disabled={disabled() || m.locked(item)}
                            run={() => m.begin("chapter", n)}
                          />
                        </View>
                        <Text class={heading}>
                          本章细纲
                          {item.prosePlan?.outlineSource === "user"
                            ? " · 手动"
                            : ""}
                        </Text>
                        {item.prosePlan?.detail ? (
                          <Text class={ink}>{item.prosePlan.detail}</Text>
                        ) : (
                          item.prosePlan?.planMeta?.beats.map((line, i) => (
                            <Text class={ink}>
                              {i + 1}. {line}
                            </Text>
                          ))
                        )}
                        <Action
                          compact
                          label={
                            item.prosePlan?.detail ||
                            item.prosePlan?.planMeta?.beats.length
                              ? "编辑细纲"
                              : "手动编写细纲"
                          }
                          disabled={disabled() || m.locked(item)}
                          run={() => m.begin("beats", n)}
                        />
                      </View>
                    )
                  ) : null}
                </View>
              ))
            : null}
        </View>
      ))}
    </Scroll>
  );
}
