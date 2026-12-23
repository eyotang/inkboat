import { ToastHost } from "./ToastHost";
import { TopDialog } from "../ui/TopPrompt";
import { SpeechReview } from "./SpeechReview";
import {
  effect,
  Scroll,
  Text,
  View,
  signal,
  type ScrollRef,
  windowSize,
} from "nsh";
import { Button, Dialog } from "nsh/base";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import type { ApplicationState } from "../state/application";
import { launch } from "../state/commands";
import { createSettingsDraft } from "../state/settingsDraft";
import { CenterCache } from "../settings/CenterCache";
import { Lexicon } from "../settings/Lexicon";
import { Records } from "../settings/Records";
import { Listening } from "../settings/Listening";
import { CenterWeixin } from "../settings/CenterWeixin";
import { PetSettings } from "../settings/PetSettings";
import {
  CenterTheme,
  centerColors,
  centerSerif,
} from "../settings/CenterParts";
import { CenterOverview } from "../settings/CenterOverview";
import { CenterMenu } from "../settings/CenterMenu";
import { CenterAppearance } from "../settings/CenterAppearance";
import { CenterWriting } from "../settings/CenterWriting";
import { CenterSync } from "./CenterSync";

const sections = {
  overview: ["总览", "tableCellsLarge", "统一管理写作体验、AI 能力与数据保存"],
  writing: ["写作体验", "penToSquare", "管理打字反馈、自爆挑战与写作辅助"],
  listening: ["听书与朗读", "headphones", "选择朗读引擎、音色与播放偏好"],
  menus: ["菜单管理", "menuBars", "选择侧边栏中显示的功能入口"],
  appearance: ["外观主题", "palette", "切换创作空间的主题、字体与排版"],
  pet: ["桌宠", "paw", "选择桌面上的创作伙伴，陪伴码字与 AI 创作"],
  sync: ["保存与备份", "cloudArrowUp", "管理本地自动保存、备份与版本保留策略"],
  sensitive: [
    "敏感词库",
    "shieldHalved",
    "管理写作台敏感词检查的内置词库与自定义词",
  ],
  record: ["AI 调用记录", "clipboard", "查看模型调用、工作流生成与会话记录"],
  weixin: [
    "微信助手",
    "weixin",
    "绑定个人微信里的 ClawBot，在微信里查榜单、找灵感、看作品状态",
  ],
  cache: ["存储空间", "database", "查看本地缓存占用并清理临时数据"],
} as const;
type Section = keyof typeof sections;
const groups = [
  [
    "常规",
    [
      "overview",
      "writing",
      "listening",
      "menus",
      "appearance",
      "pet",
      "sync",
      "sensitive",
    ],
  ],
  ["AI 设置", ["record", "weixin"]],
  ["存储", ["cache"]],
] as const;
const hints: Partial<Record<Section, string>> = {
  listening: "播放偏好即时生效，语音服务配置需点击「保存配置」",
  pet: "桌宠设置即时生效，右键隐藏后可在这里重新显示",
  sensitive: "词库改动即时生效",
  weixin: "绑定与开关改动即时生效",
  record: "预览保存偏好即时生效",
};
export function SettingsCenter(p: { app: ApplicationState }) {
  const { app } = p,
    draft = createSettingsDraft(app),
    tab = signal<Section>("overview"),
    reset = signal(false);
  app.toast.bind("settingsNotice", draft.message, "warning");
  let viewport: ScrollRef | undefined;
  const blocked = () =>
    draft.saving() || app.closing.composing() || !!app.reading.cloud.pending();
  function go(id: Section) {
    if (blocked()) return;
    tab.set(id);
    viewport?.scrollTo({ y: 0, animated: false });
  }
  effect(() => {
    const target = app.panes.pet.settings();
    if (target) {
      go(target === "桌宠" ? "pet" : "record");
      app.panes.pet.settings.set("");
    }
  });
  const covered = () => !!app.remote.pending();
  const compact = () => windowSize().width <= 820,
    short = () => windowSize().height < 640;
  const modalWidth = () =>
    compact()
      ? windowSize().width - 24
      : Math.min(1720, windowSize().width * 0.9);
  const modalHeight = () =>
    compact()
      ? windowSize().height - 24
      : Math.min(1040, windowSize().height * 0.9);
  const side = () => (compact() ? 0 : windowSize().width <= 1180 ? 188 : 216);
  const pad = () => (compact() ? 18 : windowSize().width <= 1180 ? 28 : 44);
  const header = () => (compact() || short() ? 72 : 92.5);
  const footer = () => (compact() || short() ? 60 : 73);
  const navHeight = () =>
    compact()
      ? Math.max(
          46,
          Math.min(
            160,
            Math.round((modalHeight() - header() - footer()) * 0.35),
          ),
        )
      : 0;
  const width = () => modalWidth() - 2 - side() - pad() * 2;
  const height = () =>
    modalHeight() - 2 - header() - footer() - navHeight() - 26;
  const title = () => (tab() === "overview" ? "设置中心" : sections[tab()][0]);
  const c = () => centerColors(app);
  const surface = () =>
    dark()
      ? c().surface
      : app.desk.prefs().paperTone === "new"
        ? "#f9f7f2"
        : c().surface;
  const border = () => ({
    borderColor: c().border,
    backgroundColor: surface(),
  });
  function models() {
    if (!blocked()) {
      draft.close();
      launch(app, "模型管理", true);
    }
  }
  const close = () => {
    if (!blocked()) draft.close();
  };
  const entry = (id: Section) => {
    const [label, icon] = sections[id],
      active = () => tab() === id;
    return (
      <Button
        accessibilityLabel={label}
        testID={"settings-" + id}
        selected={active()}
        onPress={() => go(id)}
        class={
          "flex-row rounded-md items-center gap-3 hover:bg-[#967f5d12]" +
          feedback
        }
        style={{
          paddingHorizontal: compact() ? 7 : 14,
          width: compact()
            ? (modalWidth() - 34) / (modalWidth() < 470 ? 2 : 3)
            : undefined,
          height: compact() ? 37 : 44,
          borderWidth: 1,
          borderColor: active() ? c().accent + "66" : "transparent",
          backgroundColor: active() ? c().accent + "0f" : "transparent",
        }}
      >
        <View class="w-[18px] items-center">
          <Glyph
            name={icon}
            size={15}
            color={active() ? c().accent : c().muted}
          />
        </View>
        <Text
          class={active() ? "font-bold" : ""}
          style={{
            ...centerSerif,
            color: active() ? c().accent : c().ink,
            fontSize: compact() ? 13 : 14,
          }}
        >
          {label}
        </Text>
      </Button>
    );
  };
  const button = (
    id: string,
    label: string,
    run: () => void,
    primary = false,
  ) => (
    <Button
      testID={"settings-" + id}
      accessibilityLabel={label}
      disabled={blocked()}
      onPress={run}
      class={
        "border rounded-md items-center justify-center hover:opacity-80" +
        feedback
      }
      style={{
        height: id.startsWith("reset-") ? 32 : 38,
        paddingHorizontal: compact() ? 10 : id.startsWith("reset-") ? 15 : 20,
        borderColor: primary ? c().fill : c().edge,
        backgroundColor: primary ? c().fill : c().control + "50",
        boxShadow: primary ? "0px 3px 8px #6b35282b" : undefined,
      }}
    >
      <Text
        class="text-sm"
        style={{ ...centerSerif, color: primary ? "#ffffff" : c().ink }}
      >
        {label}
      </Text>
    </Button>
  );
  return (
    <CenterTheme.Provider value={c}>
      <Dialog
        open={app.navigation.settingsOpen() && !covered()}
        animation="fade"
        accessibilityLabel={title()}
        closeOnEscape={!blocked() && !reset()}
        closeOnBackdropPress={!blocked() && !reset()}
        onOpenChange={(e) => {
          if (!e.open && !covered() && !reset()) close();
        }}
        backdropClass="bg-[#00000066]"
        backdropStyle={{
          backdropFilter: "blur(3px)",
          maskImage: "linear-gradient(#fff, #fff)",
        }}
        class="m-auto rounded-lg border"
        style={{
          width: modalWidth(),
          height: modalHeight(),
          backgroundColor: c().bg,
          borderColor: c().border,
          boxShadow: "0 8px 32px #30251524",
        }}
      >
        <View
          class="flex-row border-b items-center gap-2"
          style={{
            ...border(),
            height: header(),
            paddingHorizontal: compact() ? 16 : 28,
          }}
        >
          <View class="flex-1 gap-1.5">
            <Text
              class="font-bold"
              style={{
                ...centerSerif,
                color: c().ink,
                fontSize: compact() ? 20 : 24,
                lineHeight: 30,
              }}
            >
              {title()}
            </Text>
            <Text
              class="text-[13px] leading-[18px]"
              style={{ ...centerSerif, color: c().muted }}
            >
              {sections[tab()][2]}
            </Text>
          </View>
          <Button
            testID="settings-x"
            accessibilityLabel="关闭设置"
            onPress={close}
            class={
              "w-8 h-8 self-start mt-4 items-center justify-center rounded-md hover:bg-[#90816e15]" +
              feedback
            }
          >
            <Glyph name="close" size={13} color={c().muted} />
          </Button>
        </View>
        <View class={compact() ? "flex-1" : "flex-1 flex-row"}>
          {compact() ? (
            <Scroll
              class="border-b"
              style={{ ...border(), height: navHeight() }}
            >
              <View class="flex-row flex-wrap px-4 py-1">
                {groups.flatMap((g) => g[1]).map(entry)}
              </View>
            </Scroll>
          ) : (
            <Scroll
              class="border-r"
              style={{
                width: side(),
                backgroundColor: c().surface + "40",
                borderColor: c().border,
              }}
            >
              <View class="px-4 py-[30px] gap-[30px]">
                {groups.map(([heading, ids]) => (
                  <View>
                    <Text
                      class="text-xs leading-[17px] pl-3 mb-3"
                      style={{ ...centerSerif, color: c().muted }}
                    >
                      {heading}
                    </Text>
                    {ids.map(entry)}
                  </View>
                ))}
              </View>
            </Scroll>
          )}
          <Scroll
            class="flex-1"
            testID="settings-scroll"
            ref={(v) => (viewport = v)}
          >
            <View
              style={{
                paddingTop: 26,
                paddingHorizontal: pad(),
                paddingBottom: 34,
              }}
            >
              {tab() === "overview" ? (
                <CenterOverview
                  app={app}
                  draft={draft}
                  width={width}
                  go={go}
                  models={models}
                />
              ) : tab() === "writing" ? (
                <CenterWriting app={app} draft={draft} width={width} />
              ) : tab() === "menus" ? (
                <CenterMenu app={app} draft={draft} width={width} />
              ) : tab() === "appearance" ? (
                <CenterAppearance app={app} draft={draft} width={width} />
              ) : tab() === "listening" ? (
                <Listening app={app} settingsOnly center />
              ) : tab() === "pet" ? (
                <PetSettings app={app} />
              ) : tab() === "sensitive" ? (
                <Lexicon app={app} />
              ) : tab() === "record" ? (
                <Records app={app} width={width} height={height} />
              ) : tab() === "weixin" ? (
                <CenterWeixin app={app} width={width} models={models} />
              ) : tab() === "sync" ? (
                <CenterSync app={app} draft={draft} width={width} />
              ) : (
                <CenterCache app={app} onBackups={() => go("sync")} />
              )}
            </View>
          </Scroll>
        </View>
        <View
          class="border-t flex-row gap-3 items-center"
          style={{
            ...border(),
            height: footer(),
            paddingHorizontal: compact() ? 12 : 28,
            paddingBottom: compact() ? 0 : 6,
          }}
        >
          {hints[tab()] ? (
            <>
              <Text
                class="flex-1 text-[13px]"
                style={{ ...centerSerif, color: c().muted }}
              >
                {hints[tab()]}
              </Text>
              {button("close", "关闭", close)}
            </>
          ) : (
            <>
              {button("reset", "恢复默认", () => reset.set(true))}
              <View class="flex-1" />
              {button("cancel", "取消", close)}
              {button(
                "save",
                draft.saving() ? "保存中…" : "保存设置",
                () => void draft.save(),
                true,
              )}
            </>
          )}
        </View>
        {app.reading.cloud.pending() ? (
          <SpeechReview review={app.reading.cloud.pending()!} />
        ) : null}
        {reset() ? (
          <TopDialog
            open
            accessibilityLabel="恢复默认"
            backdropClass="bg-[#00000080]"
            class="rounded-md border p-3 gap-3"
            style={{ ...border(), width: Math.min(420, modalWidth() - 16) }}
            onOpenChange={(e) => {
              if (!e.open) reset.set(false);
            }}
          >
            <View class="flex-row items-center">
              <Text
                class="flex-1 font-bold text-lg"
                style={{ ...centerSerif, color: c().ink }}
              >
                恢复默认
              </Text>
              <Button
                accessibilityLabel="关闭确认"
                class="w-6 h-6 items-center justify-center"
                onPress={() => reset.set(false)}
              >
                <Glyph name="close" size={13} color={c().muted} />
              </Button>
            </View>
            <View class="flex-row gap-3 items-center">
              <Glyph name="circleExclamation" color="#a7763f" size={22} />
              <Text
                class="flex-1 text-sm leading-[23px]"
                style={{ ...centerSerif, color: c().ink }}
              >
                将菜单、字数统计、写作体验、外观与备份设置恢复为默认值？点击「保存设置」后生效。
              </Text>
            </View>
            <View class="flex-row justify-end gap-3">
              {button("reset-cancel", "取消", () => reset.set(false))}
              {button(
                "reset-confirm",
                "恢复默认",
                () => {
                  draft.reset();
                  reset.set(false);
                },
                true,
              )}
            </View>
          </TopDialog>
        ) : null}
        <ToastHost app={p.app} modal />
      </Dialog>
    </CenterTheme.Provider>
  );
}

export { FontImport } from "../settings/FontImport";
