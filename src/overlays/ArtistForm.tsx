import { Image, Text, View, signal, windowSize } from "nsh";
import { Button, Input } from "nsh/base";
import { styleOptions } from "../core/artist";
import { feedback } from "../ui/Action";
import { ArtistModel } from "./ArtistModel";
import {
  type ArtistProps,
  ArtistButton,
  ArtistEmpty,
  ArtistHeading,
  ArtistTab,
  accent,
  compact,
  divider,
  note,
  panel,
  panelStyle,
  previewBox,
  serif,
  theme,
  wide,
} from "./ArtistParts";

function Description(
  p: ArtistProps & {
    label: string;
    placeholder: string;
    id: string;
    line?: boolean;
    value: string;
    change: (v: string) => void;
  },
) {
  return (
    <View class="gap-1.5">
      <Text class={note + " h-[17px]"} style={serif}>
        {p.label}
      </Text>
      <Input
        testID={"artist-" + p.id}
        class={
          "px-3 text-sm rounded-md border focus:border-[#843d32] dark:focus:border-[#ffb79c] bg-[#fffefa] dark:bg-[#221f1b] border-[#b8b1a7e6] dark:border-[#6b625a] " +
          (p.line ? "h-9" : "h-20 py-2 leading-[22px]")
        }
        style={{
          ...serif,
          color: theme(p.app).ink,
          placeholderColor: theme(p.app).secondary,
        }}
        placeholder={p.placeholder}
        multiline={!p.line}
        value={p.value}
        onChange={(e) => p.change(e.value)}
        onCompositionChange={(e) => p.app.closing.composing.set(e.composing)}
      />
    </View>
  );
}

