import { Clipboard, signal, View, Text } from "nsh";
import { Button, Slider } from "nsh/base";
import { Glyph } from "../ui/Glyph";
import { feedback } from "../ui/Action";
import { CenterTheme, centerSerif as serif } from "../settings/CenterParts";
import { markdown } from "../core/prompts/markdown";
import type { PromptFileDef, PromptSlotDef } from "../core/prompts/types";
import type { PromptScenesModel } from "../state/promptScenes";
type FileProps = {
  m: PromptScenesModel;
  file: PromptFileDef;
  compact: boolean;
  tools: boolean;
};
type PartProps = FileProps & { part: PromptSlotDef };

function Temperature(p: PartProps) {
  const m = p.m,
    file = p.file,
    part = p.part,
    c = CenterTheme();
  const capture = signal<number | null>(null);
  const value = () => capture() ?? m.valueOf(file, part).temperature!;
  const step = (delta: number) => (
    <Button
      class={
        "w-4 h-7 items-center justify-center hover:bg-[#8f7d6015] disabled:opacity-40" +
        feedback
      }
      accessibilityLabel={(delta > 0 ? "调高" : "调低") + part.label + "温度"}
      disabled={!m.writable() || (delta > 0 ? value() >= 2 : value() <= 0)}
      onPress={() =>
        m.updateTemp(file, part, Math.min(2, Math.max(0, value() + delta)))
      }
    >
      <Text class="text-xs" style={{ color: c().muted }}>
        {delta > 0 ? "+" : "−"}
      </Text>
    </Button>
  );
  return (
    <View
      class="flex-row items-center min-h-8 gap-1"
      style={{ width: p.compact ? 195 : 255 }}
    >
      <Text class="text-xs" style={{ ...serif, color: c().muted }}>
        温度
      </Text>
      {step(-0.05)}
      <Slider
        testID={"sceneSlider-" + part.key}
        accessibilityLabel={part.label + "温度"}
        class="flex-1"
        trackClass="h-8 justify-center"
        indicatorClass="h-1 rounded-full bg-[#8f7d6045]"
        rangeClass="h-1 rounded-full bg-[#7a3028] dark:bg-[#efaf95]"
        thumbClass="w-3.5 h-3.5 bg-white rounded-full border-2 border-[#7a3028] dark:border-[#efaf95] focus-visible:ring-2"
        min={0}
        max={2}
        step={0.05}
        value={value()}
        disabled={!m.writable()}
        onChange={(e) => {
          if (typeof e.value === "number") capture.set(e.value);
        }}
        onChangeEnd={(e) => {
          capture.set(null);
          if (typeof e.value === "number") m.updateTemp(file, part, e.value);
        }}
      />
      {step(0.05)}
      <Text
        class="w-8 text-xs font-bold text-right"
        style={{ ...serif, color: c().muted }}
      >
        {Math.round(value() * 100) / 100}
      </Text>
    </View>
  );
}

