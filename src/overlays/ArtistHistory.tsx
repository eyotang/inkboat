import { Image, Text, View, signal, windowSize } from "nsh";
import { Button } from "nsh/base";
import {
  formatTime,
  getItemTitle,
  getStyleLabel,
  sceneLabel,
  type ArtistImage,
} from "../core/artist";
import { feedback } from "../ui/Action";
import {
  type ArtistProps,
  ArtistButton,
  ArtistEmpty,
  ArtistTab,
  compact,
  note,
  panel,
  panelStyle,
  previewBox,
  serif,
  theme,
  wide,
} from "./ArtistParts";

type Props = ArtistProps & { ask: (item?: ArtistImage) => void };
function HistoryCard(p: Props & { item: ArtistImage }) {
  const app = p.app,
    m = app.artist;
  const broken = signal("");
  const valid = () => !!p.item.imageUrl && p.item.imageUrl !== broken();
  const status = () =>
    [formatTime(p.item), sceneLabel(p.item.scene), getStyleLabel(p.item.style)]
      .filter(Boolean)
      .join(" · ");
  return (
    <View class={panel + " gap-3 p-3"} style={panelStyle(app)}>
      <View class={compact() ? "gap-2" : "flex-row gap-3"}>
        <Button
          testID={"artist-preview-" + p.item.id}
          class={previewBox + " rounded-xl" + feedback}
          style={{
            width: compact() ? undefined : wide() ? 160 : 120,
            height: 122,
          }}
          accessibilityLabel={"预览 " + getItemTitle(p.item)}
          disabled={!valid() || m.unsaved()}
          onPress={() => m.show(p.item)}
        >
          {valid() ? (
            <Image
              class="absolute inset-0"
              src={p.item.imageUrl}
              style={{ objectFit: "cover" }}
              onError={() => broken.set(p.item.imageUrl)}
            />
          ) : (
            <Text class={note}>
              {p.item.imageUrl ? "图片已失效" : "暂无图片"}
            </Text>
          )}
        </Button>
        <View class={compact() ? "gap-1.5" : "flex-1 gap-1.5"}>
          <Text
            class="text-base line-clamp-2 font-bold"
            style={{ ...serif, color: theme(app).ink }}
          >
            {getItemTitle(p.item)}
          </Text>
          <Text class={note} style={serif}>
            {status()}
          </Text>
          {p.item.prompt ? (
            <Text class={note + " line-clamp-3"} style={serif}>
              {p.item.prompt}
            </Text>
          ) : null}
          {p.item.status === 0 && p.item.errorMsg ? (
            <Text class="text-xs leading-[17px] line-clamp-2 text-[#a63f32] dark:text-[#ffb8a8]">
              {p.item.errorMsg}
            </Text>
          ) : null}
        </View>
      </View>
      <View class="flex-row justify-end flex-wrap gap-2.5">
        <ArtistButton
          app={app}
          id={"artist-retry-" + p.item.id}
          label={m.regeneratingId() === p.item.id ? "生成中…" : "重新生成"}
          disabled={
            m.generating() ||
            !p.item.prompt.trim() ||
            m.unsaved() ||
            m.loading()
          }
          small={compact()}
          run={() => void m.retry(p.item)}
        />
        <ArtistButton
          app={app}
          id={"artist-download-" + p.item.id}
          label={m.downloading() === p.item.id ? "下载中…" : "下载"}
          disabled={!p.item.imageUrl || m.downloading() !== null}
          small={compact()}
          run={() => void m.download(p.item)}
        />
        <ArtistButton
          app={app}
          id={"artist-remove-" + p.item.id}
          tone="ghost"
          label="删除"
          disabled={m.generating() || m.loading() || m.downloading() !== null}
          small={compact()}
          run={() => p.ask(p.item)}
        />
      </View>
    </View>
  );
}

export function ArtistHistory(p: Props) {
  const app = p.app,
    m = app.artist;
  const narrow = () => windowSize().width < 560;
  const column = () => (Math.min(980, windowSize().width - 32) - 34 - 12) / 2;
  const filtered = () => m.filter() !== "all";
  const empty = () => !m.history().length;
  return (
    <View class="gap-3" testID="artist-gallery">
      <View
        class={
          panel +
          " py-[13px] px-4 gap-3 " +
          (narrow() ? "" : "flex-row items-center")
        }
        style={panelStyle(app)}
      >
        <View class={narrow() ? "gap-0.5" : "flex-1 gap-0.5"}>
          <Text
            class="text-base font-bold"
            style={{ ...serif, color: theme(app).ink }}
          >
            历史图库
          </Text>
          <Text class={note} style={serif}>
            {m.total()
              ? "展示本书生成的图片记录 · 已载入 " +
                m.history().length +
                " / " +
                m.filteredTotal() +
                " 条"
              : "展示当前作品生成的图片记录"}
          </Text>
        </View>
        <View class="flex-row flex-wrap gap-2.5">
          <ArtistButton
            app={app}
            id="artist-export"
            label={m.downloading() === "history" ? "导出中…" : "导出记录"}
            small={compact()}
            disabled={empty() || m.downloading() !== null || m.loading()}
            run={() => void m.exportHistory()}
          />
          <ArtistButton
            app={app}
            id="artist-clear-history"
            label="清空历史"
            tone="ghost"
            small={compact()}
            disabled={
              !m.total() ||
              m.generating() ||
              m.loading() ||
              m.downloading() !== null
            }
            run={() => p.ask()}
          />
        </View>
      </View>
      {m.total() || filtered() ? (
        <View class="gap-1">
          <View class="flex-row gap-2 items-center flex-wrap">
            {(["all", "character", "world", "cover"] as const).map((key) => (
              <ArtistTab
                app={app}
                id={"filter-" + key}
                label={key === "all" ? "全部" : sceneLabel(key)}
                active={m.filter() === key}
                small
                run={() => m.filter.set(key)}
              />
            ))}
          </View>
          <Text class={note}>导出记录仅包含当前已载入的条目。</Text>
        </View>
      ) : null}
      {empty() ? (
        <View
          class={panel + " gap-2 px-4 py-[26px] items-center"}
          style={panelStyle(app)}
        >
          {m.loading() ? (
            <Text class={note}>正在加载历史图库…</Text>
          ) : (
            <>
              <ArtistEmpty
                app={app}
                history
                label={filtered() ? "没有符合条件的图片" : "还没有历史图片"}
                hint={
                  filtered() ? "试试其他类型" : "去创作中心生成第一张作品吧"
                }
              />
              <ArtistButton
                app={app}
                tone="primary"
                label={filtered() ? "查看全部" : "去创作"}
                run={() => {
                  if (filtered()) m.filter.set("all");
                  else m.main.set("create");
                }}
              />
            </>
          )}
        </View>
      ) : (
        <View class={wide() ? "flex-row gap-3 flex-wrap" : "gap-3"}>
          <Each of={m.history()}>
            {(item) => (
              <View style={{ width: wide() ? column() : undefined }}>
                <HistoryCard app={app} item={item()} ask={p.ask} />
              </View>
            )}
          </Each>
        </View>
      )}
      {m.history().length < m.filteredTotal() ? (
        <View class="items-center pt-1.5 pb-0.5">
          <ArtistButton
            app={app}
            id="artist-more"
            label="加载更多"
            disabled={m.loading()}
            run={() => void m.more()}
          />
        </View>
      ) : null}
    </View>
  );
}