function StyleChoices(p: ArtistProps) {
  const app = p.app,
    m = app.artist;
  const vertical = () => windowSize().width < 390;
  return (
    <View class="gap-1.5">
      <Text class={note + " h-[17px]"} style={serif}>
        选择风格
      </Text>
      <View class="gap-2.5">
        {[0, 2].map((start) => (
          <View class={vertical() ? "gap-2.5" : "flex-row gap-2.5"}>
            {styleOptions.slice(start, start + 2).map((opt) => (
              <Button
                testID={"artist-style-" + opt.value}
                selected={m.style() === opt.value}
                class={
                  "rounded-[14px] border px-3 pt-3 pb-2.5 gap-1.5 hover:bg-[#98806b0c] " +
                  (vertical() ? "" : "flex-1 ") +
                  (m.style() === opt.value ? "" : divider) +
                  feedback
                }
                style={{
                  borderColor:
                    m.style() === opt.value ? accent(app) : undefined,
                }}
                disabled={app.closing.composing()}
                onPress={() => m.style.set(opt.value)}
              >
                <Text
                  class="text-[13px] font-bold leading-[18px]"
                  style={{ color: theme(app).ink }}
                >
                  {opt.label}
                </Text>
                <Text class={note}>{opt.desc}</Text>
              </Button>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

function Form(p: ArtistProps & { onModel: (open: boolean) => void }) {
  const app = p.app,
    m = app.artist,
    composing = app.closing.composing;
  const character = () => m.scene() === "character";
  return (
    <View
      testID="artist-form"
      class={panel + " p-4 pb-3"}
      style={{ ...panelStyle(app), minHeight: wide() ? 498 : undefined }}
    >
      <ArtistHeading app={app} label={character() ? "角色立绘" : "创世神"} />
      <ArtistModel app={app} onOpen={p.onModel} />
      {character() ? (
        <View class="gap-[11px]">
          <Description
            app={app}
            id="name"
            label="角色名（可选）"
            line
            placeholder="例如：林清禾"
            value={m.name()}
            change={(v) => m.name.set(v)}
          />
          <Description
            app={app}
            id="prompt"
            label="人设描述"
            placeholder="外貌、服饰、气质、时代背景、动作、镜头等"
            value={m.prompt()}
            change={(v) => m.prompt.set(v)}
          />
          <Description
            app={app}
            id="negative"
            label="不希望出现（可选）"
            placeholder="例如：低清晰度、畸形手、文字水印等"
            value={m.negative()}
            change={(v) => m.negative.set(v)}
          />
        </View>
      ) : (
        <View class="gap-3">
          <Description
            app={app}
            id="prompt"
            label="文字描述"
            placeholder="例如：两大陆之间由群岛相连，北部雪山，南部沙漠，主城靠海..."
            value={m.world()}
            change={(v) => m.world.set(v)}
          />
          <StyleChoices app={app} />
        </View>
      )}
      <View class="mt-3 flex-row flex-wrap justify-end gap-2.5">
        <ArtistButton
          app={app}
          id="artist-example"
          label="示例"
          disabled={m.generating() || composing()}
          run={() => m.example()}
        />
        <ArtistButton
          app={app}
          id="artist-generate"
          tone="primary"
          label={m.generating() ? "生成中…" : "立即生成"}
          disabled={
            m.generating() ||
            composing() ||
            m.unsaved() ||
            !(character() ? m.prompt() : m.world()).trim()
          }
          run={() => void m.generate()}
        />
      </View>
      <Text class={note + " mt-2.5"} style={serif}>
        生成后会自动保存到历史图库。
      </Text>
    </View>
  );
}

function Preview(p: ArtistProps & { clear: () => void; zoom: () => void }) {
  const app = p.app,
    m = app.artist;
  const broken = signal("");
  const invalid = () => !!m.preview() && broken() === m.preview();
  return (
    <View
      testID="artist-results"
      class={panel + " p-4 pb-2.5"}
      style={{ ...panelStyle(app), minHeight: wide() ? 498 : undefined }}
    >
      <ArtistHeading app={app} label="预览" preview />
      <View
        testID="artist-preview"
        class={previewBox + " rounded-[14px]"}
        style={{ height: compact() ? 248 : 320 }}
      >
        {m.preview() && !invalid() ? (
          <Button
            testID="artist-zoom"
            class="absolute inset-0"
            accessibilityLabel="查看完整图片"
            onPress={p.zoom}
          >
            <Image
              testID="artist-image"
              class="absolute inset-0"
              src={m.preview()}
              style={{ objectFit: "cover" }}
              onError={() => broken.set(m.preview())}
            />
          </Button>
        ) : (
          <ArtistEmpty
            app={app}
            label={
              invalid()
                ? "图片加载失败"
                : m.generating()
                  ? "正在生成…"
                  : "暂无预览"
            }
            hint={
              invalid()
                ? "图片可能已过期，请重新生成"
                : m.generating()
                  ? "图片生成后会自动显示"
                  : wide()
                    ? "在左侧填写描述后生成"
                    : "在上方填写描述后生成"
            }
          />
        )}
      </View>
      <View class="mt-3 flex-row flex-wrap justify-end gap-2.5">
        <ArtistButton
          app={app}
          id="artist-download"
          label={m.downloading() === "preview" ? "下载中…" : "下载图片"}
          disabled={!m.preview() || m.downloading() !== null}
          run={() => void m.download()}
        />
        <ArtistButton
          app={app}
          id="artist-clear"
          tone="ghost"
          label="清空预览"
          disabled={!m.preview() || m.downloading() === "preview"}
          run={p.clear}
        />
      </View>
      {m.unsaved() && !m.loading() ? (
        <View class="flex-row flex-wrap items-center gap-2 mt-2">
          <Text class={"flex-1 " + note}>
            此图尚未保存到历史图库，请下载或重试。
          </Text>
          <ArtistButton
            app={app}
            label="重试保存"
            small
            disabled={m.loading()}
            run={() => void m.retrySave()}
          />
        </View>
      ) : null}
      <View class={"mt-3 border-t pt-3 flex-row items-center gap-3 " + divider}>
        <View class="flex-1 gap-0.5">
          <Text
            class="font-bold text-base"
            style={{ ...serif, color: theme(app).ink }}
          >
            历史图库
          </Text>
          <Text class={note} style={serif}>
            已保存 {m.total()} 张
          </Text>
        </View>
        <ArtistButton
          app={app}
          id="artist-open-history"
          label="打开"
          tone="accent"
          disabled={app.closing.composing()}
          run={() => m.main.set("history")}
        />
      </View>
    </View>
  );
}

export function ArtistForm(
  p: ArtistProps & {
    clear: () => void;
    zoom: () => void;
    onModel: (open: boolean) => void;
  },
) {
  const app = p.app,
    m = app.artist;
  return (
    <View class="gap-3">
      <View class="mt-1.5 pl-0.5 flex-row gap-3">
        <ArtistTab
          app={app}
          id="character"
          label="角色立绘"
          small
          active={m.scene() === "character"}
          disabled={app.closing.composing()}
          run={() => m.scene.set("character")}
        />
        <ArtistTab
          app={app}
          id="world"
          label="创世神"
          small
          active={m.scene() === "world"}
          disabled={app.closing.composing()}
          run={() => m.scene.set("world")}
        />
      </View>
      <View class={wide() ? "flex-row gap-3" : "gap-3"}>
        <View
          style={{
            width: wide()
              ? (Math.min(980, windowSize().width - 32) - 46) * 0.6
              : undefined,
          }}
        >
          <Form app={app} onModel={p.onModel} />
        </View>
        <View class={wide() ? "flex-1" : ""}>
          <Preview app={app} clear={p.clear} zoom={p.zoom} />
        </View>
      </View>
    </View>
  );
}
