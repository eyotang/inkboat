import { signal, Text, View, windowSize, keymap, cleanup } from "nsh";
import { Button, Dialog } from "nsh/base";
import { createModelManager, type Manager } from "../state/modelManager";
import type { ApplicationState } from "../state/application";
import { CenterTheme, centerSerif as serif, centerColors } from "./CenterParts";
import { Glyph } from "../ui/Glyph";
import { feedback } from "../ui/Action";
import { ModelDefaults } from "./ModelDefaults";
import { ModelLibrary } from "./ModelLibrary";
import { ModelDialog } from "./ModelDialog";
import { ModelPage as Connections } from "./ModelPage";

function DeleteDialog(p: { m: Manager }) {
  const m = p.m;
  const c = CenterTheme();
  const cancel = () => {
    if (!m.busy()) m.deleting.set(null);
  };
  cleanup(keymap.bind("escape", cancel, { when: "always", overFocused: true }));
  return (
    <Dialog
      open
      accessibilityLabel="删除模型"
      animation="fade"
      class="m-auto rounded-md border shadow-lg p-3 gap-3"
      backdropClass="bg-[#00000080]"
      style={{
        backgroundColor: c().surface + "ee",
        borderColor: c().border,
        width: Math.min(420, windowSize().width - 24),
      }}
      closeOnEscape={false}
      onOpenChange={(e) => {
        if (!e.open) cancel();
      }}
    >
      <View class="flex-row items-center">
        <Text
          class="flex-1 text-base leading-6 font-bold"
          style={{ ...serif, color: c().ink }}
        >
          删除模型
        </Text>
        <Button
          testID="models-delete-close"
          accessibilityLabel="关闭"
          class={"w-6 h-6 items-center justify-center" + feedback}
          onPress={cancel}
        >
          <Glyph name="close" color={c().muted} size={13} />
        </Button>
      </View>
      <View class="flex-row items-center gap-3">
        <Glyph name="circleExclamation" color="#e6a23c" size={24} />
        <Text
          class="flex-1 text-sm leading-6"
          style={{ ...serif, color: c().ink }}
        >
          确定删除「{m.deleting()?.profile.name}」吗？
        </Text>
      </View>
      {m.error() ? (
        <Text class="text-xs" style={{ color: c().accent }}>
          {m.error()}
        </Text>
      ) : null}
      <View class="flex-row justify-end gap-3">
        <Button
          testID="models-delete-cancel"
          accessibilityLabel="取消"
          disabled={m.busy()}
          class={
            "rounded-md border w-[60px] h-8 items-center justify-center" +
            feedback
          }
          style={{ borderColor: c().edge }}
          onPress={cancel}
        >
          <Text class="text-sm" style={{ ...serif, color: c().ink }}>
            取消
          </Text>
        </Button>
        <Button
          testID="models-delete-confirm"
          accessibilityLabel="删除"
          disabled={m.busy()}
          class={
            "rounded-md w-[60px] h-8 items-center justify-center" + feedback
          }
          style={{ backgroundColor: c().fill }}
          onPress={() => {
            const row = m.deleting();
            if (row) void m.change(row, true);
          }}
        >
          <Text class="text-sm text-white" style={serif}>
            删除
          </Text>
        </Button>
      </View>
    </Dialog>
  );
}
export function ModelManager(p: { app: ApplicationState }) {
  const app = p.app;
  const m = createModelManager(app),
    extra = signal(false);
  const width = signal(Math.max(280, windowSize().width - 280));
  const pad = () => (width() <= 620 ? 12 : 28);
  const inner = () => Math.max(1, width() - pad() * 2 - 30);
  const c = () => centerColors(app);
  const link = () => (
    <Button
      class={"self-end py-1 hover:opacity-80" + feedback}
      accessibilityLabel={extra() ? "返回模型管理" : "更多连接设置"}
      testID={extra() ? "models-return" : "models-more"}
      disabled={m.busy() || !!m.checking()}
      onPress={() => {
        extra.set(!extra());
        m.notice.set("");
        m.error.set("");
      }}
    >
      <Text class="text-xs underline" style={{ ...serif, color: c().muted }}>
        {extra() ? "返回模型管理" : "更多连接设置"}
      </Text>
    </Button>
  );
  return (
    <CenterTheme.Provider value={c}>
      <View
        testID="models-page"
        onLayout={(e) => width.set(e.bounds.size.width)}
        style={{
          paddingTop: width() <= 620 ? 20 : 22,
          paddingHorizontal: pad(),
          paddingBottom: 36,
          gap: 20,
        }}
      >
        {extra() ? (
          <View class="gap-2">
            {link()}
            <Connections app={app} />
          </View>
        ) : (
          <View class="gap-5">
            <ModelDefaults app={app} m={m} width={inner} />
            <ModelLibrary app={app} m={m} width={inner} />
            <View class="flex-row items-center gap-2">
              <Text
                class="flex-1 text-xs"
                style={{ ...serif, color: c().accent }}
              >
                {m.error() ||
                  m.notice() ||
                  (m.locked("text") || m.locked("image")
                    ? "部分模型读取失败，请刷新重试"
                    : "")}
              </Text>
              {link()}
            </View>
          </View>
        )}
        {m.editor() ? (
          <ModelDialog
            app={app}
            scene={m.editor()!.scene}
            original={m.editor()!.original}
            close={() => m.editor.set(null)}
            saved={m.saved}
          />
        ) : null}
        {m.deleting() ? <DeleteDialog m={m} /> : null}
      </View>
    </CenterTheme.Provider>
  );
}
