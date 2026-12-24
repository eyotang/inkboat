import { cleanup, computed, signal, Scroll, Text, View } from "nsh";
import { Button, Input, Tooltip } from "nsh/base";
import { codeOnly, interfaceLabel } from "../core/modelProfiles";
import { isRemote } from "../core/providers";
import { themes } from "../core/skin";
import type { ApplicationState } from "../state/application";
import {
  providerConnections,
  refreshProviders,
  refreshConnection,
} from "../state/modelManager";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { interfaceFont } from "../ui/typography";

type Props = {
  app: ApplicationState;
  prefix: string;
  manual: string;
  reset?: () => void;
  anchor: {
    left: number;
    bottom?: number;
    top?: number;
    width: number;
    height: number;
  };
  selected: () => string;
  choose: (code: string) => void;
  refresh: () => Promise<void>;
  refreshing: () => boolean;
};

const row =
  "flex-row items-center gap-1 h-8 rounded-md px-2 hover:bg-[#947d6026]" +
  feedback;
const tool =
  "w-7 h-7 rounded-md items-center justify-center hover:bg-[#947d6026]" +
  feedback;
const font = { fontFamily: interfaceFont, fontSize: 13 };

export function modelRefresh(app: ApplicationState) {
  const refreshing = signal(false);
  const controller = new AbortController();
  cleanup(() => controller.abort());
  async function refresh() {
    if (refreshing()) return;
    if (
      !providerConnections(app).some((code) =>
        app.remote.connectionKey(code, false),
      )
    ) {
      app.toast.show("agentModels", "请先到模型管理保存供应商密钥", "warning");
      return;
    }
    refreshing.set(true);
    try {
      const failed = await refreshProviders(app, controller.signal);
      if (!controller.signal.aborted)
        app.toast.show(
          "agentModels",
          failed
            ? "部分供应商拉取失败，已保留上次的模型列表"
            : "模型列表已刷新",
          failed ? "warning" : "success",
        );
    } finally {
      refreshing.set(false);
    }
  }
  return { refresh, refreshing };
}

export function ModelPicker(p: Props) {
  const { app } = p,
    { models } = app;
  const theme = () => themes[dark() ? "dark" : app.desk.prefs().paperTone];
  const query = signal("");
  const local = signal(false);
  const expanded = signal(false);

  const localRefresh = () => local() || !providerConnections(app).length;
  const busy = () => (localRefresh() ? models.busy() : p.refreshing());
  const refreshLabel = () =>
    localRefresh() ? "刷新本地模型" : "刷新供应商模型";
  const codes = computed(() => [
    ...models.profiles
      .options()
      .filter((r) => r.enabled)
      .map((r) => r.code),
    ...models.rows().filter((code) => !models.profiles.find(code)),
  ]);
  const matches = computed(() => {
    const q = query().trim().toLowerCase();
    return codes().filter(
      (code) =>
        (!local() || !isRemote(code)) &&
        (codeOnly(code) + " " + interfaceLabel(code)).toLowerCase().includes(q),
    );
  });
  const visible = computed(() => {
    const all = matches();
    if (expanded() || query().trim() || all.length <= 6) return all;
    const first = all.slice(0, 6);
    if (all.includes(p.selected()) && !first.includes(p.selected()))
      first[5] = p.selected();
    return first;
  });
  function toggleLocal() {
    local.set(!local());
    query.set("");
    expanded.set(false);
    if (local() && !models.rows().length && !models.busy())
      void refreshConnection(app);
  }
  return (
    <View
      testID={p.prefix + "ModelPicker"}
      class="absolute rounded-lg border shadow-md"
      style={{
        left: p.anchor.left,
        ...(p.anchor.top == null
          ? { bottom: p.anchor.bottom }
          : { top: p.anchor.top }),
        width: p.anchor.width,
        backgroundColor: theme().surface,
        borderColor: theme().inputBorder,
      }}
    >
      <View
        class="flex-row items-center h-10 pl-2 pr-1 gap-1.5 border-b"
        style={{ borderColor: theme().inputBorder }}
      >
        <Glyph name="search" size={12} color={theme().secondary} />
        <Input
          autoFocus
          testID={p.prefix + "ModelSearch"}
          class="flex-1 h-8"
          style={{
            ...font,
            color: theme().ink,
            placeholderColor: theme().secondary,
            backgroundColor: "transparent",
          }}
          placeholder={local() ? "搜索本地…" : "搜索模型…"}
          value={query()}
          onChange={(e) => query.set(e.value)}
        />
        <Button
          class={tool}
          accessibilityLabel={refreshLabel()}
          disabled={busy()}
          tooltip={<Tooltip>{refreshLabel()}</Tooltip>}
          onPress={() =>
            void (localRefresh() ? refreshConnection(app) : p.refresh())
          }
        >
          <Glyph
            name={busy() ? "ellipsis" : "sync"}
            size={12}
            color={theme().secondary}
          />
        </Button>
      </View>
      <Scroll style={{ maxHeight: Math.max(32, p.anchor.height - 78) }}>
        <View class="p-1">
          {visible().map((code) => (
            <Button
              testID={p.prefix + "-option-" + code}
              class={row}
              selected={p.selected() === code}
              tooltip={
                <Tooltip>
                  {codeOnly(code) + " · " + interfaceLabel(code)}
                </Tooltip>
              }
              onPress={() => p.choose(code)}
            >
              <Text
                class="flex-1 line-clamp-1"
                style={{ ...font, color: theme().ink }}
              >
                {codeOnly(code)}
              </Text>
              {p.selected() === code ? (
                <Text style={{ color: theme().secondary, fontSize: 14 }}>
                  ✓
                </Text>
              ) : null}
            </Button>
          ))}
          {!matches().length ? (
            <Text
              class="text-xs px-2 py-2"
              style={{ color: theme().secondary }}
            >
              {busy()
                ? "正在读取…"
                : query().trim()
                  ? "没有匹配的模型"
                  : local()
                    ? "暂无本地模型"
                    : "暂无可用模型"}
            </Text>
          ) : null}
          {matches().length > visible().length ? (
            <Button class={row} onPress={() => expanded.set(true)}>
              <Text class="flex-1" style={{ ...font, color: theme().ink }}>
                更多模型 ({matches().length - visible().length})
              </Text>
              <Glyph name="angleRight" size={11} color={theme().secondary} />
            </Button>
          ) : null}
        </View>
      </Scroll>
      <View
        class="flex-row items-center border-t h-9 px-1"
        style={{ borderColor: theme().inputBorder }}
      >
        <Button class={row + " flex-1"} onPress={toggleLocal}>
          <Glyph
            name={local() ? "angleLeft" : "laptop"}
            size={12}
            color={theme().secondary}
          />
          <Text class="text-xs" style={{ color: theme().secondary }}>
            {local() ? "全部模型" : "本地模型"}
          </Text>
        </Button>
        {p.reset ? (
          <Button
            class={tool}
            accessibilityLabel="恢复默认模型"
            tooltip={<Tooltip>恢复默认模型</Tooltip>}
            onPress={() => p.reset?.()}
          >
            <Glyph name="rotateLeft" size={14} color={theme().secondary} />
          </Button>
        ) : null}
        {p.manual ? (
          <Button
            class={tool}
            accessibilityLabel={p.manual}
            tooltip={<Tooltip>{p.manual}</Tooltip>}
            onPress={() => p.choose("")}
          >
            <Glyph
              name={p.manual === "改用当前通用模型" ? "rotateLeft" : "keyboard"}
              size={14}
              color={theme().secondary}
            />
          </Button>
        ) : null}
      </View>
    </View>
  );
}
