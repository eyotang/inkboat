import { Text, View, windowSize } from "nsh";
import { typingEffects } from "../core/library";
import { typingSounds } from "../core/typingSound";
import { baselines } from "../core/typewriter";
import {
  CenterCard,
  CenterSwitch,
  centerSerif,
  CenterOption,
  centerColors,
  type CenterProps,
} from "./CenterParts";

const effects = ["none", "splash", "ripple", "cheer"] as const;
const challenge = [
  [0, "关闭"],
  [10, "10 秒"],
  [20, "20 秒"],
  [60, "1 分钟"],
] as const;

export function CenterWriting(p: CenterProps) {
  const { app, draft } = p,
    value = draft.value,
    position = app.paper.position;
  const colors = () => centerColors(app);
  const narrow = () => windowSize().width <= 820 || p.width() < 624;
  const width = () => (narrow() ? p.width() : (p.width() - 18) / 2);
  const optionWidth = (max = 4) => {
    const room = width() - 42;
    const columns = narrow() || room < 288 ? 2 : max;
    return (room - 10 * (columns - 1)) / columns;
  };
  const label = (title: string) => (
    <Text
      class="font-bold text-[13px] leading-[18px] mb-[9px]"
      style={{ ...centerSerif, color: colors().ink }}
    >
      {title}
    </Text>
  );
  const note = (message: string) => (
    <Text
      class="mt-2.5 text-xs leading-[18px]"
      style={{ ...centerSerif, color: colors().muted }}
    >
      {message}
    </Text>
  );
  const effect = (
    name: (typeof typingEffects)[number]["value"],
    width?: number,
  ) => (
    <CenterOption
      label={typingEffects.find((e) => e.value === name)!.label}
      testID={"settings-effect-" + name}
      active={value().typingEffect === name}
      run={() => draft.change({ typingEffect: name })}
      width={width}
    />
  );
  return (
    <View class="flex-row flex-wrap gap-[18px]">
      <CenterCard
        title="输入反馈"
        icon="keyboard"
        testID="settings-feedback"
        width={width()}
        minHeight={226}
      >
        <View class="mt-4">
          {label("打字提示音")}
          <View class="flex-row flex-wrap gap-2.5">
            {typingSounds.map(({ label, tone, value: code }) => (
              <CenterOption
                label={label}
                testID={"settings-tone-" + code}
                active={value().tone === tone}
                width={optionWidth()}
                run={() => draft.change({ tone })}
              />
            ))}
          </View>
        </View>
        <View class="mt-4">
          {label("视觉反馈")}
          <View class="flex-row flex-wrap gap-2.5">
            {effects.map((v) => effect(v, optionWidth()))}
          </View>
        </View>
        {app.appearance.message() ? note(app.appearance.message()) : null}
      </CenterCard>
      <CenterCard
        title="自爆挑战"
        icon="bomb"
        width={width()}
        minHeight={226}
        testID="settings-challenge"
      >
        <View class="mt-4">
          {label("停止打字倒计时")}
          <View class="flex-row flex-wrap gap-2.5">
            {challenge.map(([seconds, label]) => (
              <CenterOption
                label={label}
                testID={"settings-challenge-" + seconds}
                width={optionWidth()}
                active={value().challenge === seconds}
                run={() => draft.change({ challenge: seconds })}
              />
            ))}
          </View>
          {note(
            "开启后停止打字超过设定时长会触发警告倒计时，督促持续码字，适合冲字数时使用。",
          )}
        </View>
      </CenterCard>
      <CenterCard
        title="写作辅助"
        icon="wand"
        width={width()}
        minHeight={226}
        testID="settings-assist"
      >
        <CenterSwitch
          label="角色设定高亮"
          hint="正文中高亮角色名与代称"
          testID="settings-entities"
          on={value().entityHighlightEnabled}
          run={() =>
            draft.change({
              entityHighlightEnabled: !value().entityHighlightEnabled,
            })
          }
        />
        <CenterSwitch
          label="快捷润色工具条"
          hint="选中正文后显示 AI 润色浮动工具条"
          testID="settings-polish"
          on={value().quickPolish}
          run={() => draft.change({ quickPolish: !value().quickPolish })}
        />
        <CenterSwitch
          label="回到上次编辑位置"
          hint="进入作品时自动打开上次编辑的章节，并恢复光标与滚动位置"
          testID="restoreWritingPosition"
          on={value().restoreWritingPosition}
          disabled={!position.ready()}
          run={() =>
            draft.change({
              restoreWritingPosition: !value().restoreWritingPosition,
            })
          }
        />
        {position.warning() ? note(position.warning()) : null}
      </CenterCard>
      <CenterCard
        title="字数统计"
        icon="alignLeft"
        width={width()}
        minHeight={226}
      >
        {label("默认统计口径")}
        <View class="flex-row gap-2.5">
          {(["all", "text"] as const).map((mode) => (
            <CenterOption
              label={mode === "all" ? "含标点" : "不含标点"}
              testID={"settings-count-" + mode}
              active={value().wordCountMode === mode}
              width={optionWidth(2)}
              run={() => draft.change({ wordCountMode: mode })}
            />
          ))}
        </View>
        {note(
          "两种口径均忽略空格与换行；不含标点时仅计汉字、字母和数字。悬浮编辑器底部字数可查看两种结果。",
        )}
        {note(
          "章节目录、书架与码字统计同步使用此口径。旧码字记录没有不含标点数据时显示「—」。",
        )}
      </CenterCard>
      <View class="mt-6">
        <CenterCard title="打字机模式" icon="keyboard" width={p.width()}>
          <View class="mt-4">
            {label("输入时将光标保持在指定高度，章末留白")}
            <View class="flex-row gap-2.5 flex-wrap">
              {baselines.map((typewriter) => (
                <CenterOption
                  label={typewriter ? typewriter + "%" : "关闭打字机"}
                  testID={"settings-baseline-" + typewriter}
                  active={value().typewriter === typewriter}
                  run={() => draft.change({ typewriter })}
                  width={90}
                />
              ))}
            </View>
          </View>
          <View class="mt-4">
            {label("更多视觉反馈与倒计时")}
            <View class="flex-row gap-2.5 flex-wrap">
              {effect("mist", 90)}
              {effect("fire", 90)}
              <CenterOption
                label="5 分钟"
                testID="settings-challenge-300"
                active={value().challenge === 300}
                run={() => draft.change({ challenge: 300 })}
                width={90}
              />
            </View>
          </View>
        </CenterCard>
      </View>
    </View>
  );
}
