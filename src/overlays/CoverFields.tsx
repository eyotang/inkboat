import { codeOnly } from "../core/modelProfiles";
import { imageTarget, sdCode } from "../core/imageModels";
import { isRemote } from "../core/providers";
import { View, Text, signal } from "nsh";
import { Input, Button, Slider } from "nsh/base";
import { Action, feedback } from "../ui/Action";
import type { ApplicationState } from "../state/application";
import { bookLabel } from "../core/identity";
import { previewCover } from "../core/catalog";
import {
  sizes,
  sizeLabel,
  styles,
  tones,
  fonts,
  colors,
  hex,
} from "../core/cover";

export const heading = "text-sm font-bold text-[#342d26] dark:text-[#fcf4eb]";
export const muted = "text-xs text-[#6d655a] dark:text-[#d7cabb]";
const input =
  "rounded-md border border-[#d8d0c2] bg-[#fffefa] p-2 text-sm text-[#332a21] focus:border-[#9e4939] dark:bg-[#292828] dark:text-[#faf6ed] dark:border-[#60564d]";
type Props = { app: ApplicationState };

function Choice(p: {
  label: string;
  active: boolean;
  run: () => void;
  color?: string;
  id?: string;
}) {
  return (
    <Button
      testID={p.id}
      selected={p.active}
      onPress={p.run}
      class={
        "h-8 flex-row items-center justify-center gap-1.5 rounded-md border px-2.5 " +
        (p.active
          ? "border-[#a44b36] bg-[#f7e6dc] dark:border-[#d3957b] dark:bg-[#5a362a]"
          : "border-[#d9d2c8] bg-[#fffefb] hover:bg-[#f4eee7] dark:border-[#66594f] dark:bg-[#332e29] dark:hover:bg-[#50453b]") +
        feedback
      }
    >
      {p.color ? (
        <View
          class="w-3 h-3 rounded-full border border-[#9a867866]"
          style={{ backgroundColor: p.color }}
        />
      ) : null}
      <Text
        class={
          p.active
            ? "text-[13px] text-[#902d1a] dark:text-[#ffcaaf] font-bold"
            : "text-[13px] text-[#494239] dark:text-[#eee4d7]"
        }
      >
        {p.label}
      </Text>
    </Button>
  );
}

