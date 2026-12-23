import { TopDialog } from "../ui/TopPrompt";
import {
  Text,
  View,
  signal,
  windowSize,
  fontScale,
  cleanup,
  keymap,
  type JSX,
} from "nsh";
import { Button } from "nsh/base";
import { feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import {
  CenterTheme,
  centerColors,
  centerSerif as serif,
} from "../settings/CenterParts";
import type { ApplicationState } from "../state/application";
import {
  createPromptScenes,
  type PromptScenesModel,
} from "../state/promptScenes";
import { PromptEditor, PromptImport } from "./PromptEditor";
import { PromptTools } from "./PromptTools";
import { FileRow } from "./PromptSections";
import { Skills } from "./Skills";

function ResetScene(p: { m: PromptScenesModel }) {
  const m = p.m,
    c = CenterTheme();
  cleanup(
    keymap.bind("escape", m.clear, { when: "always", overFocused: true }),
  );
  return (
    <TopDialog
      open
      closeOnEscape={false}
      accessibilityLabel="恢复默认"
      class="rounded-md border p-3 gap-3 shadow-lg"
      backdropClass="bg-[#00000080]"
      style={{
        width: Math.min(420, windowSize().width - 24),
        backgroundColor: c().surface + "ee",
        borderColor: c().border,
      }}
      onOpenChange={(e) => {
        if (!e.open) m.clear();
      }}
    >
      <View class="flex-row items-center">
        <Text
          class="flex-1 text-base leading-6 font-bold"
          style={{ ...serif, color: c().ink }}
        >
          恢复默认
        </Text>
        <Button
          accessibilityLabel="关闭"
          class={"w-6 h-6 justify-center items-center" + feedback}
          onPress={m.clear}
        >
          <Glyph name="close" size={13} color={c().muted} />
        </Button>
      </View>
      <View class="flex-row items-center gap-3">
        <Glyph name="circleExclamation" size={24} color="#a77940" />
        <Text
          class="text-sm leading-6 flex-1"
          style={{ ...serif, color: c().muted }}
        >
          「{m.group()?.name}」的全部提示词将恢复为内置默认值。
        </Text>
      </View>
      <View class="flex-row justify-end gap-3">
        <Button
          testID="sceneResetCancel"
          accessibilityLabel="取消"
          class={
            "rounded-md h-8 w-[60px] items-center justify-center border" +
            feedback
          }
          style={{ borderColor: c().edge }}
          onPress={m.clear}
        >
          <Text class="text-sm" style={{ ...serif, color: c().ink }}>
            取消
          </Text>
        </Button>
        <Button
          testID="sceneResetConfirm"
          accessibilityLabel="确认恢复场景"
          disabled={!m.writable()}
          class={
            "rounded-md h-8 w-[88px] items-center justify-center" + feedback
          }
          style={{ backgroundColor: c().fill }}
          onPress={() => {
            const file = m.group();
            if (file) m.resetScene(file);
          }}
        >
          <Text class="text-sm text-white" style={serif}>
            恢复默认
          </Text>
        </Button>
      </View>
    </TopDialog>
  );
}

function Group(p: { title: string; skills?: boolean; children?: JSX.Element }) {
  const c = CenterTheme();
  return (
    <View
      class="border rounded-lg py-4 px-[18px] gap-3"
      testID={"sceneGroup-" + p.title}
      style={{
        backgroundColor: c().surface + "e6",
        borderColor: c().border,
        boxShadow: "0px 4px 14px #331f1214",
      }}
    >
      <View class="flex-row items-center gap-2">
        <Glyph
          name={p.skills ? "puzzlePiece" : "layers"}
          size={15}
          color={c().accent}
        />
        <Text
          class="text-[15px] leading-[21px] font-bold"
          style={{ ...serif, color: c().ink }}
        >
          {p.title}
        </Text>
      </View>
      <View class="gap-2">{p.children}</View>
    </View>
  );
}

export function PromptScenes(p: { app: ApplicationState }) {
  const m = createPromptScenes(p.app),
    files = p.app.promptFiles;
  const width = signal(windowSize().width - 260);
  const compact = () => width() < 640 || fontScale() > 1.15;
  const open = signal(false),
    tools = signal(false);
  const showSkills = () =>
    !m.modifiedOnly() &&
    (!m.query().trim() ||
      "网文技能 Agent 创作技能"
        .toLowerCase()
        .includes(m.query().trim().toLowerCase()));
  const c = () => centerColors(p.app);
  const toggleTools = () => {
    if (tools() && (m.query() || m.modifiedOnly())) {
      m.search("");
      m.modifiedOnly.set(false);
    }
    tools.set(!tools());
  };
  return (
    <CenterTheme.Provider value={c}>
      <View
        testID="scenesPage"
        class="gap-4 pb-9 pt-[22px]"
        onLayout={(e) => width.set(e.bounds.size.width)}
        style={{ paddingHorizontal: compact() ? 12 : 28 }}
      >
        <View class="gap-2">
          <View class="flex-row items-center flex-wrap gap-2">
            <Text
              class="text-[22px] leading-[31px] font-bold flex-1"
              style={{ ...serif, color: c().ink }}
            >
              提示词管理
            </Text>
            {files.working() ? (
              <Button
                testID="sceneDirectory"
                accessibilityLabel="打开提示词文件夹"
                onPress={() => void files.revealWorking()}
                class={
                  "flex-row gap-1.5 items-center h-7 hover:opacity-75" +
                  feedback
                }
              >
                <Glyph name="folderOpen" size={13} color={c().muted} />
                <Text class="text-xs" style={{ ...serif, color: c().muted }}>
                  打开文件夹
                </Text>
              </Button>
            ) : null}
            <Button
              testID="sceneTools"
              accessibilityLabel="提示词工具"
              class={
                "h-7 flex-row items-center gap-1.5 hover:opacity-75" + feedback
              }
              onPress={toggleTools}
            >
              <Glyph name="search" size={12} color={c().muted} />
              <Text class="text-xs" style={{ ...serif, color: c().muted }}>
                {tools() ? "收起工具" : "搜索与导入"}
              </Text>
              <Glyph
                name={tools() ? "up" : "angleDown"}
                size={12}
                color={c().muted}
              />
            </Button>
          </View>
          <Text
            class="text-[13px]"
            style={{
              ...serif,
              color: c().muted,
              maxWidth: 860,
              lineHeight: 23.4,
            }}
          >
            {files.working()
              ? "全部 AI 提示词保存在「砚舟提示词」文件夹，所有作品共用。界面保存会更新对应的 Markdown 文件，直接编辑文件后请重启应用。{{变量}} 是程序运行时代入的内容，请保留。"
              : "全部 AI 提示词保存在本地书库，所有作品共用。点击预览即可修改，保存后会应用到已接入的写作功能。可从「搜索与导入」管理 Markdown 文件。{{变量}} 是程序运行时代入的内容，请保留。"}
          </Text>
          {files.warning() ? (
            <Text
              testID="sceneFileWarning"
              class="text-xs"
              style={{ color: c().accent }}
            >
              {files.warning()}
            </Text>
          ) : null}
          {tools() ? <PromptTools m={m} /> : null}
        </View>
        {m.groups().map((g) => (
          <Group title={g.title}>
            {g.files.map((file) => (
              <FileRow m={m} file={file} compact={compact()} tools={tools()} />
            ))}
          </Group>
        ))}
        {showSkills() ? (
          <Group title="网文技能" skills>
            <Button
              testID="sceneSkills"
              accessibilityLabel="Agent 创作技能"
              class={
                "flex-row items-center px-3 py-2.5 gap-2.5 border rounded-lg hover:bg-[#98815814]" +
                feedback
              }
              style={{ borderColor: c().border }}
              selected={open()}
              onPress={() => {
                open.set(!open());
                p.app.studio.context.skills.open.set(open());
              }}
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
                Agent 创作技能
              </Text>
              <Text
                class="flex-1 text-xs"
                style={{ ...serif, color: c().muted }}
              >
                在 Agent
                的技能页查看建书策划、小说写作等内置方法，或管理自己的写作技能。
              </Text>
              <Glyph
                name={open() ? "up" : "arrowRight"}
                size={13}
                color={c().muted}
              />
            </Button>
            {open() ? <Skills app={p.app} /> : null}
          </Group>
        ) : null}
        {!m.groups().length && !showSkills() ? (
          <Text class="text-sm" style={{ ...serif, color: c().muted }}>
            {m.modifiedOnly() && !m.query() ? "尚未修改提示词" : "未找到匹配项"}
          </Text>
        ) : null}
        {m.selected() ? <PromptEditor m={m} /> : null}
        {m.confirm() === "scene" && m.group() ? <ResetScene m={m} /> : null}
        {p.app.promptFiles.preview() ? <PromptImport m={m} /> : null}
      </View>
    </CenterTheme.Provider>
  );
}
