import { useTopEntry } from "../ui/TopPrompt";
import type { Toast } from "../state/toasts";
import { View, Text, computed, Overlay } from "nsh";
import type { ApplicationState } from "../state/application";
import { Glyph } from "../ui/Glyph";
import { dark } from "../ui/Action";
import { themes } from "../core/skin";

function DeskNotice(p: {
  app: ApplicationState;
  testID: string;
  message: string;
  success?: boolean;
  warning?: boolean;
}) {
  const entry = useTopEntry(undefined, 56);
  const palette = () => themes[dark() ? "dark" : p.app.desk.prefs().paperTone];
  const tone = () =>
    p.warning
      ? dark()
        ? { ink: "#e9b668", background: "#3b3326" }
        : { ink: "#89500f", background: "#fdf6ec" }
      : palette()[p.success ? "success" : "info"];
  return (
    <View
      testID={p.testID}
      class="max-w-full min-h-10 py-2 flex-row items-center gap-2 rounded-lg border px-4"
      style={{
        ...entry,
        boxShadow: "0 4px 16px #20150d1f",
        pointerEvents: "none",
        ...(p.warning ? { paddingHorizontal: 19 } : {}),
        backgroundColor: tone().background,
        borderColor: palette().inputBorder,
      }}
    >
      <Glyph
        name={
          p.success
            ? "circleCheck"
            : p.warning
              ? "circleExclamation"
              : "circleInfo"
        }
        size={14}
        color={tone().ink}
      />
      <Text
        role="status"
        class="text-sm shrink"
        style={{ color: tone().ink, lineHeight: 20 }}
      >
        {p.message}
      </Text>
    </View>
  );
}

// NSH dialogs have their own overlay plane. Mount the stack in that plane
// when a dialog is active, and keep the editor's normal view tree stable.
export function ToastHost(p: {
  app: ApplicationState;
  notices?: Toast[];
  modal?: boolean;
}) {
  const toast = p.app.toast;
  const active = p.modal ? toast.mountDialog() : () => !toast.dialog();
  const rows = computed(() =>
    active() && !p.app.closing.warning()
      ? [...toast.rows(), ...(p.notices ?? [])].slice(0, 3)
      : [],
  );
  function List() {
    return (
      <View
        testID="topToastHost"
        class="absolute top-4 left-3 right-3 items-center gap-2"
        style={{ pointerEvents: "none" }}
      >
        <Each of={rows()} key={(row) => row.id}>
          {(row) => (
            <DeskNotice
              app={p.app}
              testID={row().id}
              message={row().message}
              success={row().tone === "success"}
              warning={row().tone === "warning"}
            />
          )}
        </Each>
      </View>
    );
  }
  if (!p.modal) return <List />;
  return (
    <Overlay class="absolute inset-0" style={{ pointerEvents: "none" }}>
      <List />
    </Overlay>
  );
}
