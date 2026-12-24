import { codeOnly } from "../core/modelProfiles";
import { interfaceFont } from "../ui/typography";
import { Text, View, signal } from "nsh";
import { Input, Select } from "nsh/base";
import { planChoices } from "../core/plans";
import type { ApplicationState } from "../state/application";
import { dark } from "../ui/Action";
import { PlanIcon } from "./PlanIcon";

type Plans = ApplicationState["plans"];
type Field = Parameters<Plans["update"]>[0];
export const card =
  "rounded-[10px] shadow-sm border border-[#ded9ce] dark:border-[#534f48]";
export const panel = card + " px-5 py-4 gap-3";
export const serif = interfaceFont;
export const heading = "text-lg font-bold text-[#2b241e] dark:text-[#f7f3ed]";
export const muted = "text-[13px] text-[#72685e] dark:text-[#c9c2b6]";
export const accent = "text-[#843629] dark:text-[#ffb8a2]";

export const fields = {
  platform: "发布平台",
  reader: "目标读者",
  genre: "小说类型",
  tags: "风格标签",
  model: "本次模型",
  targetWords: "目标字数",
  chapterTargetWords: "单章字数",
  protagonist: "主角性别",
  storyPerspective: "叙事人称",
  title: "预定书名",
  direction: "方向补充",
};

function toggleTag(value: string, tag: string) {
  const tags = new Set(value.split(/[\s，,、]+/).filter(Boolean));
  if (tags.has(tag)) tags.delete(tag);
  else tags.add(tag);
  return Array.from(tags).join("、");
}

// As in Nex PopupSelect, place the menu under the trigger. An adjacent
// native input keeps custom genres, legacy values and local models editable.
export function Choice(p: {
  app: ApplicationState;
  name: keyof typeof fields;
  width?: number;
}) {
  const m = p.app.plans,
    key = p.name;
  const models = p.app.models;
  const defaultModel = models.scenes.plan.resolve;
  const defaultLabel = () => "跟随默认 · " + (defaultModel() || "未设置");
  const options = () =>
    key === "model"
      ? [
          defaultLabel(),
          ...new Set(
            [
              ...models.rows(),
              ...models.profiles
                .options()
                .filter((row) => row.enabled)
                .map((row) => row.code),
            ].filter((code) => models.profiles.enabled(code)),
          ),
        ]
      : key === "title" || key === "direction"
        ? []
        : planChoices[key];
  const required = ["platform", "reader", "genre"].includes(key);
  const value = () => m.draft()[key] ?? "";
  const focus = signal(false);
  return (
    <View class="gap-1.5 justify-end" style={{ width: p.width }}>
      <View class="flex-row items-center gap-1">
        <Text
          class="text-xs text-[#453e36] dark:text-[#f1eee5]"
          style={{ fontFamily: serif }}
        >
          {fields[key]}
        </Text>
        {required ? (
          <Text class="text-xs text-[#a44436] dark:text-[#ffb8a2]">*</Text>
        ) : null}
      </View>
      <View
        class="flex-row items-center rounded-md bg-[#fffefa] dark:bg-[#352f29] border"
        style={{
          height: key === "model" ? 34 : 38,
          borderColor: focus()
            ? dark()
              ? "#ffc4aa"
              : "#913e2c"
            : dark()
              ? "#776e62"
              : "#c9c2b7",
        }}
      >
        <Input
          testID={"plan-" + key}
          accessibilityLabel={fields[key]}
          class="flex-1 h-8 text-[13px] pl-3 pr-1 text-[#302820] dark:text-[#faf7ef]"
          style={{
            fontFamily: serif,
            placeholderColor: dark() ? "#c9c2b6" : "#655e56",
          }}
          placeholder={
            key === "model"
              ? defaultModel()
                ? "请选择或输入模型"
                : defaultLabel()
              : required
                ? "请选择或输入"
                : "可选"
          }
          selectTextOnFocus={key !== "tags"}
          value={value()}
          onFocus={() => focus.set(true)}
          onBlur={() => focus.set(false)}
          onChange={(e) => m.update(key, e.value)}
        />
        {key === "model" &&
        (p.width ?? 200) >= 184 &&
        value() === defaultModel() ? (
          <Text
            style={{
              marginRight:
                !value() && !focus() ? Math.max(6, (p.width ?? 200) - 202) : 6,
            }}
            class="rounded-full px-2 py-0.5 text-[11px] bg-[#ebf8c5] text-[#465d23] dark:bg-[#475433] dark:text-[#e7f4bc]"
          >
            默认
          </Text>
        ) : null}
        {options().length ? (
          <Select
            testID={"plan-pick-" + key}
            accessibilityLabel={"选择" + fields[key]}
            items={options().map((title) => ({ value: title, title: key === "model" ? codeOnly(title) : title }))}
            value={key === "tags" ? null : value()}
            onChange={(e) => {
              if (e.value)
                m.update(
                  key,
                  key === "tags"
                    ? toggleTag(value(), e.value)
                    : key === "model" && e.value === defaultLabel()
                      ? defaultModel()
                      : e.value,
                );
            }}
            cover={false}
            placement="bottom"
            align="end"
            popupClass="rounded-lg border border-[#cec6bc] bg-[#fffefa] dark:bg-[#352f29] dark:border-[#776e62] p-1"
            popupStyle={{ minWidth: 168 }}
            itemClass="flex-row items-center h-8 px-3 rounded text-sm text-[#302820] dark:text-[#faf7ef] focus:bg-[#f3e6de] dark:focus:bg-[#425c59] selected:font-bold"
            trigger={
              <View class="w-9 h-8 items-center justify-center hover:bg-[#eeeae3] dark:hover:bg-[#514d42]">
                <PlanIcon
                  name="down"
                  size={11}
                  color={dark() ? "#d8cbb9" : "#8c8277"}
                />
              </View>
            }
          />
        ) : null}
      </View>
    </View>
  );
}

