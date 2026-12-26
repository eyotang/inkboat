import {
  computed,
  effect,
  keymap,
  signal,
  Text,
  View,
  windowSize,
  type ViewRef,
} from "nsh";
import { Button, Input, Tooltip } from "nsh/base";
import { modelLabel, codeOnly, interfaceLabel } from "../core/modelProfiles";
import type { ApplicationState } from "../state/application";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { ModelPicker, modelRefresh } from "./ModelPicker";
import { ink, subtle } from "./StudySource";

// The menu belongs to the scroll content, outside the wrapping toolbar.
export function studyModelControl(app: ApplicationState, index = false) {
  const studio = app.studio;
  const prefix = index ? "studyIndex" : "study";
  const label = index ? "Agent 索引模型" : "拆书模型";
  const overridden = () => studio.studyChoice(index)() !== null;
  const selected = () => studio.studyModel(index);
  const manual = signal(false);
  const editing = computed(() => manual() || !selected());
  const open = signal(false);
  const { refresh, refreshing } = modelRefresh(app);
  const muted = () => (dark() ? "#d6cdbf" : "#5e534b");
  const locked = () => studio.busy() || studio.breakdown.otherWindow();
  let root: ViewRef | undefined, trigger: ViewRef | undefined;
  const anchor = signal<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const close = () => open.set(false);
  effect(() => {
    if (!open() || !root || !trigger) return;
    if (locked()) return close();
    windowSize();
    let active = true;
    const unbind = keymap.bind("escape", close, {
      when: "always",
      overFocused: true,
    });
    void Promise.all([root.measure(), trigger.measure()]).then(
      ([box, field]) => {
        if (!active || !box || !field) return;
        anchor.set({
          left: field.pagePosition.x - box.pagePosition.x,
          top:
            field.pagePosition.y -
            box.pagePosition.y +
            field.bounds.size.height +
            4,
          width: field.bounds.size.width,
          height: 312,
        });
      },
    );
    return () => {
      active = false;
      unbind();
      anchor.set(null);
    };
  });
  function change(code: string | null) {
    if (locked()) return;
    studio.cancel();
    studio.breakdown.preview.set(null);
    studio.studyChoice(index).set(code);
  }
  const toggle = () => open.set(!open());
  const field = () => (
    <View class="flex-row items-center gap-2 flex-wrap">
      <Text class={subtle}>{label}</Text>
      <View
        testID={prefix + "ModelAnchor"}
        ref={(r) => {
          trigger = r;
        }}
        class="h-9 rounded-lg border border-[#947d604a] flex-row items-center pl-2 gap-1"
        style={{ width: Math.min(208, windowSize().width - 100) }}
      >
        {editing() ? (
          <Input
            testID={prefix + "Model"}
            class={"flex-1 text-sm " + ink}
            readonly={locked()}
            placeholder="手动输入或选择模型"
            value={selected()}
            onChange={(e) => {
              manual.set(true);
              change(e.value);
            }}
          />
        ) : (
          <Button
            class={"flex-1 flex-row items-center gap-2 h-8" + feedback}
            disabled={locked()}
            onPress={toggle}
            tooltip={
              <Tooltip>
                {codeOnly(selected()) + " · " + interfaceLabel(selected())}
              </Tooltip>
            }
          >
            <Glyph name="sliders" size={14} color={muted()} />
            <Text class={"flex-1 line-clamp-1 text-sm " + ink}>
              {modelLabel(selected())}
            </Text>
          </Button>
        )}
        <Button
          accessibilityLabel={index ? "切换 Agent 索引模型" : "切换拆书模型"}
          disabled={locked()}
          class={"p-2 rounded-md hover:bg-[#947d6026]" + feedback}
          onPress={toggle}
        >
          <Glyph name="down" size={12} color={muted()} />
        </Button>
      </View>
    </View>
  );
  const menu = () =>
    open() && anchor() ? (
      <View class="absolute inset-0">
        <Button
          class="absolute inset-0"
          accessibilityLabel="关闭模型列表"
          onPress={close}
        />
        <ModelPicker
          app={app}
          prefix={prefix}
          anchor={anchor()!}
          selected={selected}
          refresh={refresh}
          refreshing={refreshing}
          manual="手动输入模型名"
          reset={
            overridden()
              ? () => {
                  change(null);
                  manual.set(false);
                  close();
                }
              : undefined
          }
          choose={(code) => {
            change(code);
            manual.set(!code);
            close();
          }}
        />
      </View>
    ) : null;
  return {
    attach: (ref: ViewRef) => {
      root = ref;
    },
    field,
    menu,
  };
}
