import { View, Text, fontScale, signal, type JSX } from "nsh";
import { Button, Select, Input } from "nsh/base";
import {
  modelDetails,
  rowKey,
  type ModelRow,
  type Manager,
} from "../state/modelManager";
import { CenterTheme, centerSerif as serif } from "./CenterParts";
import { Glyph } from "../ui/Glyph";
import { feedback, dark } from "../ui/Action";
import type { ModelProps } from "./ModelDefaults";

function AddButton(p: { m: Manager; first?: boolean }) {
  const c = CenterTheme(),
    m = p.m;
  const label = p.first ? "添加第一个模型" : "添加模型";
  return (
    <Button
      testID={p.first ? "models-add-first" : "models-add"}
      accessibilityLabel={label}
      onPress={() => m.add("text")}
      disabled={m.busy() || m.locked("text") || !!m.checking()}
      class={
        "flex-row items-center justify-center gap-1.5 rounded-md hover:opacity-90" +
        feedback
      }
      style={{
        backgroundColor: c().fill,
        backgroundImage: "linear-gradient(115deg,#ffffff27,transparent 70%)",
        width: (p.first ? 158 : 92) * fontScale(),
        minHeight: (p.first ? 38 : 30) * fontScale(),
        boxShadow: "0px 3px 6px #411f1829",
      }}
    >
      <Glyph name="plus" size={p.first ? 14 : 12} color="#ffffff" />
      <Text
        class={
          p.first
            ? "text-sm font-bold text-white"
            : "text-xs font-bold text-white"
        }
        style={serif}
      >
        {label}
      </Text>
    </Button>
  );
}
const statuses = [
  { value: "all", title: "全部状态" },
  { value: "enabled", title: "启用" },
  { value: "disabled", title: "禁用" },
];
function Filters(p: ModelProps) {
  const c = CenterTheme(),
    m = p.m,
    focused = signal(false);
  const stack = () => p.width() < 780 * fontScale();
  const wrap = () => p.width() < 430 * fontScale();
  return (
    <View class={stack() ? "gap-2" : "flex-row gap-2 items-center"}>
      <View class="flex-1 gap-1">
        <Text
          class="text-[15px] leading-[21px] font-bold"
          style={{ ...serif, color: c().ink }}
        >
          我的模型
        </Text>
        <Text
          class="text-xs leading-[19px]"
          style={{ ...serif, color: c().muted }}
        >
          {m.filtered().length} 条配置 · 点击刷新可更新供应商模型列表
        </Text>
      </View>
      <View
        class="flex-row flex-wrap gap-2 items-center"
        style={{ width: stack() ? p.width() : Math.min(540, p.width() * 0.57) }}
      >
        <View
          class="flex-row items-center gap-1.5 px-2 h-[34px] rounded-md border"
          style={{
            width: wrap() ? p.width() : undefined,
            flexGrow: wrap() ? 0 : 1,
            flexBasis: wrap() ? undefined : 0,
            backgroundColor: c().control,
            borderColor: focused() ? c().accent : c().edge,
          }}
        >
          <Glyph name="search" size={12} color={c().muted} />
          <Input
            testID="modelSearch"
            class="flex-1 h-8 text-xs"
            value={m.keyword()}
            placeholder="搜索名称或代码"
            accessibilityLabel="搜索名称或代码"
            style={{ color: c().ink, placeholderColor: c().muted }}
            onChange={(e) => m.keyword.set(e.value)}
            onFocus={() => focused.set(true)}
            onBlur={() => focused.set(false)}
          />
          {m.keyword() ? (
            <Button
              testID="models-clear"
              accessibilityLabel="清空搜索"
              class={"w-5 h-7 items-center justify-center" + feedback}
              onPress={() => m.keyword.set("")}
            >
              <Glyph name="close" color={c().muted} size={11} />
            </Button>
          ) : null}
        </View>
        <Select
          testID="models-status"
          accessibilityLabel="模型状态"
          items={statuses}
          value={m.status()}
          class="rounded-md border"
          style={{
            borderColor: c().edge,
            backgroundColor: c().control,
            width: 110 * fontScale(),
          }}
          cover={false}
          placement="bottom"
          offset={6}
          popupClass="border rounded-md p-1"
          popupStyle={{
            backgroundColor: c().surface,
            borderColor: c().border,
            width: 110 * fontScale(),
          }}
          itemClass="px-2 py-1.5 rounded-md hover:bg-[#aa81461a] selected:bg-[#a37e522b]"
          trigger={
            <View class="flex-row items-center gap-1 h-8 px-2">
              <Text class="flex-1 text-xs" style={{ ...serif, color: c().ink }}>
                {statuses.find((v) => v.value === m.status())?.title}
              </Text>
              <Glyph name="angleDown" color={c().muted} size={12} />
            </View>
          }
          renderItem={(s) => (
            <Text
              testID={"models-filter-" + s.value}
              class="text-xs"
              style={{ ...serif, color: c().ink }}
            >
              {s.title}
            </Text>
          )}
          onChange={(e) => m.status.set(e.value || "all")}
        />
        <AddButton m={m} />
      </View>
    </View>
  );
}
const columns = [
  ["配置名称", 117],
  ["默认模型 ID", 187],
  ["场景", 73],
  ["状态", 124],
  ["测试", 124],
  ["接口", 256],
  ["操作", 265],
] as const;
function ModelLine(p: ModelProps & { row: ModelRow; wide: boolean }) {
  const c = CenterTheme(),
    m = p.m;
  const row = () => p.row,
    profile = () => row().profile,
    key = () => rowKey(row()),
    details = () => modelDetails(profile().code);
  const pending = () => m.active(row()),
    enabled = () => profile().enabled,
    locked = () => m.busy() || m.locked(row().scene);
  const ink = () => (enabled() ? c().ink : c().muted);
  const cell = (index: number, children: JSX.Element) => (
    <View
      class={p.wide ? "justify-center px-2" : "flex-row items-center gap-2"}
      style={{
        width: p.wide ? (p.width() * columns[index][1]) / 1146 : p.width(),
      }}
    >
      {!p.wide && index !== 6 ? (
        <Text class="text-xs w-14" style={{ ...serif, color: c().muted }}>
          {columns[index][0]}
        </Text>
      ) : null}
      {children}
    </View>
  );
  const action = (
    id: string,
    label: string,
    run: () => void,
    disabled = false,
  ) => (
    <Button
      testID={"models-" + id + "-" + key()}
      accessibilityLabel={label + profile().name}
      disabled={disabled}
      onPress={run}
      class={
        "justify-center min-h-[30px] min-w-[34px] items-center px-1 hover:opacity-70 disabled:opacity-50" +
        feedback
      }
    >
      <Text class="text-xs font-bold" style={{ ...serif, color: c().accent }}>
        {label}
      </Text>
    </Button>
  );
  const change = () => void m.change(row());
  const status = () =>
    pending()
      ? "测试中 " + m.elapsed() + "s"
      : m.result(row())?.label || "未测试";
  return (
    <View
      testID={"models-row-" + key()}
      class={
        p.wide
          ? "flex-row items-center min-h-[54px] border-b"
          : "gap-2 py-3 border-b"
      }
      style={{ borderColor: c().border }}
    >
      {cell(
        0,
        <View class={p.wide ? "gap-0.5" : "flex-1 gap-0.5"}>
          <Text
            class="text-xs font-bold leading-[17px] line-clamp-2"
            style={{ ...serif, color: ink() }}
          >
            {profile().name}
          </Text>
          <Text
            class="text-[11px] leading-4"
            style={{ ...serif, color: c().muted }}
          >
            {details().name}
            {p.app.remote.catalog.ids(profile().code).length
              ? " · " + p.app.remote.catalog.ids(profile().code).length + " 个模型"
              : ""}
          </Text>
        </View>,
      )}
      {cell(
        1,
        <Text
          class={p.wide ? "text-xs line-clamp-2" : "text-xs flex-1"}
          style={{ color: ink(), fontFamily: "Menlo" }}
        >
          {details().model}
        </Text>,
      )}
      {cell(
        2,
        <Text class="text-xs" style={{ ...serif, color: ink() }}>
          {row().scene === "text" ? "文字" : "生图"}
        </Text>,
      )}
      {cell(
        3,
        <Button
          testID={"models-switch-" + key()}
          accessibilityLabel={(enabled() ? "禁用" : "启用") + profile().name}
          selected={enabled()}
          disabled={locked() || !!m.checking()}
          onPress={change}
          class={
            "self-start flex-row items-center gap-1 px-0.5 min-h-[22px] rounded-full hover:opacity-85" +
            feedback
          }
          style={{
            backgroundColor: enabled()
              ? c().fill
              : dark()
                ? "#655f57"
                : "#b5afa8",
          }}
        >
          {!enabled() ? (
            <View class="w-[18px] h-[18px] rounded-full bg-white" />
          ) : null}
          <Text class="text-xs text-white px-1" style={serif}>
            {enabled() ? "启用" : "禁用"}
          </Text>
          {enabled() ? (
            <View class="w-[18px] h-[18px] rounded-full bg-white" />
          ) : null}
        </Button>,
      )}
      {cell(
        4,
        <View class="flex-row items-center flex-wrap gap-1">
          <View
            class="rounded border px-[7px] min-h-5 justify-center"
            style={{ borderColor: c().edge }}
          >
            <Text
              class="text-xs"
              style={{
                ...serif,
                color: m.result(row())?.passed ? "#498b61" : c().muted,
              }}
            >
              {status()}
            </Text>
          </View>
          {m.result(row())?.ms !== undefined ? (
            <Text class="text-[11px]" style={{ color: c().muted }}>
              {m.result(row())?.ms}ms
            </Text>
          ) : null}
        </View>,
      )}
      {cell(
        5,
        <Text
          class={p.wide ? "text-xs line-clamp-2" : "text-xs flex-1"}
          style={{ ...serif, color: ink() }}
        >
          {details().base}
        </Text>,
      )}
      {cell(
        6,
        <View class="flex-row flex-wrap items-center">
          {action(
            "test",
            pending() ? "取消" : "测试",
            () => (pending() ? m.cancel() : void m.test(row())),
            !pending() && (locked() || !!m.checking() || !enabled()),
          )}
          {action(
            "edit",
            "编辑",
            () => m.add(row().scene, profile()),
            locked() || !!m.checking(),
          )}
          {action(
            "toggle",
            enabled() ? "禁用" : "启用",
            change,
            locked() || !!m.checking(),
          )}
          {action(
            "delete",
            "删除",
            () => {
              m.clear();
              m.deleting.set(row());
            },
            locked() || !!m.checking(),
          )}
        </View>,
      )}
    </View>
  );
}
export function ModelLibrary(p: ModelProps) {
  const c = CenterTheme(),
    m = p.m;
  const wide = () => p.width() >= 850 * fontScale();
  return (
    <View
      testID="models-library"
      class="rounded-lg border p-3.5 gap-3"
      style={{
        backgroundColor: c().surface + "e0",
        borderColor: c().border,
        boxShadow: "0px 4px 14px #331f1214",
      }}
    >
      <Filters {...p} />
      {!m.filtered().length ? (
        <View
          class="min-h-[127px] gap-3 rounded-lg items-center justify-center border p-2"
          style={{ borderStyle: "dashed", borderColor: c().edge + "aa" }}
        >
          <Text
            class="text-[13px] text-center"
            style={{ ...serif, color: c().muted }}
          >
            {m.rows().length
              ? "没有符合筛选条件的模型"
              : "还没有模型。接入你的供应商后，AI 功能会自动使用它。"}
          </Text>
          {!m.rows().length ? <AddButton m={m} first /> : null}
        </View>
      ) : (
        <View>
          {wide() ? (
            <View
              class="flex-row min-h-[35px] items-center border-b"
              style={{ borderColor: c().border }}
            >
              {columns.map(([label, size]) => (
                <View class="px-2" style={{ width: (p.width() * size) / 1146 }}>
                  <Text
                    class="text-xs font-bold"
                    style={{ ...serif, color: c().muted }}
                  >
                    {label}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          {m.filtered().map((row) => (
            <ModelLine {...p} row={row} wide={wide()} />
          ))}
        </View>
      )}
    </View>
  );
}
