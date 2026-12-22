import { Clipboard, Text, View, signal, windowSize } from "nsh";
import { Button, Select, Slider } from "nsh/base";
import { intervals, sleepOptions, voices } from "../core/reading";
import { speechProviders } from "../core/speech";
import type { ApplicationState } from "../state/application";
import { feedback } from "../ui/Action";
import { Glyph, type IconName } from "../ui/Glyph";
import { CenterCard, CenterTheme, centerSerif as serif } from "./CenterParts";
import { CloudSpeech } from "./CloudSpeech";

const engines = [
  ["系统朗读", "系统音色 · 无服务商密钥", "laptop"],
  ["云端朗读", "多家服务 · 自备账号", "cloud"],
] as const;
const localVoices = [
  ["婷婷 (普通话)", "zh-CN"],
  ["Sinji (粤语)", "zh-HK"],
  ["Meijia (台湾中文)", "zh-TW"],
  ["Samantha (英语)", "en-US"],
] as const;
const narrow = () => windowSize().width < 500;

function PlaybackRange(p: {
  title: string;
  id: string;
  min: number;
  max: number;
  value: number;
  step?: number;
  change: (v: number) => void;
  format?: (v: number) => string;
}) {
  const colors = CenterTheme();
  const draft = signal<number | null>(null);
  const value = () => draft() ?? p.value;
  return (
    <View>
      <View class="flex-row justify-between">
        <Text class="text-xs" style={{ ...serif, color: colors().muted }}>
          {p.title}
        </Text>
        <Text class="text-xs" style={{ color: colors().ink }}>
          {p.format?.(value()) ?? value().toFixed(2) + "x"}
        </Text>
      </View>
      <Slider
        testID={p.id}
        accessibilityLabel={p.title}
        min={p.min}
        max={p.max}
        step={p.step ?? 0.05}
        value={value()}
        trackClass="h-6 justify-center"
        indicatorClass="h-1 rounded-full"
        indicatorStyle={{ backgroundColor: colors().border }}
        rangeClass="h-1 rounded-full"
        rangeStyle={{ backgroundColor: colors().accent }}
        thumbClass="w-3.5 h-3.5 rounded-full focus-visible:ring-2"
        thumbStyle={{ backgroundColor: colors().accent }}
        onChange={(e) => {
          if (typeof e.value === "number") draft.set(e.value);
        }}
        onChangeEnd={(e) => {
          draft.set(null);
          if (typeof e.value === "number")
            p.change(Math.round(e.value * 100) / 100);
        }}
      />
    </View>
  );
}

function Choice(p: {
  id: string;
  label: string;
  options: readonly string[];
  selected: number;
  change: (index: number) => void;
}) {
  const colors = CenterTheme();
  return (
    <View class="flex-row items-center gap-2 justify-between">
      <Text class="text-xs" style={{ ...serif, color: colors().muted }}>
        {p.label}
      </Text>
      <View
        class="max-w-[300px] flex-1 border rounded"
        style={{
          backgroundColor: colors().control,
          borderColor: colors().border,
        }}
      >
        <Select
          cover={false}
          placement="bottom"
          align="end"
          accessibilityLabel={p.label}
          items={p.options.map((item) => ({ value: item, title: item }))}
          value={p.options[p.selected]}
          onChange={(e) => {
            const i = p.options.indexOf(e.value ?? "");
            if (i >= 0) p.change(i);
          }}
          trigger={
            <View testID={p.id} class="flex-row items-center px-3 h-8 gap-1">
              <Text
                class="text-sm flex-1"
                style={{ ...serif, color: colors().ink }}
              >
                {p.options[p.selected]}
              </Text>
              <Glyph name="down" size={11} color={colors().muted} />
            </View>
          }
          popupClass="rounded-lg p-1 border border-[#cec6bc] bg-[#fffefa] dark:bg-[#352f29] dark:border-[#776e62] shadow-lg"
          popupStyle={{ minWidth: Math.min(300, windowSize().width * 0.45) }}
          itemClass="flex-row items-center h-8 px-3 rounded text-sm text-[#302820] dark:text-[#faf7ef] focus:bg-[#f3e6de] dark:focus:bg-[#594531] selected:font-bold"
        />
      </View>
    </View>
  );
}

