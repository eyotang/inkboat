import { RescueCopy } from "../overlays/RescueCopy";
import { Palette } from "../overlays/Palette";
import { Recovery } from "../overlays/Recovery";
import type { ApplicationState } from "../state/application";
import { View, Text, windowSize, cleanup, keymap } from "nsh";
import { Action, dark } from "../ui/Action";
import { count } from "../core/library";
import { Toolbar } from "./Toolbar";
import { Shelf, homeDetail } from "./Shelf";
import { FeaturePage } from "../overlays/FeaturePage";
import { Directory } from "./Directory";
import { Editor } from "./Editor";
import { Typeset } from "./Typeset";
import { Tools } from "../overlays/Tools";
export function Workspace(p: { app: ApplicationState }) {
  const session = p.app.session;
  // Never mount native input buffers or editor shortcuts against a provisional book.
  return (
    <View class="flex-1 bg-[#fcfbf7] dark:bg-[#122526]">
      {session.ready() ? <Unlocked app={p.app} /> : <Recovery app={p.app} />}
    </View>
  );
}
function Unlocked(p: { app: ApplicationState }) {
  const { focus } = p.app.desk;
  const words = (text: string) =>
    p.app.desk.prefs().spaces ? Array.from(text).length : count(text);
  const nav = p.app.navigation;
  cleanup(
    keymap.bind(
      {
        "mod+/": () => p.app.cards.shortcut(false),
        "alt+/": () => p.app.cards.shortcut(false),
        "mod+k": p.app.palette.toggle,
        "mod+l": () => p.app.cards.shortcut(false),
        "mod+shift+l": () => p.app.cards.shortcut(true),
        "mod+s": () => {
          if (!nav.shelf() && ready()) edit(() => {});
        },
        "mod+f": () => {
          if (nav.shelf() || !ready()) return;
          if (nav.section() !== "替换") nav.toggle("替换");
          nav.drawer.set(false);
          nav.panel.set(false);
          nav.typesetting.set(null);
        },
      },
      { when: "always", overFocused: true },
    ),
  );
  const { ready, failed, status, b, c, edit, hasFiles } = p.app.session;
  const { typesetting, richVisible, panel, shelf, wide, visible } =
    p.app.navigation;
  return (
    <View class="flex-1 bg-[#fcfbf7] dark:bg-[#122526]">
      {p.app.closing.warning() ? (
        <View class="gap-2 bg-[#fff2cc] p-2">
          <Text class="text-[#854216]">{p.app.closing.warning()}</Text>
          {hasFiles ? (
            <View>
              <Action label="另存应急备份" run={p.app.exchange.rescue} />
              <Text class="text-[#854216]">
                {p.app.exchange.rescueStatus()}
              </Text>
            </View>
          ) : null}
          <RescueCopy
            label="展开当前全库 JSON"
            raw={() => JSON.stringify(p.app.session.data())}
          />
          <View class="flex-row gap-2">
            <Action label="继续编辑" run={p.app.closing.cancel} />
            {p.app.closing.canLeave() ? (
              <Action label="确认仍要关闭" run={p.app.leave} />
            ) : null}
          </View>
        </View>
      ) : null}
      {focus() ? (
        <Action
          label="退出专注"
          run={() => {
            p.app.appearance.exit();
            focus.set(false);
          }}
        />
      ) : (
        <Toolbar app={p.app} />
      )}
      {shelf() && !failed() && status().length > 6 ? (
        <Text class="px-4 py-1 text-xs text-[#756e62] dark:text-[#c8d6d3]">
          {status()}
        </Text>
      ) : null}
      {!hasFiles && failed() && ready() ? (
        <Text class="bg-[#a42f23] p-2 text-white">
          无文件目录，主库和副本共用 5 MB。请通过工具导出
          JSON，退出前复制到安全位置。
        </Text>
      ) : null}
      {failed() ? (
        <View class="flex-row">
          <Text class="bg-[#a42f23] p-2 text-white font-bold">{status()}</Text>
          {ready() ? (
            <Action
              label="重试保存"
              run={() => {
                p.app.closing.cancel();
                if (!p.app.session.repo.retrySingle()) edit(() => {});
              }}
            />
          ) : null}
        </View>
      ) : null}
      {shelf() ? (
        <Shelf app={p.app} />
      ) : (
        <View class="flex-1 flex-row">
          {!focus() ? <Directory app={p.app} /> : null}
          <View
            class={
              !focus() && visible() && !wide()
                ? "hidden"
                : "flex-1 items-center"
            }
          >
            <View
              class="flex-1 py-5 gap-3"
              style={{
                width: Math.min(
                  ["参考", "历史"].includes(nav.section()) && wide()
                    ? 1120
                    : 750,
                  windowSize().width - (!focus() && visible() ? 228 : 0) - 48,
                ),
              }}
            >
              {richVisible() ? (
                <Typeset
                  range={p.app.assistant.selection.current()}
                  fontSize={p.app.desk.prefs().fontSize}
                  lineHeight={p.app.desk.prefs().lineHeight}
                  family={p.app.fonts.family() || ""}
                  writeManual={p.app.manuscript.writeManual}
                  target={c()}
                  save={edit}
                  close={() => typesetting.set(null)}
                />
              ) : panel() ? (
                nav.section() ? (
                  <FeaturePage app={p.app} />
                ) : (
                  <Tools app={p.app} />
                )
              ) : (
                <Editor app={p.app} />
              )}
              <View class="flex-row items-center">
                <Text class="text-xs text-[#827c70] dark:text-[#d8d6ca]">
                  本章 {words(c().body)} 字 · 全书{" "}
                  {b().chapters.reduce((n, x) => n + words(x.body), 0)} 字
                </Text>
                <View class="flex-1" />
              </View>
            </View>
          </View>
        </View>
      )}
      {!failed() && !shelf() ? (
        <Text class="absolute bottom-5 right-4 text-xs text-[#777166] dark:text-[#d8d6ca]">
          {status()}
        </Text>
      ) : null}
      {p.app.palette.visible() && !homeDetail(p.app) ? (
        <Palette app={p.app} />
      ) : null}
    </View>
  );
}
