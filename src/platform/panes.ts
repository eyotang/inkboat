import { platform } from "nsh";
import { windowGeometry } from "../core/window";
import { Window, displays } from "nsh/desktop";
const writingPanel = {
  title: "砚舟",
  defaultSize: { width: 1180, height: 760 },
  minSize: { width: 720, height: 520 },
  defaultPosition: "center" as const,
  closeOnEscape: false,
};
const options = {
  大纲: writingPanel,
  角色: writingPanel,
  设定: writingPanel,
  时间线: writingPanel,
  story: {
    ...writingPanel,
    title: "砚舟 · 故事线",
  },
  phone: { title: "砚舟 · 手机预览", defaultSize: { width: 480, height: 720 } },
  reference: {
    title: "砚舟 · 独立参考",
    defaultSize: { width: 360, height: 550 },
  },
  pet: {
    title: "砚舟 · 桌宠",
    defaultSize: { width: 264, height: 300 },
    transparent: true,
    frame: "none" as const,
    shadow: false,
    resizable: false,
    restoreBounds: true,
    focusable: false,
    activate: false,
    taskbar: false,
    maximizable: false,
  },
};
type Kind = keyof typeof options;
function workArea() {
  const screens = displays();
  return (screens.find((d) => d.primary) ?? screens[0])?.visibleBounds;
}
export function mainWindow(layout: "portable" | "desktop") {
  if (layout === "portable")
    return { defaultSize: { width: 1216, height: 780 } };
  const area = workArea();
  return {
    ...windowGeometry(
      area?.size ?? { width: 1440, height: 900 },
      platform.os === "linux",
    ),
    restoreBounds: true,
    defaultPosition: "center" as const,
  };
}
function corner(width: number, height: number) {
  const area = workArea();
  if (!area) return;
  return {
    x: area.origin.x + Math.max(0, area.size.width - width - 24),
    y: area.origin.y + Math.max(0, area.size.height - height - 24),
  };
}
export function pane(
  kind: Kind,
  render: () => unknown,
  pet?: { width: number; height: number; onHide(): void },
  onClose?: () => void,
  title?: string,
  beforeClose?: () => boolean,
) {
  const w = Window.open(render as Parameters<typeof Window.open>[0], {
    id: "inkboat-" + kind,
    parent: "main",
    level:
      kind === "story" || options[kind] === writingPanel
        ? "normal"
        : "floating",
    ...options[kind],
    ...(title ? { title } : {}),
    ...(beforeClose ? { closeOnPress: false } : {}),
    ...(pet
      ? {
          defaultSize: { width: pet.width, height: pet.height },
          defaultPosition: corner(pet.width, pet.height),
        }
      : {}),
  });
  if (onClose) w.on("close", onClose);
  if (beforeClose)
    w.on("closePress", () => {
      if (beforeClose()) w.close();
    });
  if (pet)
    w.on("closePress", (e) => {
      if (e.reason !== "system") pet.onHide();
    });
  w.show();
  return {
    close: () => w.close(),
    resize: (width: number, height: number) => {
      const state = pet ? w.state() : null;
      const area = state?.display?.visibleBounds;
      const origin =
        area && state
          ? {
              x: Math.max(
                area.origin.x,
                Math.min(
                  state.bounds.origin.x,
                  area.origin.x + area.size.width - width,
                ),
              ),
              y: Math.max(
                area.origin.y,
                Math.min(
                  state.bounds.origin.y,
                  area.origin.y + area.size.height - height,
                ),
              ),
            }
          : undefined;
      w.setBounds({ size: { width, height }, origin });
    },
    activateMain: () => Window.get("main")?.focus(),
    resetPosition() {
      const size = w.state()?.bounds.size ?? options[kind].defaultSize;
      const origin = corner(size.width, size.height);
      if (origin) w.setBounds({ origin });
    },
  };
}
