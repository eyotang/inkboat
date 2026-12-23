import { interfaceFont } from "../ui/typography";
import { wordCountLabel } from "../core/wordCount";
import {
  View,
  Text,
  windowSize,
  signal,
  cleanup,
  type Signal,
  type ViewRef,
} from "nsh";
import { Button, Tooltip } from "nsh/base";
import { launch } from "../state/commands";
import type { ApplicationState } from "../state/application";
import { dark, feedback } from "../ui/Action";
import { draftHistory } from "./DraftHistory";
import { bookLabel } from "../core/identity";
import { writingTags } from "../core/writingTags";
import { Glyph } from "../ui/Glyph";
import { WritingGlyph, writingAnchor, type WritingIcon } from "./WritingStyle";
import { colors } from "./Skin";
import { directoryWidth } from "./Directory";
import { formatWords } from "../core/writingPlan";
import { WritingExit } from "./WritingExit";
import { WorkflowEntry } from "../overlays/WorkflowRail";
import type { WorkflowRailState } from "../overlays/WorkflowView";

export type WritingMenu =
  | ""
  | "导入字体"
  | "字体"
  | "背景"
  | "偏好"
  | "敏感词"
  | "AI 补全设置";
export type ToolbarProps = {
  app: ApplicationState;
  menu: Signal<WritingMenu>;
  flow?: WorkflowRailState;
  sideWidth?: () => number;
};
export const expandedDesk = () =>
  windowSize().width >= 850 && windowSize().height >= 540;

const plain = "flex-row items-center justify-center rounded h-7 ";
const idle = "bg-[#8c806003] hover:bg-[#8e806f22] dark:hover:bg-[#e6d8c81f]";
const active =
  "bg-[#82715b20] hover:bg-[#82715b32] dark:bg-[#f2e2cc29] dark:hover:bg-[#f2e2cc3d]";
