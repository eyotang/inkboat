import { interfaceFont } from "../ui/typography";
import { WordLibrary } from "./WordLibrary";
import { WorkflowOutline } from "./WorkflowOutline";
import { View, Scroll, Text, effect, keymap, windowSize } from "nsh";
import { Button } from "nsh/base";
import { feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { WorkflowControlPanel } from "./WorkflowControlPanel";
import {
  WorkflowRules,
  WorkflowRewrite,
  WorkflowReferences,
} from "./WorkflowPanels";
import { toolIcons, type FlowProps, type Tool, muted } from "./WorkflowView";

const link =
  "flex-row items-center justify-center rounded h-7 px-2 gap-1.5 hover:bg-[#95826222]" +
  feedback;

export function WorkflowEntry(p: FlowProps) {
  const f = p.flow;
  const showLabel = () => windowSize().width > 1010 || windowSize().width < 850;
  return (
    <View class="flex-row items-center gap-1">
      {!f.visible() ? (
        <Button
          accessibilityLabel="自动生文"
          testID="workflowEntry"
          class={link + " bg-[#937e6114]"}
          disabled={f.app.closing.composing()}
          onPress={() => f.expand()}
        >
          <Glyph name="rocket" size={12} color={f.accent()} />
          <Text class="text-xs" style={{ color: f.accent() }}>
            自动生文{f.w.task() && showLabel() ? " · " + f.status() : ""}
          </Text>
        </Button>
      ) : null}
      {f.mode() ? (
        <Button
          class={link}
          accessibilityLabel="普通编辑"
          disabled={f.app.closing.composing()}
          onPress={f.edit}
        >
          <Glyph name="nib" size={12} color={f.theme().secondary} />
          <Text class={muted}>普通编辑</Text>
        </Button>
      ) : null}
    </View>
  );
}
export function WorkflowRibbon(p: FlowProps) {
  const f = p.flow;
  return (
    <View
      class="flex-row h-8 px-2 items-center border-b border-[#96867333]"
      style={{ backgroundColor: f.theme().surface + "aa" }}
    >
      <WorkflowEntry flow={f} />
    </View>
  );
}
export function WorkflowStatus(p: FlowProps & { words: number }) {
  const f = p.flow;
  return (
    <View
      class="flex-row h-9 gap-3 px-4 items-center border-t border-[#96867333]"
      style={{ backgroundColor: f.theme().surface + "66" }}
    >
      <Text class={muted + " flex-1"} style={{ numberOfLines: 1 }}>
        {f.app.session.status()}
      </Text>
      <Button
        class={link}
        accessibilityLabel="查看生成状态"
        onPress={() => f.expand()}
      >
        <View
          class="rounded-full w-1.5 h-1.5"
          style={{
            backgroundColor: f.failed()
              ? "#af3628"
              : f.reviewing()
                ? "#c48627"
                : f.running()
                  ? "#50936a"
                  : "#a59487",
          }}
        />
        <Text class={muted}>{f.status()}</Text>
      </Button>
      <Text class={muted}>本章 {p.words} 字</Text>
    </View>
  );
}

function Panel(p: FlowProps) {
  const f = p.flow;
  let start = 0,
    resize = false;
  return (
    <View
      testID="workflowPanel"
      class="border-l border-[#988e7e40]"
      style={{
        width: f.docked()
          ? f.dockWidth()
          : Math.min(384, windowSize().width - 48),
        backgroundColor: f.theme().surface,
      }}
    >
      <View class="h-12 px-4 gap-2 flex-row items-center border-b border-[#988e7e40]">
        <Glyph name={toolIcons[f.tab()]} size={13} color={f.theme().ink} />
        <Text
          class="flex-1 font-bold text-sm"
          style={{ fontFamily: interfaceFont, color: f.theme().ink }}
        >
          {f.tab()}
        </Text>
        <Button
          class={link}
          accessibilityLabel="收起面板"
          testID="workflowClose"
          onPress={f.close}
        >
          <Glyph name="right" size={11} color={f.theme().secondary} />
        </Button>
      </View>
      {f.tab() === "任务" ? (
        <WorkflowControlPanel flow={f} />
      ) : f.tab() === "规则" ? (
        <WorkflowRules flow={f} />
      ) : f.tab() === "大纲" ? (
        <WorkflowOutline flow={f} />
      ) : f.tab() === "重写" ? (
        <WorkflowRewrite flow={f} />
      ) : f.tab() === "词库" ? (
        <WordLibrary app={f.app} />
      ) : (
        <WorkflowReferences flow={f} />
      )}
      {f.docked() ? (
        <View
          class="absolute left-0 top-0 bottom-0 w-1 hover:bg-[#8a584666]"
          style={{ cursor: "col-resize" }}
          testID="workflow-resize"
          onPanStart={() => {
            start = f.dockWidth();
            resize = true;
          }}
          onPanEnd={(e) => {
            resize = false;
            f.resize(e.cancelled ? start : start - e.translation.x);
          }}
          onMouseMove={(e) => {
            if (resize && e.pressedButton === "left")
              f.resize(windowSize().width - 48 - e.pagePosition.x);
          }}
        />
      ) : null}
    </View>
  );
}

function Rail(p: FlowProps) {
  const f = p.flow;
  const active = (name: Tool) => f.visible() && f.tab() === name;
  return (
    <View
      testID="workflowRail"
      class="w-12 border-l border-[#988e7e40]"
      style={{ backgroundColor: f.theme().paper }}
    >
      <Scroll class="flex-1">
        <View class="py-2.5 gap-3.5">
          {(Object.keys(toolIcons) as Tool[]).map((name) => (
            <Button
              class={
                "items-center justify-center gap-1 h-[42px] hover:bg-[#978a781d]" +
                feedback
              }
              accessibilityLabel={name}
              testID={"workflow-" + name}
              selected={active(name)}
              style={{
                backgroundColor: active(name)
                  ? f.theme().accent + "16"
                  : undefined,
              }}
              onPress={() => {
                if (active(name)) f.close();
                else f.expand(name);
              }}
            >
              {name === "大纲" || name === "角色" ? (
                <View
                  class="absolute w-6 h-px bg-[#92847544]"
                  style={{ top: -8 }}
                />
              ) : null}
              {active(name) ? (
                <View
                  class="absolute right-0 top-0 bottom-0 w-0.5"
                  style={{ backgroundColor: f.accent() }}
                />
              ) : null}
              <Glyph
                name={toolIcons[name]}
                size={15}
                color={active(name) ? f.accent() : f.theme().secondary}
              />
              <Text
                style={{
                  fontSize: 9,
                  color: active(name) ? f.accent() : f.theme().secondary,
                }}
              >
                {name}
              </Text>
              {name === "任务" &&
              (f.running() || f.failed() || f.reviewing()) ? (
                <View
                  class="absolute top-1 right-2 rounded-full w-1.5 h-1.5"
                  style={{
                    backgroundColor: f.failed()
                      ? "#af3628"
                      : f.reviewing()
                        ? "#c48627"
                        : "#50936a",
                  }}
                />
              ) : null}
            </Button>
          ))}
        </View>
      </Scroll>
    </View>
  );
}

export function WorkflowSideRail(p: FlowProps) {
  const f = p.flow;
  return (
    <View class="flex-row">
      {f.docked() ? <Panel flow={f} /> : null}
      <Rail flow={f} />
    </View>
  );
}
export function WorkflowDrawer(p: FlowProps) {
  const f = p.flow;
  effect(() => {
    if (
      !f.app.closing.composing() &&
      !f.app.palette.visible() &&
      !f.app.remote.pending() &&
      !f.app.reading.cloud.pending()
    )
      return keymap.bind(
        { escape: f.close },
        { when: "always", overFocused: true },
      );
  });
  return (
    <View
      class="absolute inset-0 flex-row justify-end bg-[#211c1766]"
      testID="workflowDrawer"
    >
      <Button
        class="flex-1"
        accessibilityLabel="关闭任务抽屉"
        onPress={f.close}
      />
      <Panel flow={f} />
      <Rail flow={f} />
    </View>
  );
}