export function ChoiceGrid(p: {
  app: ApplicationState;
  width: number;
  keys: (keyof typeof fields)[];
}) {
  const direction = () => p.keys.length === 5 && p.width > 998;
  const cols = () =>
    p.width <= 718 && p.keys.length === 5 && p.app.navigation.shelf()
      ? 1
      : direction()
        ? 5
        : Math.max(
            1,
            Math.min(
              p.keys.length === 5 ? 3 : p.keys.length,
              Math.floor((p.width + 14) / 150),
            ),
          );
  const weights = [0.9, 0.72, 0.95, 1.35, 1.2];
  const width = (index: number) =>
    Math.floor(
      direction()
        ? ((p.width - 56) * weights[index]) / 5.12
        : (p.width + 14) / cols() - 14,
    );
  return (
    <View class="flex-row flex-wrap gap-3.5">
      {p.keys.map((key, i) => (
        <Choice app={p.app} name={key} width={width(i)} />
      ))}
    </View>
  );
}

export function WritingField(p: {
  m: Plans;
  name: Field;
  placeholder: string;
  height: number;
  limit?: number;
}) {
  const value = () => p.m.draft()[p.name] ?? "";
  const focus = signal(false);
  return (
    <View
      class="bg-[#fdfbf6] dark:bg-[#352f29] rounded-lg border"
      style={{
        borderColor: focus()
          ? dark()
            ? "#ffc4aa"
            : "#913e2c"
          : dark()
            ? "#776e62"
            : "#c9c2b7",
      }}
    >
      <Input
        testID={"plan-" + p.name}
        accessibilityLabel={p.placeholder}
        multiline
        maxLength={p.limit && value().length <= p.limit ? p.limit : undefined}
        class="text-[#302820] dark:text-[#faf7ef]"
        style={{
          height: p.height,
          paddingHorizontal: p.name === "idea" ? 18 : 15,
          paddingVertical: p.name === "idea" ? 16 : 12,
          fontSize: p.name === "idea" ? 16 : 14,
          fontFamily: serif,
          lineHeight: 25,
          placeholderColor: dark() ? "#c9c2b6" : "#91877c",
        }}
        placeholder={p.placeholder}
        value={value()}
        onFocus={() => focus.set(true)}
        onBlur={() => focus.set(false)}
        onChange={(e) => p.m.update(p.name, e.value)}
      />
      {p.limit ? (
        <Text
          class="text-right pb-2 pr-4 text-xs text-[#756c61] dark:text-[#c9c2b6]"
          style={{ fontFamily: serif }}
        >
          {value().length} / {p.limit}
        </Text>
      ) : null}
    </View>
  );
}
