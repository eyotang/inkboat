import { interfaceFont } from "../ui/typography";
import { Overlay } from "nsh";
import { TopCard } from "../ui/TopPrompt";
import { Text, View, cleanup, windowSize, computed } from "nsh";
import { Button, Input, Dialog } from "nsh/base";
import {
  relationKinds,
  relationLabels,
  type RelationType,
} from "../core/characterCanvas";
import { createCharacterCanvas } from "../state/characterCanvas";
import { Glyph, type IconName } from "../ui/Glyph";
import { Action, feedback } from "../ui/Action";
import { composition, hover, type LoreProps } from "./WritingLoreForm";
import {
  WritingLoreMap,
  palette,
  tone,
  accent,
  lineColor,
  type CanvasProps,
} from "./WritingLoreMap";

const stroke = " border border-[#8778644d] dark:border-[#a69b8b55]";
const row = "flex-row items-center flex-wrap gap-2";
const text = (p: CanvasProps, size = 12, secondary = false) => ({
  fontFamily: interfaceFont,
  fontSize: size,
  color: secondary ? palette(p).secondary : palette(p).ink,
});
function Mark(p: CanvasProps & { type: RelationType }) {
  const fill = () => ({ backgroundColor: lineColor(p, p.type) });
  return (
    <View class="flex-row gap-1 items-center">
      {p.type === "enemy" ? (
        <View class="flex-row gap-0.5">
          <View class="w-1 h-1" style={fill()} />
          <View class="w-1 h-1" style={fill()} />
        </View>
      ) : (
        <View class="rounded-sm h-1 w-2.5" style={fill()} />
      )}
      <Text style={text(p, 12, true)}>{relationLabels[p.type]}</Text>
    </View>
  );
}
function Toolbar(p: CanvasProps) {
  const { g } = p;
  const tool = (
    label: string,
    icon: IconName,
    testID: string,
    run: () => void,
  ) => (
    <Button
      class={
        "h-[31px] w-[91px] flex-row items-center justify-center gap-1.5 rounded" +
        stroke +
        hover
      }
      style={{
        borderColor: tone(p).button,
        backgroundColor: palette(p).surface + "70",
      }}
      testID={testID}
      onPress={run}
    >
      <Glyph name={icon} size={12} />
      <Text style={text(p, 12, true)}>{label}</Text>
    </Button>
  );
  const zoom = (step: number) => (
    <Button
      class={
        "w-[22px] h-[22px] items-center justify-center rounded" + stroke + hover
      }
      testID={step > 0 ? "actor-zoom-in" : "actor-zoom-out"}
      accessibilityLabel={step > 0 ? "放大关系图" : "缩小关系图"}
      onPress={() => g.zoom(g.frame().scale + step)}
    >
      <Text style={text(p, 13)}>{step > 0 ? "+" : "-"}</Text>
    </Button>
  );
  return (
    <View class={row + " px-2.5 py-2 border-b border-[#988e7e42]"}>
      <View class="flex-row flex-wrap gap-2.5 items-center">
        {relationKinds.map((type) => (
          <Mark {...p} type={type} />
        ))}
      </View>
      {tool("自动整理", "sitemap", "actor-arrange", g.arrange)}
      <View class="flex-row items-center gap-1.5">
        {zoom(-0.1)}
        <Text testID="actor-zoom" style={text(p, 12, true)}>
          {Math.round(g.frame().scale * 100)}%
        </Text>
        {zoom(0.1)}
      </View>
      {tool("适应画布", "fitCanvas", "actor-fit", g.fit)}
      <Button
        class={
          "h-[19px] w-[17px] items-center border justify-center rounded-sm" +
          hover
        }
        style={{ borderColor: palette(p).secondary + "b0", borderRadius: 1 }}
        testID="actor-fullscreen"
        accessibilityLabel={g.full() ? "退出全屏" : "全屏"}
        tooltip={
          <Text class="p-1" style={text(p)}>
            {g.full() ? "退出全屏" : "全屏"}
          </Text>
        }
        onPress={g.fullscreen}
      >
        <Glyph
          name={g.full() ? "compress" : "expand"}
          size={14}
          color={palette(p).ink}
        />
      </Button>
    </View>
  );
}
function Menu(p: CanvasProps) {
  const { g } = p;
  const at = g.menu()!;
  const { node, edge, from } = at;
  const add = (
    label: string,
    icon: IconName,
    run: () => void,
    danger = false,
  ) => (
    <Button
      class={"flex-row items-center px-2.5 gap-2 h-8 rounded" + hover}
      testID={"actor-menu-" + label}
      onPress={() => {
        g.menu.set(null);
        run();
      }}
    >
      <Glyph
        name={icon}
        size={12}
        color={danger ? lineColor(p, "enemy") : palette(p).secondary}
      />
      <Text
        style={{
          ...text(p, 13),
          color: danger ? lineColor(p, "enemy") : palette(p).ink,
        }}
      >
        {label}
      </Text>
    </Button>
  );
  return (
    <View class="absolute inset-0">
      <Button
        class="absolute inset-0"
        accessibilityLabel="关闭关系图菜单"
        onPress={() => g.menu.set(null)}
      />
      <View
        class={"absolute p-1 w-[158px] rounded-lg shadow-lg" + stroke}
        style={{
          backgroundColor: palette(p).surface,
          left: Math.max(2, Math.min(at.x, g.size().width - 160)),
          top: Math.max(
            2,
            Math.min(at.y, g.size().height - (node || edge ? 77 : 45)),
          ),
        }}
      >
        {node ? (
          <View>
            {add("编辑资料", "write", () => g.profile(node))}
            {add("删除角色", "trash", () => g.removeNode(node), true)}
          </View>
        ) : edge ? (
          <View>
            {add("编辑关系", "write", () => g.open(edge))}
            {add("删除连线", "unlink", () => g.remove(edge), true)}
          </View>
        ) : (
          add(
            from ? "新建角色并连线" : "新建角色",
            from ? "link" : "addUser",
            () => g.create(at, from),
          )
        )}
      </View>
    </View>
  );
}
function Editor(p: CanvasProps) {
  const { g } = p;
  const d = () => g.editing()!;
  const reverse = computed(() => !!g.editing()?.edge.reverse);
  const field = (key: "label" | "reverse") => (
    <Input
      class={
        "h-8 rounded-md flex-1 px-2 text-[13px] dark:text-[#eee4d6]" + stroke
      }
      testID={key === "label" ? "actor-label" : "actor-reverse"}
      accessibilityLabel={key === "label" ? "关系标签" : "反向标签"}
      placeholder={
        key === "label" ? "关系标签（师徒、宿敌、青梅竹马……）" : "旧版反向标签"
      }
      maxLength={Math.max(
        12,
        (key === "label" ? d()?.edge.link.label : d()?.edge.reverse?.label)
          ?.length ?? 0,
      )}
      value={d()?.[key] ?? ""}
      onChange={(e) => {
        if (d()) {
          g.editing.set({ ...d(), [key]: e.value });
          g.message.set("");
        }
      }}
      onCompositionChange={(e) => composition(p, e.composing)}
      onSubmit={g.save}
    />
  );
  const action = (
    label: string,
    id: string,
    run: () => void,
    danger = false,
  ) => (
    <Button
      class={"h-8 px-2 rounded" + hover + stroke}
      testID={id}
      disabled={p.s.composing()}
      onPress={run}
    >
      <Text
        style={{
          ...text(p),
          color: danger ? lineColor(p, "enemy") : palette(p).ink,
        }}
      >
        {label}
      </Text>
    </Button>
  );
  return (
    <View
      class="absolute bottom-3.5 left-0 right-0 items-center"
      style={{ pointerEvents: "box-none" }}
    >
      <View
        class={"p-2.5 rounded-[10px] shadow-lg gap-2" + stroke}
        testID="actor-editor"
        style={{
          width: Math.min(420, Math.max(1, g.size().width - 14)),
          backgroundColor: palette(p).surface,
        }}
      >
        <View class="flex-row items-center gap-1 flex-wrap justify-between">
          {relationKinds.map((type) => (
            <Button
              class={"px-1 h-6 border justify-center rounded-md" + hover}
              style={{
                borderColor: d()?.type === type ? accent(p) : "transparent",
              }}
              testID={"actor-type-" + type}
              selected={d()?.type === type}
              onPress={() => g.editing.set({ ...d(), type })}
            >
              <Mark {...p} type={type} />
            </Button>
          ))}
        </View>
        {reverse() ? (
          <View class="flex-row gap-2 items-center">
            <Text style={text(p, 12, true)}>反向标签</Text>
            {field("reverse")}
          </View>
        ) : null}
        <View class="flex-row items-center gap-1.5">
          {field("label")}
          {action("保存", "actor-save", g.save)}
          {action("删除", "actor-remove", () => g.remove(d().edge), true)}
          <Button
            class={"w-6 h-7 items-center justify-center rounded" + hover}
            accessibilityLabel="关闭关系编辑"
            testID="actor-cancel"
            onPress={g.dismiss}
          >
            <Glyph name="close" size={12} />
          </Button>
        </View>
      </View>
    </View>
  );
}
function Stage(p: CanvasProps) {
  const { g } = p;
  const editing = computed(() => !!g.editing());
  return (
    <View class="flex-1">
      <Toolbar {...p} />
      {g.excluded() ? (
        <Text class="px-2 py-1" style={text(p, 12, true)}>
          部分角色来源有待核对，暂不显示关联。
        </Text>
      ) : null}
      <View class="flex-1">
        <WritingLoreMap {...p} />
        {editing() ? <Editor {...p} /> : null}
        {g.menu() ? <Menu {...p} /> : null}
        {g.message() ? (
          <Overlay
            class="absolute left-2 right-2 top-0 items-center"
            style={{ pointerEvents: "box-none" }}
          >
            <TopCard>
              <Button
                class={"px-3 py-1.5 rounded-md shadow-sm" + stroke + feedback}
                style={{ backgroundColor: palette(p).surface }}
                onPress={() => g.message.set("")}
              >
                <Text style={text(p, 12)}>{g.message()}</Text>
              </Button>
            </TopCard>
          </Overlay>
        ) : null}
      </View>
      {g.question() ? (
        <Overlay class="absolute inset-0 items-center bg-[#1f18163b]">
          <TopCard
            class={"p-4 gap-3 rounded-xl shadow-lg" + stroke}
            style={{
              width: Math.min(345, Math.max(1, g.size().width - 28)),
              backgroundColor: palette(p).surface,
            }}
          >
            <Text class="font-bold" style={text(p, 15)}>
              {g.question()?.label === "删除" ? "删除确认" : "放弃修改"}
            </Text>
            <Text style={text(p, 14)}>{g.question()?.detail}</Text>
            <View class="flex-row justify-end gap-2">
              <Action
                compact
                label="取消"
                testID="actor-keep"
                run={() => g.question.set(null)}
              />
              <Action
                compact
                label={g.question()!.label}
                testID="actor-confirm"
                tone="destructive"
                run={() => {
                  const q = g.question();
                  g.question.set(null);
                  q?.run();
                }}
              />
            </View>
          </TopCard>
        </Overlay>
      ) : null}
    </View>
  );
}
export function WritingLoreCanvas(p: LoreProps) {
  const g = createCharacterCanvas(p.app.session, p.s);
  cleanup(p.app.closing.beforeLeave(g.flush));
  cleanup(() => {
    if (!g.dirty()) g.editing.set(null);
  });
  return (
    <View class="flex-1">
      {g.full() ? (
        <Dialog
          open={!p.app.remote.pending()}
          onOpenChange={(e) => {
            if (!e.open && !p.app.remote.pending()) g.fullscreen();
          }}
          class="m-auto p-3"
          style={{
            width: windowSize().width,
            height: windowSize().height,
            backgroundColor: palette({ ...p, g }).paper,
          }}
          backdropClass="bg-[#17150f66]"
        >
          <Stage {...p} g={g} />
        </Dialog>
      ) : (
        <Stage {...p} g={g} />
      )}
    </View>
  );
}