export function Binding(p: Props) {
  const { data } = p.app.session,
    m = p.app.cover;
  const expanded = signal(false);
  const label = () =>
    m.target() ? bookLabel(data(), m.target()!) : "不绑定书籍";
  const info = () => m.target()?.profile;
  return (
    <View class="gap-2">
      <View class="flex-row gap-2 items-center">
        <Text class={heading}>封面绑定</Text>
        <Button
          testID="coverBoundBook"
          onPress={() => expanded.set(!expanded())}
          class={
            "flex-1 flex-row px-2 py-2 rounded-md border border-[#bfae995e] items-center hover:bg-[#9c806512]" +
            feedback
          }
        >
          <Text class={"flex-1 line-clamp-1 " + heading}>{label()}</Text>
          <Text class={muted}>{expanded() ? "收起" : "切换  ⌄"}</Text>
        </Button>
      </View>
      {expanded() ? (
        <View class="gap-1.5">
          <Action
            compact
            label="不绑定书籍"
            selected={!m.target()}
            run={() => {
              m.bind(null);
              expanded.set(false);
            }}
          />
          {data().books.map((book) => (
            <Action
              compact
              label={bookLabel(data(), book)}
              selected={m.target() === book}
              run={() => {
                m.bind(book);
                expanded.set(false);
              }}
            />
          ))}
        </View>
      ) : null}
      {m.target() && info() ? (
        <Text class={"line-clamp-2 " + muted}>
          {[
            info()?.platform,
            info()?.category,
            info()?.tags.join("、"),
            info()?.intro,
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      ) : null}
      {m.target() && previewCover(m.target()!) ? (
        <Action
          compact
          label="使用原封面"
          run={m.useOriginal}
          disabled={m.busy()}
        />
      ) : null}
      {!m.target() ? (
        <Text class={muted}>
          未绑定时可下载图片。绑定作品后可将封面应用到书架。
        </Text>
      ) : null}
    </View>
  );
}
export function GenerationFields(p: Props) {
  const { app } = p,
    m = app.cover;
  const hasBrief = () => !!m.target()?.profile;
  const expanded = signal(false);
  const models = app.imageModels;
  const label = () => codeOnly(m.imageCode()) || "未设置";
  const remote = () => isRemote(m.imageCode());
  function select(code: string) {
    m.change();
    m.override.set(code);
    expanded.set(false);
  }
  return (
    <View class="gap-2">
      <View class="gap-1">
        <View class="flex-row items-center gap-2 flex-wrap">
          <Text class={"flex-1 " + heading}>画面描述</Text>
          {m.undo() !== null ? (
            <Action compact label="撤销修改" run={() => m.update(m.undo()!)} />
          ) : hasBrief() ? (
            <Action compact label="带入资料" run={m.useBrief} />
          ) : null}
          <Action
            compact
            label="AI 润色"
            run={m.offerPolish}
            disabled={!m.prompt().trim() || m.busy()}
          />
        </View>
        <Input
          class={"h-[82px] " + input}
          testID="coverPrompt"
          multiline
          maxLength={200}
          value={m.prompt()}
          placeholder="描述人物、场景、氛围和构图，例如孤城残雪，剑修立于城头，远处星河倒映……"
          onChange={(e) => m.update(e.value)}
        />
        <Text class={"text-right " + muted}>{m.prompt().length}/200</Text>
      </View>
      {m.polishRequest() ? (
        <View class="gap-2 rounded-md border border-[#ad796b75] p-3">
          <Text class={heading}>本机文本模型 · {m.polishRequest()!.model}</Text>
          <Text class={muted}>{m.polishRequest()!.input}</Text>
          <View class="flex-row gap-2">
            <Action compact label="取消" run={m.change} />
            <Action
              compact
              label="确认本机润色"
              run={m.polish}
              tone="primary"
            />
          </View>
        </View>
      ) : null}
      <View class="gap-2">
        <View class="flex-row items-center gap-2">
          <Text class={heading}>图片模型</Text>
          <Button
            testID="cover-image-model"
            disabled={m.busy()}
            class={
              "flex-1 py-1 px-2 border border-[#a38a6440] rounded-md " +
              feedback
            }
            onPress={() => expanded.set(!expanded())}
          >
            <Text class={muted + " line-clamp-1"}>
              {m.override() ? "本次使用" : "跟随默认"} · {label()} ⌄
            </Text>
          </Button>
        </View>
        {expanded() ? (
          <View class="gap-1.5">
            <Action
              compact
              label="跟随默认"
              selected={!m.override()}
              run={() => select("")}
            />
            {models.options().map((item) => (
              <Action
                compact
                testID={"cover-model-" + item.code}
                label={codeOnly(item.code)}
                selected={m.override() === item.code}
                disabled={!item.enabled}
                run={() => select(item.code)}
              />
            ))}
            <Action compact label="修改默认模型" run={models.open} />
          </View>
        ) : null}
        <Text class={heading}>封面尺寸</Text>
        <View class="flex-row flex-wrap gap-1.5">
          {sizes.map((size) => (
            <Choice
              label={sizeLabel(size)}
              active={size === m.size()}
              run={() => {
                m.change();
                m.size.set(size);
              }}
            />
          ))}
        </View>
      </View>
      <View class="gap-2">
        <View class="flex-row items-center gap-2">
          <Text class={heading}>视觉风格</Text>
          <Text class={muted}>可不选</Text>
        </View>
        <View class="flex-row flex-wrap gap-1.5">
          {styles.map((name, i) => (
            <Choice
              id={"coverStyle" + i}
              label={name}
              active={name === m.style()}
              run={() => {
                m.change();
                m.style.set(name);
              }}
            />
          ))}
        </View>
      </View>
      <View class="gap-2">
        <View class="flex-row items-center gap-2">
          <Text class={heading}>色调倾向</Text>
          <Text class={muted}>可不选</Text>
        </View>
        <View class="flex-row flex-wrap gap-1.5">
          <Choice
            id="coverToneAuto"
            label="自动匹配"
            active={styles[0] === m.tone()}
            run={() => {
              m.change();
              m.tone.set(styles[0]);
            }}
          />
          {Object.entries(tones).map(([name, color]) => (
            <Choice
              label={name}
              color={color}
              active={m.tone() === name}
              run={() => {
                m.change();
                m.tone.set(name);
              }}
            />
          ))}
        </View>
      </View>
      <Text class={muted}>
        {remote()
          ? "确认后发送到 " +
            (imageTarget(m.imageCode())?.provider?.name ?? "云端") +
            "。"
          : m.imageCode() === sdCode
            ? "本机 127.0.0.1:7860。"
            : "本机 127.0.0.1:11434。"}
        发送描述、风格、色调、反向词和尺寸。排版限 2
        MB，绑定后原图会加入本书图库。
      </Text>
      <Action
        label={
          m.busy()
            ? "正在处理"
            : remote()
              ? "核对云端封面请求"
              : "确认本机生成封面"
        }
        tone="primary"
        run={() => void m.generate(true)}
        disabled={m.busy()}
      />
    </View>
  );
}

export function LayoutFields(p: Props) {
  const m = p.app.cover,
    l = m.layout,
    update = m.updateLayout;
  const changeDirection = (vertical: boolean) =>
    update({
      vertical,
      titleX: vertical ? 0.64 : 0.5,
      titleY: vertical ? 0.35 : 0.27,
      boxWidth: vertical ? 0.52 : 0.8,
      boxHeight: vertical ? 0.64 : 0.32,
    });
  return (
    <View class="gap-3">
      <View class="flex-row gap-2 items-center">
        <Choice
          label="叠加封面标题"
          active={l().titleEnabled}
          run={() => update({ titleEnabled: !l().titleEnabled })}
        />
        <Choice
          label="叠加作者名"
          active={l().authorEnabled}
          run={() => update({ authorEnabled: !l().authorEnabled })}
        />
      </View>
      {l().titleEnabled ? (
        <View class="gap-1">
          <Text class={heading}>封面标题</Text>
          <Input
            class={"h-16 " + input}
            testID="coverTitle"
            multiline
            maxLength={120}
            value={l().title}
            placeholder="输入封面标题，支持手动换行"
            onChange={(e) => update({ title: e.value })}
          />
          <Text class={muted}>
            可拖动标题框，右下角调整大小。{l().title.length}/120
          </Text>
        </View>
      ) : null}
      {l().authorEnabled ? (
        <View class="gap-1">
          <Text class={heading}>作者名</Text>
          <Input
            class={"h-9 " + input}
            testID="coverAuthor"
            maxLength={30}
            value={l().author}
            placeholder="输入作者名"
            onChange={(e) => update({ author: e.value })}
          />
        </View>
      ) : null}
      {l().titleEnabled ? (
        <View class="gap-2">
          <Text class={heading}>文字方向</Text>
          <View class="flex-row flex-wrap gap-2">
            <Choice
              label="横向排版"
              active={!l().vertical}
              run={() => changeDirection(false)}
            />
            <Choice
              label="竖向排版"
              active={l().vertical}
              run={() => changeDirection(true)}
            />
          </View>
          <View class="flex-row items-center">
            <Text class={"flex-1 " + heading}>标题字号</Text>
            <Text class={muted}>{l().size}</Text>
          </View>
          <Slider
            accessibilityLabel="标题字号"
            trackClass="h-6 justify-center"
            indicatorClass="h-1 rounded-full bg-[#a7835c45]"
            rangeClass="h-1 rounded-full bg-[#9c4835]"
            thumbClass="w-3 h-3 rounded-full bg-[#9c4835]"
            min={26}
            max={90}
            step={1}
            value={l().size}
            onChange={(e) => {
              if (typeof e.value === "number") update({ size: e.value });
            }}
          />
        </View>
      ) : null}
      {l().titleEnabled || l().authorEnabled ? (
        <View class="gap-2">
          <Text class={heading}>字体选择</Text>
          <View class="flex-row flex-wrap gap-1.5">
            {(Object.keys(fonts) as Array<keyof typeof fonts>).map((name) => (
              <Choice
                label={name}
                active={l().font === name}
                run={() => update({ font: name })}
              />
            ))}
          </View>
          <Text class={heading}>文字颜色</Text>
          <View class="flex-row flex-wrap gap-1.5">
            {Object.entries(colors).map(([name, color]) => (
              <Choice
                label={name}
                color={color}
                active={color === hex(l().color)}
                run={() => update({ color })}
              />
            ))}
            <Input
              class={"w-24 h-8 " + input}
              maxLength={7}
              testID="coverColor"
              value={l().color}
              onChange={(e) => update({ color: e.value })}
              onBlur={() => update({ color: hex(l().color) })}
            />
          </View>
          <Text class={heading}>文字效果</Text>
          <View class="flex-row gap-2">
            <Choice
              label="投影"
              active={l().shadow}
              run={() => update({ shadow: !l().shadow })}
            />
            <Choice
              label="描边"
              active={l().stroke}
              run={() => update({ stroke: !l().stroke })}
            />
          </View>
        </View>
      ) : (
        <Text class={muted}>
          标题和作者名由编辑器排版。开启文字层后可调整字体、方向和位置。
        </Text>
      )}
      <Action label="恢复为纯画面" run={m.reset} />
    </View>
  );
}
