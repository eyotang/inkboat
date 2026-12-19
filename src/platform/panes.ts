import { Window } from "nsh/desktop";
const options = {
  phone: { title: "砚舟 · 手机预览", defaultSize: { width: 480, height: 720 } },
  reference: {
    title: "砚舟 · 独立参考",
    defaultSize: { width: 360, height: 550 },
  },
  pet: {
    title: "砚舟 · 陪伴",
    defaultSize: { width: 160, height: 132 },
    transparent: true,
    frame: "none" as const,
    shadow: false,
    resizable: false,
  },
};
type Kind = keyof typeof options;
export function pane(kind: Kind, render: () => unknown) {
  const w = Window.open(render as Parameters<typeof Window.open>[0], {
    id: "inkboat-" + kind,
    parent: "main",
    level: "floating",
    ...options[kind],
  });
  w.show();
  return {
    close: () => w.close(),
    resize: (width: number, height: number) =>
      w.setBounds({ size: { width, height } }),
  };
}