function Part(p: PartProps) {
  const m = p.m,
    file = p.file,
    part = p.part,
    c = CenterTheme();
  const open = () => m.open(file, part);
  return (
    <View class="pt-2 gap-1.5">
      <View class={p.compact ? "gap-1" : "flex-row items-center gap-2.5"}>
        <View
          class={
            "flex-row items-center flex-wrap gap-2.5" +
            (p.compact ? "" : " flex-1")
          }
        >
          <Button
            accessibilityLabel={part.label}
            onPress={open}
            class={"hover:opacity-75" + feedback}
          >
            <Text
              class="font-bold text-[13px]"
              style={{ ...serif, color: c().ink, lineHeight: 18.5 }}
            >
              {part.label}
            </Text>
          </Button>
          {m.outdated(file, part) ? (
            <Button
              class={"border rounded-md py-0.5 px-2" + feedback}
              style={{ borderColor: c().edge }}
              onPress={() => m.open(file, part, true)}
            >
              <Text class="text-[11px]" style={{ ...serif, color: c().accent }}>
                默认值已更新，对比新版
              </Text>
            </Button>
          ) : null}
          {part.variables?.length ? (
            <View class="flex-row flex-wrap gap-1 items-center">
              <Text class="text-xs" style={{ ...serif, color: c().muted }}>
                变量：
              </Text>
              {part.variables.map((name) => (
                <Text
                  class="text-xs rounded px-1"
                  style={{
                    fontFamily: "Menlo",
                    backgroundColor: c().subtle,
                    color: c().muted,
                  }}
                >
                  {"{{" + name + "}}"}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
        {part.defaultTemperature !== undefined ? <Temperature {...p} /> : null}
      </View>
      <Button
        testID={"scenePreview-" + part.key}
        accessibilityLabel={"编辑" + part.label}
        onPress={open}
        class={
          "border rounded-md flex-row items-start gap-2.5 px-3 py-[9px] hover:opacity-80" +
          feedback
        }
        style={{ backgroundColor: c().surface + "a6", borderColor: c().border }}
      >
        <Text
          class="flex-1 text-[13px] line-clamp-2"
          style={{ ...serif, color: c().ink, lineHeight: 22.1 }}
        >
          {m.valueOf(file, part).text.replace(/\n(?=\n)/g, "\n\u200b") ||
            "（空）点击填写"}
        </Text>
        <View class="pt-[3px]">
          <Glyph name="penToSquare" size={13} color={c().muted} />
        </View>
      </Button>
    </View>
  );
}

export function FileRow(p: FileProps) {
  const m = p.m,
    file = p.file,
    c = CenterTheme();
  const expanded = () => m.group() === file;
  const outdated = () => file.slots.some((part) => m.outdated(file, part));
  async function copy() {
    try {
      const result = await Clipboard.writeText(
        markdown(file, m.app.session.data().promptEdits),
      );
      m.status.set(
        result === "failed"
          ? "复制失败"
          : result === "written"
            ? "已复制本场景 Markdown"
            : "已请求复制",
      );
    } catch (e) {
      m.status.set(e instanceof Error ? e.message : "复制失败");
    }
  }
  const desc = () => (
    <Text
      class={
        p.compact ? "text-xs leading-[18px]" : "flex-1 text-xs line-clamp-1"
      }
      style={{ ...serif, color: c().muted }}
    >
      {file.description}
    </Text>
  );
  return (
    <View
      class="overflow-hidden rounded-lg border"
      testID={"sceneRow-" + file.id}
      style={{ borderColor: c().border }}
    >
      <Button
        testID={"scene-" + file.id}
        accessibilityLabel={file.name}
        selected={expanded()}
        onPress={() => m.toggle(file)}
        class={"gap-1.5 px-3 py-2.5 hover:bg-[#98815812]" + feedback}
      >
        <View class="flex-row items-center gap-2.5">
          <View
            class={
              "flex-row flex-wrap items-center gap-1.5" +
              (p.compact ? " flex-1" : "")
            }
          >
            <Text
              class="font-bold"
              style={{
                ...serif,
                color: c().ink,
                fontSize: 13.33,
                lineHeight: 18.5,
              }}
            >
              {file.name}
            </Text>
            {m.modified(file) ? (
              <Text class="text-[11px]" style={{ ...serif, color: c().accent }}>
                已修改
              </Text>
            ) : null}
            {outdated() ? (
              <Text class="text-[11px] text-[#b56c2c]">默认值已更新</Text>
            ) : null}
          </View>
          {!p.compact ? desc() : null}
          <Glyph
            name={expanded() ? "up" : "angleDown"}
            size={13}
            color={c().muted}
          />
        </View>
        {p.compact ? desc() : null}
      </Button>
      {expanded() ? (
        <View
          class="border-t pt-1 pb-3 px-3 gap-3"
          style={{ borderColor: c().border }}
        >
          {file.slots.map((part) => (
            <Part
              m={m}
              file={file}
              compact={p.compact}
              tools={p.tools}
              part={part}
            />
          ))}
          <View class="flex-row items-center flex-wrap gap-2.5 justify-end">
            {m.status() ? (
              <Text
                class="text-xs flex-1"
                style={{ ...serif, color: c().muted }}
              >
                {m.status()}
              </Text>
            ) : null}
            {p.tools ? (
              <Button
                class={
                  "rounded-md border min-h-[30px] items-center justify-center px-3" +
                  feedback
                }
                style={{ borderColor: c().edge }}
                onPress={() => void copy()}
              >
                <Text class="text-xs" style={{ ...serif, color: c().muted }}>
                  复制 Markdown
                </Text>
              </Button>
            ) : null}
            <Button
              testID="sceneReset"
              disabled={!m.writable()}
              onPress={() => m.resetScene(file)}
              class={
                "rounded-md border min-h-[30px] items-center justify-center px-3 hover:opacity-75" +
                feedback
              }
              style={{ borderColor: c().edge }}
            >
              <Text class="text-xs" style={{ ...serif, color: c().muted }}>
                恢复默认
              </Text>
            </Button>
          </View>
        </View>
      ) : null}
    </View>
  );
}
