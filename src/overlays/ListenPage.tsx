import { View, Text, Image, signal, cleanup, keymap, windowSize } from "nsh";
import { Button } from "nsh/base";
import { Glyph } from "../ui/Glyph";
import { feedback } from "../ui/Action";
import { previewCover } from "../core/catalog";
import { bookLabel } from "../core/identity";
import { launch } from "../state/commands";
import { skinImage } from "./Wallpaper";
import {
  ListenIcon,
  Player,
  colors,
  serif,
  tiny,
  type ListenProps,
  type Sheet,
} from "./ListenControls";
import { Transcript } from "./ListenTranscript";
import { ListenPanel } from "./ListenPanel";

export function ListenPage(p: ListenProps) {
  const app = p.app,
    { b, data } = app.session,
    r = app.reading;
  const panel = signal<Sheet | null>(null),
    focus = signal(false),
    tone = () => colors(app);
  const close = () => panel.set(null);
  function back() {
    if (app.palette.visible() || r.cloud.pending()) return;
    if (panel()) close();
    else if (focus()) focus.set(false);
    else {
      app.navigation.leave();
      launch(app, "我的作品", true);
    }
  }
  const available = () =>
    !panel() &&
    !r.cloud.pending() &&
    !app.palette.visible() &&
    !app.closing.warning();
  function adjust(delta: number) {
    if (available())
      r.adjust({
        volume: Math.max(
          0,
          Math.min(1, +(r.cloud.settings().volume + delta).toFixed(2)),
        ),
      });
  }
  cleanup(r.leavePage);
  cleanup(
    keymap.bind(
      {
        escape: back,
        space: () => {
          if (available()) r.toggle();
        },
        left: () => {
          if (available()) r.step(-1);
        },
        right: () => {
          if (available()) r.step(1);
        },
        "shift+up": () => adjust(0.05),
        "shift+down": () => adjust(-0.05),
      },
      { when: "notEditing" },
    ),
  );
  return (
    <View
      testID="listenPage"
      class="flex-1"
      style={{ backgroundColor: tone().paper }}
    >
      <View class="absolute inset-0" style={{ pointerEvents: "none" }}>
        <Image
          class="absolute inset-0"
          src={skinImage(app)}
          style={{
            opacity: 0.16,
            objectFit: "cover",
            filter: "saturate(0.75)",
          }}
        />
        <View
          class="absolute inset-0"
          style={{
            backgroundImage:
              "linear-gradient(180deg, " +
              tone().paper +
              "b8, " +
              tone().paper +
              " 82%)",
          }}
        />
        <View
          class="absolute inset-0"
          style={{
            backgroundImage:
              "radial-gradient(circle at 15% 0%, " +
              tone().surface +
              "9f, transparent 52%)",
          }}
        />
      </View>
      <View
        class="flex-1"
        accessibilityElementsHidden={!!panel()}
        style={{
          pointerEvents: panel() ? "none" : "auto",
          filter: panel() ? "blur(2px)" : undefined,
        }}
      >
        {!focus() ? (
          <View
            testID="listenHeader"
            class="flex-row items-center border-b"
            style={{
              height: 72,
              paddingHorizontal: tiny()
                ? 10
                : Math.min(32, windowSize().width * 0.03),
              gap: tiny() ? 8 : 20,
              borderColor: tone().ink + "1a",
              backgroundColor: tone().surface + "90",
            }}
          >
            <Button
              testID="listenBack"
              class={
                "flex-row items-center justify-center gap-[7px] rounded-lg hover:bg-[#99836718]" +
                feedback
              }
              style={{ width: 63, height: 34.5 }}
              onPress={back}
            >
              <Glyph name="angleLeft" size={9} color={tone().secondary} />
              <Text
                class="text-[13px]"
                style={{ ...serif, color: tone().secondary }}
              >
                书架
              </Text>
            </Button>
            <View class="flex-row items-center gap-[11px] flex-1">
              {previewCover(b()) && !tiny() ? (
                <Image
                  src={previewCover(b())}
                  class="w-8 h-11 rounded"
                  style={{ objectFit: "cover" }}
                />
              ) : null}
              <View testID="listenBook" class="shrink gap-1">
                <Text
                  class="font-semibold line-clamp-1"
                  style={{
                    ...serif,
                    color: tone().ink,
                    fontSize: tiny() ? 16 : 20,
                    lineHeight: 25,
                  }}
                >
                  {bookLabel(data(), b())}
                </Text>
                <Text
                  class="line-clamp-1"
                  style={{
                    ...serif,
                    fontSize: 11,
                    lineHeight: 16.5,
                    color: tone().secondary,
                  }}
                >
                  {(r.chapter().volume || "本地作品") +
                    (b().chapters.length
                      ? " · 第 " + (r.chapterIndex() + 1) + " 章"
                      : "")}
                </Text>
              </View>
            </View>
            <View
              testID="listenHeaderActions"
              class="flex-row items-center gap-1.5"
            >
              {r.playing() && !tiny() ? (
                <View class="flex-row gap-1 items-center pr-3">
                  <Glyph name="waveSquare" size={12} color={tone().accent} />
                  <Text
                    class="text-xs"
                    style={{ ...serif, color: tone().accent }}
                  >
                    播放中
                  </Text>
                </View>
              ) : null}
              <ListenIcon
                app={app}
                label="专注"
                name="expand"
                size={34}
                symbol={12}
                run={() => focus.set(true)}
              />
              <ListenIcon
                app={app}
                label="朗读设置"
                name="sliders"
                size={34}
                symbol={12}
                run={() => panel.set("朗读设置")}
              />
              <Button
                class={
                  "flex-row gap-1.5 items-center justify-center rounded-lg border h-[34px] hover:bg-[#99836720]" +
                  feedback
                }
                style={{
                  borderColor: tone().ink + "24",
                  width: tiny() ? 36 : 74,
                }}
                accessibilityLabel="去写作"
                onPress={app.navigation.enter}
              >
                <Glyph name="penNib" size={12} color={tone().ink} />
                {!tiny() ? (
                  <Text class="text-xs" style={{ ...serif, color: tone().ink }}>
                    去写作
                  </Text>
                ) : null}
              </Button>
            </View>
          </View>
        ) : null}
        {r.total() &&
        r.cloud.enabled() &&
        !r.cloud.authenticated() &&
        !r.playing() ? (
          <View
            testID="listenWarning"
            class="flex-row border-b min-h-[38px] items-center gap-2 py-1.5"
            style={{
              paddingHorizontal: tiny() ? 16 : 32,
              backgroundColor: tone().accent + "14",
              borderColor: tone().accent + "38",
            }}
          >
            <Glyph name="triangleExclamation" size={12} color={tone().accent} />
            <Text
              class="text-xs flex-1"
              style={{ ...serif, color: tone().secondary }}
            >
              尚未配置云端语音服务，请先打开朗读设置。
            </Text>
            <Button onPress={() => panel.set("朗读设置")}>
              <Text
                class="text-xs underline"
                style={{ ...serif, color: tone().accent }}
              >
                去设置
              </Text>
            </Button>
          </View>
        ) : null}
        <Transcript app={app} chapters={() => panel.set("目录")} />
        <Player app={app} open={panel.set} />
        {focus() ? (
          <View
            class="absolute right-4 top-3.5 border rounded-lg"
            style={{
              borderColor: tone().ink + "20",
              backgroundColor: tone().surface,
            }}
          >
            <ListenIcon
              id="listenExitFocus"
              app={app}
              name="compress"
              label="退出专注模式"
              size={34}
              run={() => focus.set(false)}
            />
          </View>
        ) : null}
      </View>
      {panel() ? (
        <ListenPanel app={app} tab={panel()!} open={panel.set} close={close} />
      ) : null}
    </View>
  );
}
