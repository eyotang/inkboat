import { windowSize, signal, effect, cleanup, keymap } from "nsh";
import { CompletionPopover } from "./CompletionPopover";
import { FontImport } from "../overlays/SettingsCenter";
import { SensitiveCheck } from "../overlays/SensitiveCheck";
import { WritingPreferences } from "./WritingPreferences";
import { SkinPicker } from "./Skin";
import { writingAnchor } from "./WritingStyle";
import { WritingFontPanel } from "./WritingFont";
import { directoryWidth } from "./Directory";
import type { ToolbarProps } from "./Toolbar";
export function WritingMenuPanel(p: ToolbarProps) {
  const app = p.app;
  const showSkins = signal<"主题" | "换肤" | "">("");
  const anchor = signal<{ x: number; width: number; bottom: number } | null>(
    null,
  );
  effect(() => {
    const menu = p.menu();
    if (menu !== "背景" && menu !== "字体" && menu !== "AI 补全设置") return;
    windowSize();
    let current = true;
    void writingAnchor(app, menu)
      ?.measure()
      .then((point) => {
        if (!current || !point) return;
        const { x, y } = point.pagePosition,
          { width, height } = point.bounds.size;
        anchor.set({ x, width, bottom: y + height });
      });
    return () => {
      current = false;
    };
  });
  const completion = () => p.menu() === "AI 补全设置";
  const close = () => {
    if ((!completion() && p.menu() !== "敏感词") || !app.closing.composing())
      p.menu.set("");
  };
  cleanup(
    keymap.bind(
      {
        escape: () => {
          if (p.menu() !== "导入字体") close();
        },
      },
      { when: "always", overFocused: true },
    ),
  );
  const edge = () => (app.navigation.visible() ? directoryWidth(app) : 0);
  const left = () => {
    if (p.menu() === "字体") return anchor()?.x ?? edge() + 16;
    if (p.menu() === "偏好")
      return edge() + (windowSize().width - edge() >= 908 ? 308 : 286);
    return edge() + 12;
  };
  return (
    <>
      {p.menu() === "敏感词" ? (
        <SensitiveCheck app={app} close={close} />
      ) : p.menu() === "导入字体" ? (
        <FontImport app={app} submit={app.fonts.applyImport} close={close} />
      ) : p.menu() === "字体" ? (
        <WritingFontPanel
          openImport={() => p.menu.set("导入字体")}
          app={app}
          top={(anchor()?.bottom ?? 90) + 8}
          left={left()}
          close={close}
        />
      ) : p.menu() === "背景" ? (
        <SkinPicker
          app={app}
          themesOnly
          close={close}
          writing={{
            x: anchor() ? anchor()!.x + anchor()!.width / 2 : edge() + 108,
            top: (anchor()?.bottom ?? 90) + 12,
          }}
        />
      ) : showSkins() ? (
        <SkinPicker
          app={app}
          themesOnly={showSkins() === "主题"}
          close={close}
        />
      ) : p.menu() === "偏好" ? (
        <WritingPreferences
          app={app}
          palette={() => showSkins.set("主题")}
          skins={() => showSkins.set("换肤")}
          close={close}
        />
      ) : (
        <CompletionPopover app={app} anchor={anchor()} close={close} />
      )}
    </>
  );
}
