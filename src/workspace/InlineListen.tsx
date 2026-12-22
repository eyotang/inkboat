import { View, Text, cleanup, fontScale, signal } from "nsh";
import { Button, Dialog, Tooltip } from "nsh/base";
import { rates, voices } from "../core/reading";
import { Action, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import type { ApplicationState } from "../state/application";
import { colors } from "./Skin";

export function InlineListen(p: { app: ApplicationState }) {
  const app = p.app,
    r = app.reading,
    c = app.session.c,
    prefs = app.desk.prefs;
  const settings = signal(false);
  const paused = signal<ReturnType<typeof c> | null>(null);
  const label = () =>
    r.inline()
      ? "暂停朗读"
      : paused() === c() || (c().listen > 0 && c().listen < c().body.length)
        ? "继续朗读"
        : "朗读这一章";
  const activeRate = () =>
    r.cloud.enabled()
      ? Math.round(r.cloud.settings().speed * 180)
      : prefs().rate;
  const rate = () => Math.round((activeRate() / 180) * 100) / 100 + "x";
  const hint = (name: string) => (
    <Tooltip class="rounded bg-[#423c34] px-2 py-1">
      <Text class="text-xs text-white">{name}</Text>
    </Tooltip>
  );
  const button =
    "items-center justify-center h-5 hover:bg-[#9e928826]" + feedback;
  function toggle() {
    if (r.inline()) {
      paused.set(c());
      r.pause();
    } else {
      paused.set(null);
      r.playInline();
    }
  }
  cleanup(() => {
    if (r.inline()) r.pause();
  });
  return (
    <View class="flex-row h-[22px] items-center rounded-full border border-[#9e92884a] overflow-hidden bg-[#9d93830c]">
      <Button
        class={button + " w-[33px]"}
        disabled={!c().body.trim()}
        accessibilityLabel={label()}
        testID="inlineListen"
        tooltip={hint(c().body.trim() ? label() : "本章暂无正文")}
        onPress={toggle}
      >
        {r.inline() ? (
          <Text class="text-xs font-bold" style={{ color: colors(app).accent }}>
            Ⅱ
          </Text>
        ) : (
          <Glyph name="volumeHigh" color={colors(app).secondary} size={15} />
        )}
      </Button>
      <Button
        class={button + " w-9 border-x border-[#9e92884a]"}
        testID="inlineRate"
        style={{ width: 36 * Math.max(1, fontScale()) }}
        accessibilityLabel={"语速 " + rate() + "，点击切换"}
        tooltip={hint("切换语速")}
        onPress={() =>
          r.rate(rates[(rates.indexOf(activeRate()) + 1) % rates.length])
        }
      >
        <Text style={{ fontSize: 11, color: colors(app).secondary }}>
          {rate()}
        </Text>
      </Button>
      <Button
        class={button + " w-[31px]"}
        accessibilityLabel="朗读设置"
        tooltip={hint("朗读设置")}
        onPress={() => settings.set(true)}
      >
        <Glyph name="sliders" color={colors(app).secondary} size={11} />
      </Button>
      {settings() ? (
        <Dialog
          open
          animation="fade"
          accessibilityLabel="听书偏好"
          class="m-auto w-[460px] max-w-full gap-3 p-5 rounded-xl"
          backdropClass="bg-[#00000052]"
          style={{ backgroundColor: colors(app).surface }}
          onOpenChange={(e) => settings.set(e.open)}
        >
          <Text class="font-bold text-base" style={{ color: colors(app).ink }}>
            朗读设置
          </Text>
          <Text style={{ color: colors(app).secondary }}>
            {r.cloud.enabled()
              ? "云端语音 · " + r.cloud.profile().voice
              : "本机语音 · " + prefs().voice}
          </Text>
          <View class="flex-row flex-wrap gap-2">
            {r.cloud.enabled() ? (
              <Action
                compact
                label="切换本机朗读"
                run={() => r.cloud.enable(false)}
              />
            ) : (
              voices.map((voice, i) => (
                <Action
                  compact
                  label={["普通话", "粤语", "台湾中文", "英语"][i]}
                  selected={voice === prefs().voice}
                  run={() => r.voice(voice)}
                />
              ))
            )}
          </View>
          <View class="flex-row flex-wrap gap-2">
            {rates.map((value) => (
              <Action
                compact
                label={"语速 " + value}
                selected={activeRate() === value}
                run={() => r.rate(value)}
              />
            ))}
          </View>
          <Text style={{ color: colors(app).secondary }}>
            朗读到本章末尾会自动停止。
          </Text>
          <Action label="完成" run={() => settings.set(false)} />
        </Dialog>
      ) : null}
    </View>
  );
}
