import { codeOnly } from "../core/modelProfiles";
import { Scroll, Text, View, signal, type ViewRef, windowSize } from "nsh";
import { Button, Dialog } from "nsh/base";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import {
  accent,
  divider,
  note,
  serif,
  theme,
  type ArtistProps,
} from "./ArtistParts";

export function ArtistModel(
  p: ArtistProps & { onOpen: (open: boolean) => void },
) {
  const app = p.app,
    m = app.artist,
    models = app.imageModels;
  const popup = signal<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const modelName = (code: string) =>
    codeOnly(code) || "未设置";
  const follow = () => "跟随默认 · " + modelName(models.resolve());
  const label = () =>
    m.model() ? "本次使用 · " + modelName(m.model()) : follow();
  let trigger: ViewRef;
  async function open() {
    const pos = await trigger.measure();
    if (!pos || !m.visible() || m.generating()) return;
    const { x, y } = pos.pagePosition;
    popup.set({
      x,
      y,
      width: pos.bounds.size.width,
      height: pos.bounds.size.height,
    });
    p.onOpen(true);
  }
  function close() {
    popup.set(null);
    p.onOpen(false);
  }
  const width = () => Math.min(windowSize().width - 24, popup()?.width ?? 300);
  const height = () =>
    Math.min(374, windowSize().height - 24, 122 + models.options().length * 60);
  const top = () => {
    const r = popup();
    if (!r) return 12;
    const y = r.y + r.height + 6;
    return y + height() + 12 <= windowSize().height
      ? y
      : Math.max(
          12,
          Math.min(r.y - height() - 6, windowSize().height - height() - 12),
        );
  };
  const row = (
    code: string,
    name: string,
    info: string,
    tag: string,
    disabled = false,
  ) => (
    <Button
      testID={"artist-model-" + (code || "default")}
      class={
        "flex-row items-center gap-2 p-2.5 rounded-lg hover:bg-[#99867516] " +
        (disabled ? "opacity-50" : "") +
        feedback
      }
      style={{
        backgroundColor: m.model() === code ? accent(app) + "12" : undefined,
      }}
      selected={m.model() === code}
      disabled={disabled}
      onPress={() => {
        m.model.set(code);
        close();
      }}
    >
      <View class="flex-1 gap-1">
        <Text
          class="text-[13px] font-bold line-clamp-1"
          style={{ color: theme(app).ink }}
        >
          {name}
        </Text>
        <Text class={note + " line-clamp-1"}>{info}</Text>
      </View>
      <View
        class="px-1.5 py-0.5 rounded"
        style={{ backgroundColor: accent(app) + "16" }}
      >
        <Text class="text-xs" style={{ color: accent(app) }}>
          {tag}
        </Text>
      </View>
      {code === m.model() ? (
        <Glyph name="check" size={11} color={accent(app)} />
      ) : null}
    </Button>
  );
  return (
    <View class="gap-1.5" ref={(v) => (trigger = v)}>
      <Text class={note + " h-[17px]"} style={serif}>
        图片模型
      </Text>
      <Button
        testID="artist-model"
        class={
          "flex-row items-center gap-2 pl-3 pr-2.5 h-[34px] rounded-lg border border-[#b8b1a7e6] dark:border-[#74685b] bg-[#fffefa] dark:bg-[#211f1c] hover:border-[#925344]" +
          feedback
        }
        disabled={m.generating() || app.closing.composing()}
        accessibilityLabel="选择图片模型"
        onPress={open}
      >
        <Text
          class="shrink text-[12px] line-clamp-1"
          style={{ ...serif, color: theme(app).ink }}
        >
          {label()}
        </Text>
        <View
          class={
            m.model()
              ? "px-2 h-5 rounded-full justify-center bg-[#ece4d5] dark:bg-[#4c3c32]"
              : "px-2 h-5 rounded-full justify-center bg-[#f0f9ce] dark:bg-[#424939]"
          }
        >
          <Text
            class="text-[11px] font-bold"
            style={{
              ...serif,
              color: m.model() ? accent(app) : dark() ? "#d6ebb0" : "#516a30",
            }}
          >
            {m.model() ? "自定义" : "默认"}
          </Text>
        </View>
        <View class="flex-1" />
        <Glyph name="down" size={11} color={theme(app).secondary} />
      </Button>
      {popup() ? (
        <Dialog
          open
          accessibilityLabel="图片模型列表"
          animation="fade"
          backdropClass="bg-transparent"
          class={"border rounded-xl p-1.5 shadow-lg " + divider}
          style={{
            backgroundColor: theme(app).surface,
            width: width(),
            height: height(),
            marginLeft: Math.min(
              Math.max(12, popup()!.x),
              windowSize().width - width() - 12,
            ),
            marginTop: top(),
          }}
          onOpenChange={(e) => {
            if (!e.open) close();
          }}
        >
          <Scroll class="flex-1">
            {row("", follow(), "使用「AI 模型」页设置的默认模型", "默认")}
            {models
              .options()
              .map((opt) =>
                row(
                  opt.code,
                  modelName(opt.code),
                  opt.code === "sd-webui"
                    ? "本机 Stable Diffusion WebUI"
                    : opt.code,
                  opt.enabled
                    ? opt.code === "sd-webui"
                      ? "本机"
                      : "自定义"
                    : "已停用",
                  !opt.enabled,
                ),
              )}
          </Scroll>
          <View class={"border-t pt-1 " + divider}>
            <Button
              testID="artist-manage-models"
              class={
                "flex-row items-center px-3 h-8 rounded-lg gap-2 hover:bg-[#a98b6a16]" +
                feedback
              }
              onPress={() => {
                close();
                models.open();
              }}
            >
              <Glyph name="sliders" size={12} color={accent(app)} />
              <Text class="flex-1 text-xs" style={{ color: accent(app) }}>
                修改默认模型
              </Text>
              <Glyph name="arrowRight" size={10} color={accent(app)} />
            </Button>
          </View>
        </Dialog>
      ) : null}
    </View>
  );
}
