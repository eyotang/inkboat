import { codeOnly } from "../core/modelProfiles";
import { Scroll, Text, View } from "nsh";
import { Button, Input, Select, Slider } from "nsh/base";
import type { ApplicationState } from "../state/application";
import type { createNaming } from "../state/naming";
import type { PaletteName, themes } from "../core/skin";
import { eras, personEras, references, regions, styles } from "../core/naming";
import { isRemote } from "../core/providers";
import { Action, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";

export type NamingProps = {
  app: ApplicationState;
  m: ReturnType<typeof createNaming>;
  tone: () => (typeof themes)[PaletteName];
};
const input =
  "rounded border border-[#bdb7ac] bg-[#fffefa] dark:bg-[#23221e] dark:border-[#655c52] focus:border-[#796958] dark:focus:border-[#ede0c7]";
const popup =
  "rounded-lg shadow-md p-1 border border-[#a79c8b45] bg-[#fffefa] dark:bg-[#302d29]";
const item =
  "flex-row items-center h-8 px-3 rounded text-sm text-[#302820] dark:text-[#faf7ef] focus:bg-[#efe8dd] dark:focus:bg-[#425c59] selected:font-bold";
const label = (p: NamingProps) => ({
  fontSize: 12,
  lineHeight: 17,
  color: p.tone().secondary,
});
function Selector(
  p: NamingProps & {
    name: "style" | "era" | "reference";
    title: string;
    options: string[];
  },
) {
  const selected = () => p.m.config()[p.name];
  return (
    <View class={p.title === "选择地区" ? "h-8" : "flex-1 h-8"}>
      <Select
        testID={"naming-" + p.name}
        accessibilityLabel={p.title}
        value={selected()}
        items={p.options.map((title) => ({ value: title, title }))}
        onChange={(e) => {
          if (e.value) p.m.change({ [p.name]: e.value });
        }}
        cover={false}
        placement="bottom"
        popupClass={popup}
        popupStyle={{ minWidth: 124 }}
        itemClass={item}
        trigger={
          <View class={input + " h-8 flex-row items-center gap-1 px-3"}>
            <Text
              class="flex-1 text-sm line-clamp-1"
              style={{ color: p.tone().ink }}
            >
              {selected()}
            </Text>
            <Glyph name="down" size={10} color={p.tone().secondary + "85"} />
          </View>
        }
      />
    </View>
  );
}
function Segments(p: NamingProps & { count?: boolean }) {
  const person = () => p.m.category() === "person";
  const options = () =>
    p.count
      ? ["不限", "1字", "2字", ...(person() ? [] : ["3字"])]
      : Object.keys(p.m.spec().choices);
  const current = (option: string, index: number) =>
    p.count ? p.m.config().wordCount === index : p.m.config().choice === option;
  return (
    <View class="gap-2">
      <Text style={label(p)}>
        {p.count
          ? person()
            ? "字数 (不含姓氏)"
            : "字数限制"
          : p.m.spec().group}
      </Text>
      <View class="flex-row h-[32px] border border-[#988b7630] rounded overflow-hidden">
        {options().map((option, i) => (
          <Button
            class={
              "flex-1 items-center justify-center hover:bg-[#8a74581c]" +
              feedback
            }
            style={{
              borderLeftWidth: i ? 1 : 0,
              borderColor: p.tone().ink + "20",
              backgroundColor: current(option, i)
                ? p.tone().ink
                : p.tone().ink + "19",
            }}
            accessibilityLabel={option}
            selected={current(option, i)}
            onPress={() =>
              p.m.change(p.count ? { wordCount: i } : { choice: option })
            }
          >
            <Text
              style={{
                fontSize: 13,
                color: current(option, i)
                  ? p.tone().surface
                  : p.tone().secondary,
              }}
            >
              {option}
            </Text>
          </Button>
        ))}
      </View>
    </View>
  );
}
export function NamingConditions(p: NamingProps) {
  const { m, tone, app } = p;
  const person = () => m.category() === "person";
  const blocked = () =>
    m.busy() ||
    m.settings() ||
    app.closing.composing() ||
    app.models.profiles.loading();
  const text = () => ({
    fontSize: 14,
    lineHeight: 21,
    color: tone().ink,
    placeholderColor: tone().secondary,
  });
  return (
    <Scroll class="flex-1" testID="namingConditions">
      <View class="px-5 py-4 gap-4">
        {person() ? (
          <Selector {...p} name="style" title="选择地区" options={regions} />
        ) : null}
        <View class="flex-row gap-2.5">
          {person() ? null : (
            <Selector {...p} name="style" title="风格" options={styles} />
          )}
          <Selector
            {...p}
            name="era"
            title="时代"
            options={person() ? personEras : eras}
          />
          {person() ? (
            <Selector
              {...p}
              name="reference"
              title="参考"
              options={references}
            />
          ) : null}
        </View>
        <Segments {...p} />
        <Segments {...p} count />
        <View class="gap-2">
          <View class="flex-row items-center gap-2.5">
            <Text class="flex-1" style={label(p)}>
              {m.spec().caption} (选填)
            </Text>
            {person()
              ? (["单姓", "复姓"] as const).map((kind) => (
                  <Button
                    disabled={m.composing()}
                    onPress={() => m.random(kind)}
                    class={feedback}
                  >
                    <Text
                      class="text-xs hover:underline"
                      style={{ color: tone().accent }}
                    >
                      {kind}
                    </Text>
                  </Button>
                ))
              : null}
          </View>
          <Input
            testID="namingFixed"
            accessibilityLabel={m.spec().caption}
            class={input + " px-3 h-[36px]"}
            style={text()}
            placeholder={m.spec().example}
            maxLength={m.spec().limit}
            value={m.config().fixed}
            onChange={(e) => m.change({ fixed: e.value })}
            onCompositionChange={(e) => m.compose(e.composing)}
          />
        </View>
        <View>
          <Text class="mb-2" style={label(p)}>
            具体要求
          </Text>
          <Input
            testID="nameBrief"
            accessibilityLabel="具体要求"
            class={input + " p-2 h-[80px]"}
            style={text()}
            placeholder={
              m.spec().hint ?? "输入具体描述，如：性格冷酷，五行属火..."
            }
            multiline
            maxLength={150}
            value={m.config().requirements}
            onChange={(e) => m.change({ requirements: e.value })}
            onCompositionChange={(e) => m.compose(e.composing)}
          />
          <Text class="self-end mt-2" style={label(p)}>
            {Array.from(m.config().requirements).length}/150
          </Text>
        </View>
        <Button
          testID="namingGenerate"
          class={
            "flex-row h-[38px] items-center justify-center rounded-md shadow-sm gap-2 mt-2.5" +
            feedback
          }
          disabled={blocked()}
          style={{
            backgroundColor: tone().accent,
            opacity: blocked() ? 0.55 : 1,
          }}
          onPress={() => void m.generate()}
        >
          <Glyph name="wand" size={15} color="#fffefa" />
          <Text class="text-sm text-[#fffefa]">
            {m.busy() ? "生成中..." : "开始生成"}
          </Text>
        </Button>
      </View>
    </Scroll>
  );
}

export function NamingSettings(p: NamingProps) {
  const { app, m, tone } = p;
  const text = () => ({
    fontSize: 13,
    color: tone().ink,
    placeholderColor: tone().secondary + "90",
  });
  const options = () => [
    { value: "default", title: "跟随写作助手" },
    ...m
      .options()
      .map((code) => ({
        value: "model-" + code,
        title: codeOnly(code),
      })),
  ];
  const selected = () =>
    m.draftModel() ? "model-" + m.draftModel() : "default";
  const temperature = () =>
    Math.min(2, Math.max(0, Number(m.temperature()) || 0));
  return (
    <Scroll class="flex-1" testID="namingOptions">
      <View class="px-5 py-4 gap-2.5">
        <Text class="font-bold text-sm" style={{ color: tone().ink }}>
          取名模型
        </Text>
        <Select
          testID="namingModels"
          accessibilityLabel="选择取名模型"
          items={options()}
          value={selected()}
          onChange={(e) =>
            m.draftModel.set(
              e.value?.startsWith("model-") ? e.value.slice(6) : "",
            )
          }
          cover={false}
          popupClass={popup}
          popupStyle={{ minWidth: 180, maxWidth: 300 }}
          itemClass={item}
          trigger={
            <View class={input + " h-8 px-2 flex-row items-center gap-1"}>
              <Text class="flex-1 line-clamp-1" style={text()}>
                {options().find((o) => o.value === selected())?.title ??
                  "自定义模型"}
              </Text>
              <Glyph name="down" size={10} color={tone().secondary} />
            </View>
          }
        />
        <Input
          testID="nameModel"
          class={input + " h-8 px-2"}
          placeholder={"模型代码，留空跟随写作助手"}
          style={text()}
          value={m.draftModel()}
          onChange={(e) => m.draftModel.set(e.value)}
          onCompositionChange={(e) => m.compose(e.composing)}
        />
        <Text style={label(p)}>
          模型仅在本次写作有效。
          {isRemote(m.draftModel() || m.model())
            ? "云端请求需逐次确认。"
            : "仅发送系统设定和本页条件。"}
        </Text>
        <View class="flex-row items-center gap-2">
          <Text class="flex-1 font-bold text-sm" style={{ color: tone().ink }}>
            系统设定
          </Text>
          <Action
            compact
            label="恢复默认"
            disabled={m.composing()}
            run={m.restore}
          />
        </View>
        <Input
          testID="namingSystem"
          class={input + " h-[164px] p-2"}
          style={text()}
          multiline
          value={m.system()}
          onChange={(e) => m.system.set(e.value)}
          onCompositionChange={(e) => m.compose(e.composing)}
        />
        <View class="flex-row items-center gap-2">
          <Text style={label(p)}>温度</Text>
          <Slider
            class="flex-1"
            accessibilityLabel="取名温度"
            min={0}
            max={2}
            step={0.01}
            value={temperature()}
            onChange={(e) => {
              if (typeof e.value === "number")
                m.temperature.set(String(Math.round(e.value * 100) / 100));
            }}
          />
          <Input
            testID="namingTemperature"
            class={input + " w-14 h-8 px-2"}
            style={text()}
            value={m.temperature()}
            onChange={(e) => m.temperature.set(e.value)}
            onCompositionChange={(e) => m.compose(e.composing)}
          />
        </View>
        <Text style={label(p)}>
          保存后，提示词和温度同步至「提示词管理」中的取名器，适用于所有作品。
        </Text>
        <View class="flex-row gap-2 justify-end">
          <Action
            compact
            label="取消设置"
            disabled={m.composing()}
            run={m.dismiss}
          />
          <Action
            compact
            label="保存设置"
            disabled={m.composing()}
            tone="primary"
            run={m.save}
          />
        </View>
      </View>
    </Scroll>
  );
}