function Tool(p: {
  name: string;
  label?: string;
  anchor?: (ref: ViewRef) => void;
  iconOnly?: boolean;
  icon: WritingIcon;
  run: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  const iconSize = () => {
    if (p.name === "书架") return 11;
    if (["取名", "取词", "背景"].includes(p.name)) return 17;
    if (["字体", "排版", "全屏", "退出全屏"].includes(p.name)) return 12;
    return 14;
  };
  const color = () =>
    dark()
      ? p.active
        ? "#fff8ec"
        : "#d1c8bc"
      : p.active
        ? "#30271f"
        : "#625a50";
  return (
    <Button
      ref={(ref) => p.anchor?.(ref)}
      onPress={() => {
        if (!p.disabled) p.run();
      }}
      disabled={p.disabled}
      selected={p.active}
      accessibilityLabel={p.name}
      testID={
        p.name === "历史"
          ? "historyOpen"
          : p.name === "替换"
            ? "findOpen"
            : "toolbar-" + p.name
      }
      tooltip={
        p.iconOnly ? (
          <Tooltip class="rounded bg-[#423c34] px-2 py-1">
            <Text class="text-xs text-white">{p.name}</Text>
          </Tooltip>
        ) : undefined
      }
      class={plain + (p.active ? active : idle) + " gap-1" + feedback}
      style={{
        opacity: p.disabled ? 0.32 : 1,
        paddingHorizontal: windowSize().width < 500 || p.iconOnly ? 3 : 4,
        // Reserve the full label width as the system enters full screen.
        minWidth:
          expandedDesk() && !p.iconOnly
            ? iconSize() +
              (p.name === "退出全屏" ? 68 : 40) +
              (windowSize().width >= 1360 &&
              ["字体", "背景", "取名", "全屏", "退出全屏"].includes(p.name)
                ? 0.5
                : 0)
            : undefined,
      }}
    >
      {windowSize().width >= 820 || p.iconOnly ? (
        <WritingGlyph name={p.icon} size={iconSize()} color={color()} />
      ) : null}
      {p.iconOnly ? null : (
        <Text
          style={{
            fontSize: windowSize().width < 460 ? 12 : 14,
            color: color(),
          }}
        >
          {p.label ?? p.name}
        </Text>
      )}
    </Button>
  );
}
function Divider(p: { roomy?: boolean }) {
  return (
    <View
      class="w-px h-5 bg-[#655e561a]"
      style={{ marginHorizontal: p.roomy ? 6 : 4 }}
    />
  );
}
function UndoTools(p: {
  app: ApplicationState;
  compact?: boolean;
  roomy?: boolean;
}) {
  const history = draftHistory(p.app);
  const command = (direction: "undo" | "redo", name: string) => (
    <Button
      class={plain + idle + feedback}
      style={{
        width: p.compact || p.roomy ? 22 : 28,
        opacity: history.available(direction) ? 1 : 0.32,
      }}
      testID={"draft-" + direction}
      accessibilityLabel={name}
      tooltip={
        <Tooltip class="rounded bg-[#423c34] px-2 py-1">
          <Text class="text-xs text-white">{name}</Text>
        </Tooltip>
      }
      disabled={!history.available(direction)}
      onPress={() => history.move(direction)}
    >
      <Glyph name={direction} size={14} color={colors(p.app).secondary} />
    </Button>
  );
  return (
    <View
      class="flex-row items-center"
      style={{ gap: p.compact ? 1 : p.roomy ? 12 : expandedDesk() ? 6 : 4 }}
    >
      {expandedDesk() && !p.compact ? <Divider roomy={p.roomy} /> : null}
      {command("undo", "撤销")}
      {command("redo", "重做")}
      {expandedDesk() && !p.compact ? <Divider roomy={p.roomy} /> : null}
    </View>
  );
}

function ToolsButton(p: { app: ApplicationState }) {
  const nav = p.app.navigation;
  const toggle = () => {
    if (!p.app.closing.flush()) return;
    nav.drawer.set(false);
    nav.typesetting.set(null);
    nav.panel.set(!nav.panel());
    nav.section.set("");
  };
  return expandedDesk() ? (
    <Button
      class={plain + (nav.panel() ? active : idle) + " w-6 mr-1.5" + feedback}
      accessibilityLabel="工具"
      selected={nav.panel()}
      onPress={toggle}
      tooltip={
        <Tooltip class="rounded bg-[#423c34] px-2 py-1">
          <Text class="text-xs text-white">工具</Text>
        </Tooltip>
      }
    >
      <View class="rounded-full items-center justify-center w-3 h-3 border border-[#948c8180]">
        <Text style={{ fontSize: 10, color: colors(p.app).secondary + "b0" }}>
          ?
        </Text>
      </View>
    </Button>
  ) : (
    <Tool name="工具" icon="tools" active={nav.panel()} run={toggle} />
  );
}

function Commands(p: ToolbarProps) {
  const app = p.app,
    nav = app.navigation,
    { typesetting, panel, drawer, section, toggle } = nav;
  let anchor: ViewRef | undefined;
  cleanup(
    app.find.anchor(async () => {
      const rect = await anchor?.measure();
      if (!rect) return null;
      const { width, height } = rect.bounds.size;
      return {
        x: rect.pagePosition.x + width / 2 - 240,
        y: rect.pagePosition.y + height + 10,
      };
    }),
  );
  const editing = () => !panel() && !nav.richVisible();
  const space = () =>
    windowSize().width -
    (p.flow?.dockWidth() ?? 0) -
    (p.sideWidth?.() ?? 0) -
    (nav.visible() && nav.wide() ? directoryWidth(app) : 0) -
    48;
  const roomy = () => expandedDesk() && space() >= 1000;
  const workflow = () => expandedDesk() && p.flow?.mode();
  const small = () =>
    (workflow() && space() < 590) || (!!p.sideWidth?.() && space() < 740);
  const typeset = () => {
    if (!app.closing.flush()) return;
    drawer.set(false);
    panel.set(false);
    section.set("");
    typesetting.set(app.session.c());
  };
  const popover = (name: WritingMenu) => {
    if (app.closing.flush()) p.menu.set(name);
  };
  const references = () => (
    <Tool
      name="素材"
      icon="layers"
      iconOnly={expandedDesk() && space() < 890}
      active={section() === "参考"}
      run={() => {
        if (!app.closing.flush()) return;
        if (section() === "参考") section.set("");
        else app.cards.show(app.cards.kind());
      }}
    />
  );
  const setting = () =>
    app.appearance.shown(0) ? (
      <Tool
        name="设定"
        icon="sliders"
        iconOnly={expandedDesk() && space() < 890}
        active={section() === "设定"}
        run={() => {
          if (app.closing.flush()) toggle("设定");
        }}
      />
    ) : null;
  return (
    <View
      class="flex-1 flex-row items-center"
      style={{
        gap:
          small() || windowSize().width < 500
            ? 2
            : roomy()
              ? 12
              : expandedDesk() && space() >= 860
                ? 10
                : 5,
      }}
    >
      {expandedDesk() && editing() ? (
        <View class="flex-row" style={{ gap: roomy() ? 12 : 10 }}>
          <Tool
            name="字体"
            anchor={(ref) => writingAnchor(app, "字体", ref)}
            icon="type"
            iconOnly={small()}
            active={p.menu() === "字体"}
            run={() => popover("字体")}
          />
          <Tool
            name="背景"
            anchor={(ref) => writingAnchor(app, "背景", ref)}
            icon="shirt"
            iconOnly={small()}
            active={p.menu() === "背景"}
            run={() => popover("背景")}
          />
        </View>
      ) : null}
      {!expandedDesk() ? <View class="flex-1" /> : null}
      {editing() && windowSize().width >= 390 ? (
        <UndoTools app={app} compact={small()} roomy={roomy()} />
      ) : null}
      {editing() ? (
        <View
          class="flex-row"
          style={{
            gap:
              windowSize().width < 500
                ? 2
                : roomy()
                  ? 12
                  : expandedDesk() && space() >= 860
                    ? 10
                    : 5,
          }}
        >
          <Tool
            name="排版"
            icon="indent"
            disabled={app.workflow.contentLocked()}
            run={typeset}
            iconOnly={small()}
          />
          {expandedDesk() && !workflow() ? (
            <Tool
              name="偏好"
              anchor={(ref) => writingAnchor(app, "偏好", ref)}
              iconOnly={small()}
              icon="gear"
              active={p.menu() === "偏好"}
              run={() => popover("偏好")}
            />
          ) : null}
          {!expandedDesk() ? references() : null}
        </View>
      ) : null}
      {workflow() || small() ? (
        <View class="flex-1" />
      ) : expandedDesk() ? (
        <View class="flex-1 flex-row justify-center items-center">
          <View
            testID="writingShortcuts"
            class={
              "flex-row gap-1 items-center" +
              (editing() && !["参考", "设定"].includes(section())
                ? " opacity-0 group-hover:opacity-100 focus-within:opacity-100"
                : "")
            }
          >
            {editing() ? references() : null}
            {setting()}
          </View>
        </View>
      ) : null}
      {editing() ? (
        <Tool
          name={app.screen.active() ? "退出全屏" : "全屏"}
          icon={app.screen.active() ? "compress" : "expand"}
          iconOnly={small() || (!expandedDesk() && app.screen.active())}
          run={() => {
            if (!app.closing.flush()) return;
            app.screen.toggle();
            if (!app.find.visible()) app.manuscript.resume();
          }}
        />
      ) : null}
      {!expandedDesk() ? setting() : null}
      {app.appearance.shown(1) ? (
        <Tool
          name="替换"
          label={expandedDesk() ? "查找" : "替换"}
          icon="search"
          iconOnly={small()}
          anchor={(r) => {
            anchor = r;
          }}
          active={app.find.visible()}
          run={app.find.toggle}
        />
      ) : null}
      {workflow() && editing() ? (
        <Tool
          name="取词"
          icon="notebook"
          disabled={app.workflow.actionLocked()}
          iconOnly={small()}
          run={() => p.flow?.expand("词库")}
        />
      ) : expandedDesk() && editing() && section() !== "模型草稿" ? (
        <View
          class="flex-row"
          style={{
            gap: small() ? 3 : roomy() ? 12 : space() >= 860 ? 10 : 7,
          }}
        >
          <Tool
            name="取名"
            icon="signature"
            disabled={app.workflow.actionLocked()}
            iconOnly={space() < 740}
            active={app.naming.visible()}
            run={app.naming.open}
          />
          <Tool
            name="取词"
            icon="notebook"
            disabled={app.workflow.actionLocked()}
            iconOnly={space() < 740}
            run={() => {
              if (app.closing.flush()) app.wordLibrary.open();
            }}
          />
          <Tool
            name="画师"
            icon="image"
            disabled={app.workflow.actionLocked()}
            iconOnly={space() < 740}
            run={() => {
              if (app.closing.flush()) app.artist.open();
            }}
          />
        </View>
      ) : null}
      {app.appearance.shown(2) ? (
        <Tool
          name="历史"
          icon="history"
          iconOnly={small()}
          active={section() === "历史"}
          run={() => {
            if (app.closing.flush()) nav.openHistory();
          }}
        />
      ) : null}
      {!expandedDesk() ? <ToolsButton app={app} /> : null}
    </View>
  );
}

export function Toolbar(
  p: ToolbarProps & { words: string; chapterWords: number; totalWords: number },
) {
  const app = p.app,
    { b, data } = app.session,
    { wide, drawer, drawerClosed, visible, leave } = app.navigation;
  const exiting = signal(false);
  const backToShelf = () => {
    if (!app.closing.flush()) return;
    if (app.session.failed()) exiting.set(true);
    else leave();
  };
  const tags = () => {
    return writingTags(b()).slice(
      0,
      p.flow?.eligible() && windowSize().width < 1080
        ? 0
        : windowSize().width < 1080
          ? 1
          : 2,
    );
  };
  return (
    <View
      class="flex-row items-center border-b border-[#988e7e40]"
      style={{
        paddingHorizontal: expandedDesk() ? 12 : 5,
        height: expandedDesk() ? 56 : 48,
        gap: windowSize().width < 500 ? 2 : 5,
        backgroundColor: colors(app).surface + "80",
        borderColor: colors(app).divider,
      }}
    >
      {expandedDesk() ? (
        <Button
          class={plain + idle + " px-1 gap-1" + feedback}
          accessibilityLabel="退出"
          testID="writingExit"
          onPress={() => {
            if (app.closing.flush()) exiting.set(true);
          }}
          disabled={app.closing.composing()}
        >
          <Glyph name="left" size={10} color={colors(app).secondary} />
          <Text class="text-sm" style={{ color: colors(app).secondary }}>
            退出
          </Text>
        </Button>
      ) : (
        <Tool name="书架" icon="left" run={backToShelf} />
      )}
      {!wide() || !expandedDesk() ? (
        <Tool
          name="目录"
          icon="contents"
          iconOnly={expandedDesk()}
          active={visible()}
          run={() => {
            if (!app.closing.flush()) return;
            if (wide()) {
              drawer.set(false);
              drawerClosed.set(!drawerClosed());
            } else drawer.set(!drawer());
          }}
        />
      ) : null}
      {expandedDesk() ? (
        <View class="flex-1 flex-row gap-2 items-center pl-[6px] pr-1">
          <View class="h-4 w-px bg-[#9c928352] mr-2" />
          <Button
            class={plain + idle + " mr-2" + feedback}
            accessibilityLabel="书架"
            tooltip={
              <Tooltip class="rounded bg-[#423c34] px-2 py-1">
                <Text class="text-xs text-white">返回书架</Text>
              </Tooltip>
            }
            disabled={app.closing.composing()}
            onPress={backToShelf}
          >
            <Text
              style={{
                fontFamily: interfaceFont,
                fontSize: 20,
                letterSpacing: 1,
                fontWeight: "bold",
                maxWidth:
                  windowSize().width * (p.flow?.eligible() ? 0.2 : 0.32),
                numberOfLines: 1,
                color: colors(app).ink,
              }}
            >
              {bookLabel(data(), b())}
            </Text>
          </Button>
          {tags().map((tag, index) => (
            <Text
              testID={"writingTag-" + index}
              class="text-xs px-2 py-0.5 rounded-[2px] bg-[#a69d8e20] border border-[#a69d8e3d]"
              style={{
                fontFamily: interfaceFont,
                maxWidth: 120,
                numberOfLines: 1,
                color: colors(app).secondary,
              }}
            >
              {tag}
            </Text>
          ))}
          <View class="flex-1" />
          {p.flow?.eligible() ? <WorkflowEntry flow={p.flow} /> : null}
          <Button
            class={
              "flex-row gap-3 items-center h-7 pl-2 rounded hover:bg-[#9f897316]" +
              feedback
            }
            accessibilityLabel={p.words}
            onPress={() => {
              if (app.closing.flush()) launch(app, "码字统计");
            }}
            tooltip={
              <Tooltip class="rounded bg-[#423c34] px-2 py-1">
                <Text class="text-xs text-white">
                  查看码字统计 ·{" "}
                  {app.desk.prefs().wordCountMode === "all" &&
                  app.desk.prefs().spaces
                    ? "统计空白"
                    : wordCountLabel(app.desk.prefs().wordCountMode)}
                </Text>
              </Tooltip>
            }
          >
            <View class="flex-row gap-1 items-center">
              <Glyph
                name="bars"
                size={11}
                color={colors(app).secondary + "88"}
              />
              <Text
                class="text-xs"
                style={{
                  fontFamily: interfaceFont,
                  color: colors(app).secondary,
                }}
              >
                本章: {p.chapterWords}
              </Text>
            </View>
            <Text
              class="text-xs"
              style={{ fontFamily: interfaceFont, color: colors(app).secondary }}
            >
              总字数: {formatWords(p.totalWords)}
            </Text>
          </Button>
          <ToolsButton app={app} />
          <View class="h-6 w-px" style={{ backgroundColor: colors(app).ink }} />
        </View>
      ) : (
        <Commands app={app} menu={p.menu} />
      )}
      {exiting() ? (
        <WritingExit app={app} close={() => exiting.set(false)} />
      ) : null}
    </View>
  );
}

export function EditingToolbar(p: ToolbarProps) {
  return (
    <View
      class={
        "group flex-row h-10 items-center border-b border-[#988e7e40] bg-[#9d938312] " +
        (p.sideWidth?.() ? "px-1.5" : "px-4")
      }
      style={{
        backgroundColor: colors(p.app).bar + "8c",
        borderColor: colors(p.app).divider,
      }}
    >
      <Commands
        app={p.app}
        menu={p.menu}
        flow={p.flow}
        sideWidth={p.sideWidth}
      />
    </View>
  );
}
