import { BookSearch } from "./BookSearch";
import { GlobalSearch } from "./GlobalSearch";
import { Inspiration } from "./Inspiration";
import { PromptScenes } from "./PromptScenes";
import { chooseSearchResult } from "../state/commands";
import { HomeNote } from "./HomeNote";
import { MyBooks } from "./MyBooks";
import { Updates, Bot } from "../settings/Offline";
import { Feedback } from "./Feedback";

import { View, Text, Scroll, type ScrollRef, cleanup, keymap } from "nsh";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
import { Charts } from "./Charts";
import { BackupSettings } from "../settings/BackupSettings";
import { StudyPage } from "./StudyPage";
import { Studio } from "./Studio";
const layer = "absolute inset-0 bg-[#fcfbf7] dark:bg-[#122526] px-6 py-5 gap-2";
function Heading(p: { title: string; close: () => void }) {
  return (
    <View class="flex-row items-center gap-3 border-b border-[#e8e4db] dark:border-[#355051] pb-3 mb-3">
      <Text class="text-xl font-bold flex-1 text-[#302d26] dark:text-white">
        {p.title}
      </Text>
      <Action label="关闭搜索" run={p.close} />
    </View>
  );
}
export function SearchLayer(p: { app: ApplicationState }) {
  const close = p.app.palette.toggleSearch;
  cleanup(
    keymap.bind({ escape: close }, { when: "always", overFocused: true }),
  );
  return <Results app={p.app} />;
}
export function Palette(p: { app: ApplicationState }) {
  let detailScroll: ScrollRef | undefined;
  const app = p.app;
  const m = app.palette;
  cleanup(
    keymap.bind(
      { escape: () => (m.stacked() ? m.toggleSearch() : m.toggle()) },
      { when: "always", overFocused: true },
    ),
  );
  return (
    <View
      class={m.fromHome() ? "flex-1" : !m.detail() ? "absolute inset-0" : layer}
    >
      {!m.fromHome() && !!m.detail() ? (
        <Heading title={m.detail()} close={m.toggle} />
      ) : null}
      {m.detail() === "我的作品" ? (
        <MyBooks app={app} />
      ) : m.detail() ? (
        <Scroll class="flex-1" testID="paletteDetailScroll" ref={(v) => { detailScroll = v; }}>
          {m.detail() === "灵感素材" ? (
            <Inspiration app={app} />
          ) : m.detail() === "灵感速记" ? (
            <HomeNote app={app} />
          ) : m.detail() === "检查更新" ? (
            <Updates app={app} />
          ) : m.detail() === "微信机器人" ? (
            <Bot app={app} />
          ) : m.detail() === "问题反馈" ? (
            <Feedback app={app} />
          ) : m.detail() === "码字统计" ? (
            <BackupSettings app={app} statisticsOnly />
          ) : m.detail() === "榜单风向" ? (
            <Charts app={app} />
          ) : m.detail() === "书籍检索" ? (
            <BookSearch app={app} />
          ) : m.detail() === "竞品拆书" ? (
            <StudyPage app={app} resetSourceScroll={() => detailScroll?.scrollTo({ y: 0, animated: false })} />
          ) : m.detail() === "提示词管理" ? (
            <PromptScenes app={app} />
          ) : (
            <Studio app={app} />
          )}
        </Scroll>
      ) : (
        <Results app={app} />
      )}
    </View>
  );
}
function Results(p: { app: ApplicationState }) {
  const app = p.app,
    m = app.palette;
  const choose = (i: number) => chooseSearchResult(app, i);
  const reveal: (() => void)[] = [];
  function move(step: number) {
    m.move(step);
    reveal[m.cursor()]?.();
  }
  cleanup(
    keymap.bind(
      {
        down: () => move(1),
        up: () => move(-1),
        enter: () => choose(m.cursor()),
      },
      { when: "always", overFocused: true },
    ),
  );
  return <GlobalSearch app={app} choose={choose} reveal={reveal} />;
}
