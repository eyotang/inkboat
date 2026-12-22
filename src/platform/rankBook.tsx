import {
  Text,
  View,
  WebView,
  signal,
  type WebViewNavigation,
  type WebViewRef,
} from "nsh";
import { Button } from "nsh/base";
import { Window, currentWindow } from "nsh/desktop";
import {
  bookWindowSize,
  bookWindowTitle,
  type RankBookTarget,
} from "../core/rankBook";

function BookPage(p: { target: RankBookTarget }) {
  const win = currentWindow();
  const failed = signal(false);
  let web: WebViewRef | undefined;
  function title(e: WebViewNavigation) {
    if (e.title.trim()) win.set({ title: bookWindowTitle(e.title) });
  }
  return (
    <View class="flex-1 bg-white">
      {failed() ? (
        <View class="gap-2 p-4 items-center">
          <Text class="text-base font-bold text-[#433b31]">作品页加载失败</Text>
          <Text class="text-sm text-[#6d6054]">{p.target.url}</Text>
          <Button
            testID="rankBookRetry"
            class="px-4 py-2 rounded-lg bg-[#883628]"
            onPress={() => {
              failed.set(false);
              web?.load({ src: p.target.url });
            }}
          >
            <Text class="text-white">重新加载</Text>
          </Button>
        </View>
      ) : null}
      <WebView
        class="flex-1"
        testID="rankBookWeb"
        ref={(v) => {
          web = v;
        }}
        src={p.target.url}
        incognito
        allowNavigation={p.target.hosts}
        desktop={{ allowsBackForwardNavigationGestures: true }}
        onLoadStart={() => failed.set(false)}
        onLoad={title}
        onNavigationStateChange={title}
        onError={() => failed.set(true)}
      />
    </View>
  );
}
export function openRankBook(target: RankBookTarget) {
  Window.open(() => <BookPage target={target} />, {
    id: target.key,
    title: target.title,
    parent: "main",
    ...bookWindowSize,
    resizable: true,
    closeOnEscape: false,
    defaultPosition: "center",
  }).focus();
}
