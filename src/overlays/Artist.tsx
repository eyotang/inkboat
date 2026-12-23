import { TopDialog } from "../ui/TopPrompt";
import {
  Image,
  Scroll,
  Text,
  View,
  cleanup,
  effect,
  keymap,
  signal,
  type ScrollRef,
  windowSize,
} from "nsh";
import { Button, Dialog } from "nsh/base";
import { getItemTitle, type ArtistImage } from "../core/artist";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { ArtistForm } from "./ArtistForm";
import { ArtistHistory } from "./ArtistHistory";
import {
  ArtistButton,
  ArtistTab,
  type ArtistProps,
  accent,
  compact,
  divider,
  note,
  serif,
  theme,
  wide,
} from "./ArtistParts";

type Confirmation = {
  title: string;
  detail: string;
  submit: string;
  run: () => void;
};
function Confirm(
  p: ArtistProps & { question: Confirmation; cancel: () => void },
) {
  const app = p.app;
  return (
    <TopDialog
      open
      accessibilityLabel={p.question.title}
      closeOnBackdropPress={false}
      onOpenChange={(e) => {
        if (!e.open) p.cancel();
      }}
      backdropClass="bg-[#00000055]"
      class={"rounded-xl border p-5 gap-4 shadow-lg " + divider}
      style={{
        width: Math.min(410, windowSize().width - 28),
        backgroundColor: theme(app).surface,
      }}
    >
      <View class="flex-row gap-2 items-center">
        <Glyph name="triangleExclamation" color={accent(app)} size={16} />
        <Text
          class="font-bold text-base"
          style={{ ...serif, color: theme(app).ink }}
        >
          {p.question.title}
        </Text>
      </View>
      <Text
        class="text-sm leading-[22px]"
        style={{ ...serif, color: theme(app).secondary }}
      >
        {p.question.detail}
      </Text>
      <View class="flex-row gap-2.5 items-center justify-end flex-wrap">
        <ArtistButton app={app} label="取消" run={p.cancel} />
        <ArtistButton
          app={app}
          id="artist-confirm"
          tone="danger"
          label={p.question.submit}
          run={() => {
            const run = p.question.run;
            p.cancel();
            run();
          }}
        />
      </View>
    </TopDialog>
  );
}