export function CenterListening(p: { app: ApplicationState }) {
  const r = p.app.reading,
    c = r.cloud,
    prefs = p.app.desk.prefs,
    colors = CenterTheme();
  const copied = signal("");
  const hint = (text: string) => (
    <Text class="text-xs leading-5" style={{ ...serif, color: colors().muted }}>
      {text}
    </Text>
  );
  const title = (name: string, icon: IconName) => (
    <View class="flex-row gap-2.5 items-center min-h-[22px]">
      <Glyph name={icon} size={15} color={colors().fill} />
      <Text
        class="font-bold text-base leading-[22px]"
        style={{ ...serif, color: colors().ink }}
      >
        {name}
      </Text>
    </View>
  );
  const action = (label: string, run: () => void, disabled = false) => (
    <Button
      class={
        "h-[30px] border rounded-md justify-center px-2.5 hover:opacity-80 " +
        (disabled ? "opacity-50" : "") +
        feedback
      }
      style={{ borderColor: colors().edge }}
      disabled={disabled}
      onPress={run}
    >
      <Text class="text-xs" style={{ ...serif, color: colors().muted }}>
        {label}
      </Text>
    </Button>
  );
  const toggle = (name: string, selected: boolean, run: () => void) => (
    <Button
      accessibilityLabel={name}
      selected={selected}
      onPress={run}
      class={
        "flex-row items-center gap-2 min-h-7 justify-start rounded hover:opacity-80 " +
        (narrow() ? "" : "flex-1") +
        feedback
      }
    >
      <View
        class="w-3.5 h-3.5 rounded-sm items-center justify-center border"
        style={{
          backgroundColor: selected ? colors().fill : colors().control,
          borderColor: selected ? colors().fill : colors().edge,
        }}
      >
        {selected ? <Glyph name="tick" size={10} color="#ffffff" /> : null}
      </View>
      <Text class="text-xs" style={{ ...serif, color: colors().ink }}>
        {name}
      </Text>
    </Button>
  );
  const tile = (selected: boolean, engine = false) => ({
    borderColor: selected
      ? colors().accent + (engine ? "6b" : "5c")
      : colors().ink + (engine ? "1f" : "1a"),
    backgroundColor: selected
      ? colors().accent + "14"
      : engine
        ? colors().bg + "9e"
        : "transparent",
  });
  const voice = (index: number) => {
    const id = voices[index],
      [name, lang] = localVoices[index];
    const selected = () => prefs().voice === id;
    return (
      <Button
        testID={"listen-voice-" + id}
        accessibilityLabel={name}
        selected={selected()}
        onPress={() => {
          if (!selected()) r.voice(id);
        }}
        class={
          "border rounded-lg min-h-[55.5px] py-[9px] px-3 gap-[3px] hover:opacity-80 " +
          (narrow() ? "" : "flex-1") +
          feedback
        }
        style={tile(selected())}
      >
        <View class="flex-row items-center gap-1">
          <Text
            class="text-[13px] leading-[18px] flex-1"
            style={{ ...serif, color: colors().ink }}
          >
            {name}
          </Text>
          {selected() ? (
            <Glyph name="tick" size={11} color={colors().accent} />
          ) : null}
        </View>
        <Text
          class="text-[10px] leading-[14px]"
          style={{ ...serif, color: colors().muted }}
        >
          {lang} · 本地
        </Text>
      </Button>
    );
  };
  async function copy() {
    // Restrict diagnostics to fixed labels and counts. No manuscript,
    // account fields, voice IDs, paths or provider error payloads.
    const summary = [
      "朗读引擎 " +
        (c.enabled()
          ? speechProviders[c.profile().provider].label
          : "系统朗读"),
      "章节序号 " + (p.app.session.b().index + 1),
      "播放状态 " +
        (r.failed()
          ? "播放失败"
          : r.playing()
            ? "播放中"
            : r.previewing()
              ? "试听中"
              : "未播放"),
      "缓存段数 " + c.count(),
    ].join("\n");
    try {
      const result = await Clipboard.writeText(summary);
      copied.set(
        result === "written"
          ? "诊断信息已复制"
          : result === "failed"
            ? "复制失败，请检查剪贴板权限"
            : "已请求复制",
      );
    } catch {
      copied.set("复制失败，请检查剪贴板权限");
    }
  }
  const cacheSize = () =>
    c.bytes() < 1024
      ? c.bytes() + " B"
      : c.bytes() < 1048576
        ? (c.bytes() / 1024).toFixed(1) + " KB"
        : (c.bytes() / 1048576).toFixed(1) + " MB";
  return (
    <View class="gap-10">
      <CenterCard title="朗读引擎" icon="headphones">
        <View class="mt-2.5 mb-3">
          {hint(
            "系统朗读使用本机音色，云端朗读可单独配置腾讯云、阿里云百炼、讯飞或兼容服务。",
          )}
        </View>
        <View class={narrow() ? "gap-2.5" : "flex-row gap-2.5"}>
          {engines.map(([name, desc, icon], i) => (
            <Button
              testID={i ? "listen-cloud" : "listen-system"}
              accessibilityLabel={name}
              selected={c.enabled() === !!i}
              onPress={() => c.enable(!!i)}
              class={
                "items-start gap-[5px] border rounded-[9px] min-h-[96px] p-3.5 hover:opacity-80 " +
                (narrow() ? "" : "flex-1") +
                feedback
              }
              style={tile(c.enabled() === !!i, true)}
            >
              <Glyph name={icon} size={20} color={colors().accent} />
              <Text
                class="text-[13px] font-bold leading-[18px]"
                style={{ ...serif, color: colors().ink }}
              >
                {name}
              </Text>
              <Text
                class="text-[11px] leading-4"
                style={{ ...serif, color: colors().muted }}
              >
                {desc}
              </Text>
            </Button>
          ))}
        </View>
      </CenterCard>
      <CenterCard title="">
        {c.enabled() ? (
          <CloudSpeech app={p.app} />
        ) : (
          <View class="gap-2.5">
            <View class="flex-row gap-2 flex-wrap items-center justify-between">
              {title("系统音色", "microphoneLines")}
              <View class="flex-row gap-2">
                {action(
                  r.previewing() ? "停止试听" : "试听",
                  () => void r.preview(),
                  r.playing(),
                )}
                {action(
                  "默认音色",
                  () => r.voice(voices[0]),
                  prefs().voice === voices[0],
                )}
              </View>
            </View>
            <View class="gap-1.5">
              {[0, 2].map((i) => (
                <View class={narrow() ? "gap-1.5" : "flex-row gap-1.5"}>
                  {voice(i)}
                  {voice(i + 1)}
                </View>
              ))}
            </View>
          </View>
        )}
        {r.message() ? <View class="mt-2">{hint(r.message())}</View> : null}
      </CenterCard>
      <CenterCard title="播放偏好" icon="sliders">
        <View class="gap-3 mt-3">
          {c.enabled() ? (
            <PlaybackRange
              id="speechRate"
              title="语速"
              min={0.5}
              max={2}
              value={c.settings().speed}
              change={(speed) => r.adjust({ speed })}
            />
          ) : (
            <PlaybackRange
              id="speechRate"
              title="语速"
              min={0.5}
              max={2}
              step={0.05}
              value={prefs().rate / 180}
              format={(v) => v.toFixed(2) + "x"}
              change={(v) => r.rate(Math.round(180 * v))}
            />
          )}
          <PlaybackRange
            id="speechVolume"
            title="音量"
            min={0}
            max={1}
            value={c.settings().volume}
            change={(volume) => r.adjust({ volume })}
            format={(v) => Math.round(v * 100) + "%"}
          />
          {!c.enabled() ? (
            <View class="gap-1.5">
              <PlaybackRange
                id="speechPitch"
                title="音高"
                min={0.5}
                max={2}
                value={c.settings().pitch}
                change={(pitch) => r.adjust({ pitch })}
              />
              <View class="items-end">
                {action(
                  "恢复默认音高",
                  () => r.adjust({ pitch: 1 }),
                  c.settings().pitch === 1,
                )}
              </View>
            </View>
          ) : r.playing() ? (
            hint("语速与音量从下一句生效")
          ) : null}
          <View class={narrow() ? "gap-1.5" : "flex-row gap-[18px]"}>
            {toggle("自动播放下一章", r.options().continuous, () =>
              r.configure({ continuous: !r.options().continuous }),
            )}
            {toggle("朗读章节标题", r.options().title, () =>
              r.configure({ title: !r.options().title }),
            )}
          </View>
          {!c.enabled()
            ? toggle("缓存云端朗读音频", c.settings().cache, () =>
                c.configure({ cache: !c.settings().cache }),
              )
            : null}
          <Choice
            id="listen-gap"
            label="章节间隔"
            selected={intervals.indexOf(r.options().gap)}
            options={intervals.map((n) => (n ? n / 1000 + " 秒" : "立即"))}
            change={(i) => r.configure({ gap: intervals[i] })}
          />
          <Choice
            id="listen-default"
            label="下次进入默认定时"
            selected={sleepOptions.indexOf(r.options().sleepDefault ?? "关闭")}
            options={sleepOptions}
            change={(i) => r.configure({ sleepDefault: sleepOptions[i] })}
          />
        </View>
      </CenterCard>
      {!c.enabled() ? (
        <CenterCard title="">
          <View class="flex-row items-center justify-between mb-2">
            {title("朗读缓存", "database")}
            {action("清理", c.clearCache, !c.count())}
          </View>
          {hint(
            "当前缓存 " +
              c.count() +
              " 段，占用 " +
              cacheSize() +
              "。只在本次运行保留云端朗读音频，退出后清空，不进入作品备份。",
          )}
        </CenterCard>
      ) : null}
      <CenterCard title="">
        <View class="flex-row items-center justify-between gap-2 flex-wrap mb-2">
          {title("诊断", "stethoscope")}
          {action("复制诊断信息", () => void copy())}
        </View>
        {hint(
          "只复制朗读引擎、章节序号、播放状态与缓存段数，不包含正文和 API Key，不会自动上传。",
        )}
        {copied() ? hint(copied()) : null}
      </CenterCard>
    </View>
  );
}
