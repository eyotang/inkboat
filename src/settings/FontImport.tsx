import { Scroll, Text, View, cleanup, keymap, signal, windowSize } from "nsh";
import { Button, Dialog, Input } from "nsh/base";
import { Action, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import {
  centerColors,
  centerSerif as serif,
  type CenterProps,
} from "./CenterParts";
const fontDefault = (name: string) =>
  name
    .replace(/\.(ttf|otf)$/i, "")
    .trim()
    .slice(0, 40);

type App = CenterProps["app"];
type FontChoice = NonNullable<Awaited<ReturnType<App["fonts"]["pickImport"]>>>;
export function FontImport(p: {
  app: App;
  submit: (file: FontChoice, name: string) => Promise<boolean>;
  close: () => void;
}) {
  const fonts = p.app.fonts,
    selected = signal<FontChoice | null>(null);
  const name = signal(""),
    message = signal(""),
    working = signal(false),
    composing = signal(false);
  const colors = () => centerColors(p.app);
  const busy = () => working() || fonts.busy() || composing();
  const valid = () => !!selected() && !!name().trim() && !busy();
  cleanup(
    keymap.bind(
      "escape",
      () => {
        if (!busy()) p.close();
      },
      { when: "always", overFocused: true },
    ),
  );
  async function pick() {
    if (busy()) return;
    message.set("");
    working.set(true);
    try {
      const file = await fonts.pickImport();
      if (!file) {
        message.set(fonts.message());
        return;
      }
      if (
        !/\.(ttf|otf)$/i.test(file.name) ||
        !file.size ||
        file.size > 50 * 1024 * 1024
      ) {
        message.set("请选择有效的 TTF 或 OTF 字体文件，大小须在 50 MB 以内");
        return;
      }
      if (!name().trim() || name() === fontDefault(selected()?.name ?? ""))
        name.set(fontDefault(file.name));
      selected.set(file);
    } catch {
      message.set("字体文件无法读取，请重新选择。");
    } finally {
      working.set(false);
    }
  }
  async function submit() {
    const file = selected();
    if (!file || !valid()) return;
    working.set(true);
    try {
      if (await p.submit(file, name().trim())) p.close();
      else
        message.set(fonts.message() || "字体导入失败，请检查格式和可用空间。");
    } catch {
      message.set("字体导入失败，请检查格式和可用空间。");
    } finally {
      working.set(false);
    }
  }
  const label = (s: string) => (
    <Text class="text-sm font-bold" style={{ ...serif, color: colors().ink }}>
      {s}
    </Text>
  );
  const note = (s: string) => (
    <Text
      class="text-xs leading-[18px]"
      style={{ ...serif, color: colors().muted }}
    >
      {s}
    </Text>
  );
  return (
    <Dialog
      open
      animation="fade"
      accessibilityLabel="导入字体"
      closeOnBackdropPress={false}
      closeOnEscape={false}
      onOpenChange={(e) => {
        if (!e.open && !busy()) p.close();
      }}
      class="m-auto rounded-lg border shadow-xl"
      backdropClass="bg-[#20191466]"
      style={{
        width: Math.min(520, windowSize().width - 32),
        height: Math.min(478, windowSize().height - 38),
        backgroundColor: colors().surface,
        borderColor: colors().border,
      }}
    >
      <View
        class="flex-row gap-3 h-[46px] items-center border-b px-4"
        style={{ borderColor: colors().border }}
      >
        <View
          class="w-1 h-4 rounded-full"
          style={{ backgroundColor: colors().accent }}
        />
        <Text
          class="flex-1 text-lg font-bold"
          style={{ ...serif, color: colors().ink }}
        >
          导入字体
        </Text>
        <Button
          class={
            "w-7 h-7 justify-center items-center rounded-lg hover:bg-[#99867520]" +
            feedback
          }
          accessibilityLabel="关闭字体导入"
          disabled={busy()}
          onPress={p.close}
        >
          <Glyph name="close" color={colors().muted} size={13} />
        </Button>
      </View>
      <Scroll class="flex-1">
        <View class="p-4 gap-4">
          <View class="gap-2">
            {label("字体文件")}
            <View
              class="flex-row items-center gap-3 p-3 rounded-lg border"
              style={{
                borderColor: colors().border,
                backgroundColor: colors().subtle,
              }}
            >
              <Glyph name="upload" size={19} color={colors().accent} />
              <View class="flex-1">
                <Text
                  class="text-sm line-clamp-1"
                  style={{ ...serif, color: colors().ink }}
                >
                  {selected()?.name || "未选择字体文件"}
                </Text>
                {selected()
                  ? note((selected()!.size / 1024 / 1024).toFixed(2) + " MB")
                  : null}
              </View>
              <Action
                testID="settings-font-picker"
                label={selected() ? "重新选择" : "选择文件"}
                disabled={busy()}
                run={() => void pick()}
              />
            </View>
          </View>
          <View class="gap-2">
            {label("字体名称")}
            <View
              class="h-9 rounded-md flex-row items-center gap-2 px-3 border"
              style={{
                backgroundColor: colors().subtle,
                borderColor: colors().border,
              }}
            >
              <Input
                testID="settings-font-name"
                class="flex-1 text-sm"
                style={{
                  ...serif,
                  color: colors().ink,
                  placeholderColor: colors().muted,
                }}
                maxLength={40}
                value={name()}
                placeholder="选择文件后自动填入，也可自行填写"
                onCompositionChange={(e) => composing.set(e.composing)}
                onChange={(e) => {
                  message.set("");
                  name.set(e.value);
                }}
                onSubmit={() => void submit()}
              />
              {note(name().length + " / 40")}
            </View>
            {note("显示在字体列表中的名称，可自行修改。")}
          </View>
          <View
            class="gap-1.5 rounded-lg p-3"
            style={{ backgroundColor: colors().subtle }}
          >
            {label("导入提示")}
            {note("支持 TTF、OTF 格式，单个文件不超过 50 MB。")}
            {note("字体保存在本机，重启后仍可使用，无需安装到系统。")}
            {note("重复导入同一文件可更新名称，不会增加重复字体。")}
          </View>
          {message() ? (
            <Text class="text-xs text-[#a23527] dark:text-[#ffb8a8]">
              {message()}
            </Text>
          ) : null}
        </View>
      </Scroll>
      <View
        class="border-t flex-row justify-end gap-3 px-4 py-3"
        style={{ borderColor: colors().border }}
      >
        <Action
          testID="settings-font-cancel"
          label="取消"
          disabled={busy()}
          run={p.close}
        />
        <Action
          testID="settings-font-confirm"
          label="确认导入"
          disabled={!valid()}
          tone="primary"
          run={() => void submit()}
        />
      </View>
    </Dialog>
  );
}
