import { View, Scroll, Text, cleanup, windowSize, signal } from "nsh";
import { Button, Slider } from "nsh/base";
import { Glyph } from "../ui/Glyph";
import { feedback } from "../ui/Action";
import { ListenProfiles } from "./ListenProfiles";
import { intervals, voices } from "../core/reading";
import {
  colors,
  serif,
  ListenSelect,
  ListenIcon,
  type ListenProps,
  type Sheet,
} from "./ListenControls";

function Level(
  p: ListenProps & {
    label: string;
    id: string;
    min: number;
    max: number;
    value: number;
    change: (n: number) => void;
  },
) {
  const dragging = signal<number | null>(null),
    value = () => dragging() ?? p.value;
  const small = () => ({ ...serif, fontSize: 12, color: colors(p.app).ink });
  return (
    <View class="gap-1.5">
      <View class="flex-row justify-between h-[16.5px]">
        <Text style={small()}>{p.label}</Text>
        <Text style={small()}>
          {p.id === "speechVolume"
            ? Math.round(value() * 100) + "%"
            : value().toFixed(2) + "x"}
        </Text>
      </View>
      <Slider
        testID={p.id}
        accessibilityLabel={p.label}
        min={p.min}
        max={p.max}
        value={value()}
        step={0.05}
        trackClass="h-4 justify-center"
        indicatorClass="h-2 rounded-full bg-[#90847829] border border-[#94887a70]"
        rangeClass="h-2 rounded-full bg-[#7a3028]"
        thumbClass="w-4 h-4 rounded-full bg-[#7a3028] focus-visible:ring-2"
        onChange={(e) => {
          if (typeof e.value === "number") dragging.set(e.value);
        }}
        onChangeEnd={(e) => {
          dragging.set(null);
          if (typeof e.value === "number") p.change(+e.value.toFixed(2));
        }}
      />
    </View>
  );
}
function VoiceSettings(p: ListenProps) {
  const app = p.app,
    r = app.reading,
    cloud = r.cloud,
    prefs = app.desk.prefs,
    tone = () => colors(app);
  void r.refreshVoices();
  cleanup(r.stopPreview);
  const section = () => ({ borderColor: tone().ink + "1f" });
  const heading = (text: string) => (
    <Text
      class="font-bold"
      style={{ ...serif, fontSize: 14, lineHeight: 19.5, color: tone().ink }}
    >
      {text}
    </Text>
  );
  const small = () => ({ ...serif, fontSize: 12, color: tone().secondary });
  const link = (label: string, run: () => void, disabled = false) => (
    <Button
      disabled={disabled}
      accessibilityLabel={label}
      class={
        "justify-center h-[26px] disabled:opacity-50 hover:opacity-70" +
        feedback
      }
      onPress={run}
    >
      <Text
        class="font-semibold text-xs"
        style={{ ...serif, color: tone().accent }}
      >
        {label}
      </Text>
    </Button>
  );
  const engine = (online: boolean) => {
    const selected = () => cloud.enabled() === online;
    return (
      <Button
        testID={online ? "readerCloud" : "readerSystem"}
        accessibilityLabel={online ? "云端朗读" : "系统朗读"}
        class={
          "flex-1 px-2.5 h-[84px] gap-1 rounded-lg justify-center border hover:opacity-80" +
          feedback
        }
        selected={selected()}
        onPress={() => cloud.enable(online)}
        style={{
          borderColor: selected() ? tone().accent + "60" : tone().ink + "27",
          backgroundColor: selected()
            ? tone().accent + "17"
            : tone().surface + "aa",
        }}
      >
        <Glyph
          name={online ? "cloud" : "laptop"}
          size={17}
          color={tone().ink}
        />
        <Text class="text-base" style={{ ...serif, color: tone().ink }}>
          {online ? "云端朗读" : "系统朗读"}
        </Text>
        <Text class="text-[10px]" style={{ ...serif, color: tone().secondary }}>
          {online ? "多家服务 · 自备账号" : "离线 · 免费"}
        </Text>
      </Button>
    );
  };
  const toggle = (name: string, value: boolean, run: () => void) => (
    <Button
      accessibilityLabel={name}
      selected={value}
      onPress={run}
      class={
        "flex-row h-[18.5px] gap-2 items-center hover:opacity-80" + feedback
      }
    >
      <View
        class="rounded-[2px] w-[13px] h-[13px] items-center justify-center border"
        style={{
          backgroundColor: value ? tone().accent : tone().surface,
          borderColor: value ? tone().accent : tone().secondary,
        }}
      >
        {value ? <Glyph name="tick" size={10} color="#fff" /> : null}
      </View>
      <Text class="text-[13px]" style={{ ...serif, color: tone().ink }}>
        {name}
      </Text>
    </Button>
  );
  const options = ["立即", "0.8 秒", "2 秒"];
  const voice = (id: string) => {
    const selected = () => prefs().voice === id;
    const name =
      id === "Tingting"
        ? "婷婷"
        : id === "Sinji"
          ? "粤语"
          : id === "Meijia"
            ? "台湾中文"
            : id === "Samantha"
              ? "英语"
              : id;
    const language =
      id === "Sinji"
        ? "zh-HK"
        : id === "Meijia"
          ? "zh-TW"
          : id === "Samantha"
            ? "en-US"
            : "zh-CN";
    return (
      <Button
        accessibilityLabel={name}
        testID={"readerVoice-" + id}
        selected={selected()}
        onPress={() => r.voice(id)}
        class={
          "flex-row items-center gap-2 px-2.5 rounded-md h-[52.5px] hover:bg-[#a284631a]" +
          feedback
        }
        style={{
          backgroundColor: selected() ? tone().accent + "18" : "transparent",
        }}
      >
        <View class="flex-1 gap-1">
          <Text
            class="text-[13px]"
            style={{ ...serif, color: selected() ? tone().accent : tone().ink }}
          >
            {name}
          </Text>
          <Text
            class="text-[10px]"
            style={{ ...serif, color: tone().secondary }}
          >
            {language} · 本地
          </Text>
        </View>
        {selected() ? (
          <Glyph name="tick" size={15} color={tone().accent} />
        ) : null}
      </Button>
    );
  };
  return (
    <Scroll testID="listenVoiceBody" class="flex-1">
      <View class="px-4 pt-[18px] pb-10">
        <View
          testID="readerEngines"
          class="pt-4 gap-2.5 pb-[17px] border-b"
          style={section()}
        >
          {heading("朗读引擎")}
          <View class="flex-row gap-2">
            {engine(false)}
            {engine(true)}
          </View>
        </View>
        {cloud.enabled() ? (
          <View class="py-4 border-b" style={section()}>
            <ListenProfiles app={app} />
          </View>
        ) : (
          <View
            testID="readerVoices"
            class="pt-4 pb-4 border-b"
            style={section()}
          >
            <View class="flex-row gap-3 items-center h-[18px] mb-2.5">
              {heading("普通话音色")}
              <View class="flex-1" />
              {link(
                r.previewing() ? "停止试听" : "试听",
                () => void r.preview(),
                r.playing(),
              )}
              {link(
                r.refreshing() ? "刷新中" : "刷新",
                () => void r.refreshVoices(),
                r.refreshing(),
              )}
            </View>
            <Scroll
              testID="readerVoiceList"
              style={{
                height: Math.min(
                  260,
                  Math.max(100, windowSize().height * 0.32),
                ),
              }}
            >
              {r.installed().map(voice)}
              {voices.slice(1).map(voice)}
            </Scroll>
          </View>
        )}
        {r.message() && !r.playing() ? (
          <Text class="py-1" style={small()}>
            {r.message()}
          </Text>
        ) : null}
        <View class="pt-4 border-b gap-[11px] pb-[17px]" style={section()}>
          {heading("播放")}
          <Level
            app={app}
            id="speechRate"
            label="语速"
            min={0.5}
            max={2}
            value={
              cloud.enabled() ? cloud.settings().speed : prefs().rate / 180
            }
            change={(v) => r.rate(Math.round(180 * v))}
          />
          <Level
            app={app}
            id="speechVolume"
            label="音量"
            min={0}
            max={1}
            value={cloud.settings().volume}
            change={(volume) => r.adjust({ volume })}
          />
          {toggle("自动播放下一章", r.options().continuous, () =>
            r.configure({ continuous: !r.options().continuous }),
          )}
          {toggle("朗读章节标题", r.options().title, () =>
            r.configure({ title: !r.options().title }),
          )}
          <View class="gap-1.5">
            <Text style={small()}>章节间隔</Text>
            <ListenSelect
              app={app}
              label="章节间隔"
              id="readerGap"
              height={32}
              value={options[intervals.indexOf(r.options().gap)]}
              choices={options}
              run={(v) => r.configure({ gap: intervals[options.indexOf(v)] })}
            />
          </View>
        </View>
        <View class="py-4 gap-3">
          <View class="flex-row items-center justify-between">
            {heading("朗读缓存")}
            {link("清理", cloud.clearCache)}
          </View>
          <Text style={small()}>
            当前缓存 {cloud.count()} 段 · {(cloud.bytes() / 1048576).toFixed(2)}{" "}
            MB
          </Text>
          {!cloud.enabled() ? (
            <Level
              app={app}
              id="speechPitch"
              label="音高"
              min={0.5}
              max={2}
              value={cloud.settings().pitch}
              change={(pitch) => r.adjust({ pitch })}
            />
          ) : null}
        </View>
      </View>
    </Scroll>
  );
}