export function Artist(p: ArtistProps) {
  const app = p.app,
    m = app.artist;
  const modelOpen = signal(false),
    zoom = signal(false),
    question = signal<Confirmation | null>(null);
  const creating = () => m.main() === "create";
  const covered = () => app.imageModels.visible() || !!app.remote.pending();
  const canDismiss = () =>
    !app.closing.composing() &&
    !modelOpen() &&
    !covered() &&
    !zoom() &&
    !question();
  const galleryHeight = () => {
    if (!m.total() && m.filter() === "all") return compact() ? 500 : 450;
    if (!wide()) return 820;
    const rows = Math.ceil(m.history().length / 2);
    return rows === 0 ? 516 : Math.min(820, 336 + 210 * rows);
  };
  const height = () => {
    const h = windowSize().height;
    const requested = creating()
      ? wide()
        ? 741 + (m.unsaved() && !m.loading() ? 60 : 0)
        : 1350
      : galleryHeight();
    return Math.min(requested, Math.floor(h * 0.95), h - 24);
  };
  let viewport: ScrollRef | undefined;
  effect(() => {
    m.main();
    m.filter();
    viewport?.scrollTo({ y: 0, animated: false });
  });
  function discard(close: boolean) {
    if (!canDismiss()) return;
    const run = () => (close ? m.close() : m.clearPreview());
    if (!m.unsaved()) return run();
    question.set({
      title: "图片尚未保存",
      detail:
        "当前预览尚未写入历史图库。放弃后将无法找回此图，可先下载图片或重试保存。",
      submit: close ? "放弃并关闭" : "放弃预览",
      run,
    });
  }
  // NSH dismisses the native dialog before onOpenChange. Keep it mounted
  // while the author decides what to do with an unsaved preview.
  effect(() => {
    if (m.unsaved() && canDismiss()) {
      cleanup(
        keymap.bind(
          { escape: () => discard(true) },
          { when: "always", overFocused: true },
        ),
      );
    }
  });
  function remove(item?: ArtistImage) {
    question.set(
      item
        ? {
            title: "删除确认",
            detail:
              "删除后该图片记录不可恢复，确定删除「" +
              getItemTitle(item).slice(0, 48) +
              "」吗？",
            submit: "确认删除",
            run: () => void m.remove(item),
          }
        : {
            title: "清空历史确认",
            detail:
              "清空后本书历史图库中的全部 " +
              m.total() +
              " 条记录都将删除，包括未显示的记录。确定继续吗？",
            submit: "确认清空",
            run: () => void m.remove(),
          },
    );
  }
  const switchTo = (mode: "create" | "history") => {
    if (!app.closing.composing()) m.main.set(mode);
  };
  return (
    <Dialog
      open={m.visible() && !covered()}
      accessibilityLabel="画师"
      animation="fade"
      closeOnEscape={canDismiss() && !m.unsaved()}
      closeOnBackdropPress={canDismiss() && !m.unsaved()}
      onOpenChange={(e) => {
        if (!e.open) discard(true);
      }}
      backdropClass="bg-[#00000066]"
      backdropStyle={{
        backdropFilter: "blur(3px)",
        maskImage: "linear-gradient(#fff, #fff)",
      }}
      class={"m-auto rounded-lg border " + divider}
      style={{
        width: Math.min(980, windowSize().width - 32),
        height: height(),
        backgroundColor: theme(app).surface + (dark() ? "f0" : "d0"),
        boxShadow: "0px 4px 10px #241f1b14",
      }}
    >
      <View class="flex-1" testID="artist-dialog">
        <View
          class={
            "h-[46px] flex-row items-center px-3.5 gap-3 border-b " + divider
          }
        >
          <View
            class="w-1 h-4 rounded-full"
            style={{ backgroundColor: accent(app) }}
          />
          <Text
            class="font-bold flex-1 text-lg"
            style={{ ...serif, letterSpacing: 1.8, color: theme(app).ink }}
          >
            画师
          </Text>
          <Button
            class={
              "items-center justify-center h-6 w-6 rounded-full hover:bg-[#998e7824]" +
              feedback
            }
            accessibilityLabel="关闭弹窗"
            disabled={!canDismiss()}
            onPress={() => discard(true)}
          >
            <Glyph name="close" size={13} color={theme(app).secondary} />
          </Button>
        </View>
        <View
          class={
            "mx-4 pt-[13px] pb-2 pl-0.5 border-b flex-row gap-4 " + divider
          }
        >
          <ArtistTab
            app={app}
            id="create"
            label="创作中心"
            active={creating()}
            disabled={app.closing.composing()}
            run={() => switchTo("create")}
          />
          <ArtistTab
            app={app}
            id="history"
            label="历史图库"
            active={!creating()}
            disabled={app.closing.composing()}
            run={() => switchTo("history")}
          />
        </View>
        <Scroll
          class="flex-1"
          testID="artist-scroll"
          ref={(v) => (viewport = v)}
        >
          <View class="px-4 pt-3 pb-3">
            {creating() ? (
              <ArtistForm
                app={app}
                clear={() => discard(false)}
                zoom={() => zoom.set(true)}
                onModel={(v) => modelOpen.set(v)}
              />
            ) : (
              <ArtistHistory app={app} ask={remove} />
            )}
          </View>
        </Scroll>
        <View
          class={
            "border-t min-h-[63px] gap-2.5 flex-row items-center justify-end px-3.5 py-3 " +
            divider
          }
        >
          <View class="flex-1">
            {m.message() ? (
              <Text
                testID="artist-feedback"
                class={note + " line-clamp-3"}
                style={serif}
              >
                {m.message()}
              </Text>
            ) : null}
          </View>
          {m.generating() ? (
            <ArtistButton
              app={app}
              label="取消生成"
              small={compact()}
              run={m.cancel}
            />
          ) : m.filename() ? (
            <ArtistButton
              app={app}
              label="显示文件"
              small={compact()}
              run={() => void m.reveal()}
            />
          ) : null}
          <ArtistButton
            app={app}
            id="artist-close"
            label="关闭"
            disabled={!canDismiss()}
            run={() => discard(true)}
          />
        </View>
      </View>
      {question() ? (
        <Confirm
          app={app}
          question={question()!}
          cancel={() => question.set(null)}
        />
      ) : null}
      {zoom() && m.preview() ? (
        <Dialog
          open
          accessibilityLabel="查看完整图片"
          animation="fade"
          backdropClass="bg-[#000000ab]"
          class="m-auto rounded-xl gap-3 p-3 shadow-lg"
          style={{
            width: Math.min(1140, windowSize().width - 28),
            height: windowSize().height - 40,
            backgroundColor: theme(app).surface,
          }}
          onOpenChange={(e) => {
            if (!e.open) zoom.set(false);
          }}
        >
          <Image
            testID="artist-full"
            class="flex-1"
            src={m.preview()}
            style={{ objectFit: "contain" }}
          />
          <View class="flex-row justify-end">
            <ArtistButton
              app={app}
              label="返回预览"
              run={() => zoom.set(false)}
            />
          </View>
        </Dialog>
      ) : null}
    </Dialog>
  );
}