export function ListenPanel(
  p: ListenProps & {
    tab: Sheet;
    open: (name: Sheet) => void;
    close: () => void;
  },
) {
  const app = p.app,
    r = app.reading,
    b = app.session.b,
    tone = () => colors(app);
  const tab = (name: Sheet) => {
    const selected = () => name === p.tab;
    return (
      <Button
        accessibilityLabel={name + "标签"}
        class={
          "flex-row items-center justify-center gap-2 h-9 flex-1 border rounded-lg hover:opacity-80" +
          feedback
        }
        style={{
          borderColor: selected() ? tone().accent + "45" : "transparent",
          backgroundColor: selected() ? tone().accent + "18" : "transparent",
        }}
        selected={selected()}
        onPress={() => p.open(name)}
      >
        <Glyph
          name={name === "目录" ? "list" : "sliders"}
          color={selected() ? tone().accent : tone().secondary}
          size={16}
        />
        <Text
          style={{
            ...serif,
            fontSize: 16,
            color: selected() ? tone().accent : tone().secondary,
          }}
        >
          {name}
        </Text>
      </Button>
    );
  };
  return (
    <View class="absolute inset-0 items-end">
      <Button
        class="absolute inset-0 bg-[#19161361]"
        accessibilityLabel="收起听书面板"
        onPress={p.close}
      />
      <View
        role="dialog"
        accessibilityLabel="听书设置与目录"
        testID="listenPanel"
        class="flex-1 border-l"
        style={{
          width: Math.min(windowSize().width, 440),
          backgroundColor: tone().paper,
          borderColor: tone().ink + "20",
          boxShadow: "-16px 0px 60px #241f1b38",
        }}
      >
        <View
          testID="listenPanelHead"
          class="h-16 flex-row items-center px-4 gap-3 border-b"
          style={{ borderColor: tone().ink + "1f" }}
        >
          <View testID="listenTabs" class="flex-row flex-1 gap-1">
            {tab("目录")}
            {tab("朗读设置")}
          </View>
          <ListenIcon
            id="listenClose"
            app={app}
            label="关闭"
            name="close"
            size={36}
            symbol={12}
            run={p.close}
          />
        </View>
        {p.tab === "目录" ? (
          <Scroll testID="listenChapterBody" class="flex-1">
            <View class="pt-[18px] px-4 pb-8">
              {!b().chapters.length ? (
                <Text class="text-sm" style={{ color: tone().secondary }}>
                  这本书还没有章节
                </Text>
              ) : null}
              {b().chapters.map((ch, i) => (
                <View>
                  {!i || ch.volume !== b().chapters[i - 1].volume ? (
                    <Text
                      testID={"listenVolume" + i}
                      class="font-bold mb-2"
                      style={{
                        ...serif,
                        fontSize: 12,
                        lineHeight: 16,
                        marginTop: i ? 20 : 0,
                        color: tone().secondary,
                      }}
                    >
                      {ch.volume || "未分卷"}
                    </Text>
                  ) : null}
                  <Button
                    testID={"listenChapter" + i}
                    accessibilityLabel={
                      ch.title + (i === r.chapterIndex() ? "，当前章节" : "")
                    }
                    class={
                      "flex-row items-center gap-3 px-3 h-[42px] rounded-lg hover:bg-[#99836713]" +
                      feedback
                    }
                    style={{
                      backgroundColor:
                        i === r.chapterIndex()
                          ? tone().accent + "18"
                          : "transparent",
                    }}
                    selected={i === r.chapterIndex()}
                    onPress={() => {
                      r.select(i);
                      p.close();
                    }}
                  >
                    <Text
                      class="text-xs w-5"
                      style={{ color: tone().secondary }}
                    >
                      {i + 1}
                    </Text>
                    <Text
                      class="text-sm line-clamp-1 flex-1"
                      style={{
                        ...serif,
                        color:
                          i === r.chapterIndex() ? tone().accent : tone().ink,
                      }}
                    >
                      {ch.title || "未命名章节"}
                    </Text>
                    {i === r.chapterIndex() ? (
                      <Glyph
                        name="volumeHigh"
                        color={tone().accent}
                        size={14}
                      />
                    ) : ch.listened || (ch.body.length && ch.listen === ch.body.length) ? (
                      <Glyph name="tick" size={14} />
                    ) : null}
                  </Button>
                </View>
              ))}
            </View>
          </Scroll>
        ) : (
          <VoiceSettings app={app} />
        )}
      </View>
    </View>
  );
}
