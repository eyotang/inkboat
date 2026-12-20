import { PromptScenes } from "./PromptScenes";
import { launch } from "./launch";
import { HomeNote } from "./HomeNote";
import { MyBooks } from "./MyBooks";
import { Updates, Bot } from "../settings/Offline";
import { RescueCopy } from "./RescueCopy";

import { signal, View, Text, Scroll, cleanup, keymap } from "nsh";
import { Input } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
import { Charts } from "./Charts";
import { BackupSettings } from "../settings/BackupSettings";
import { StudyPage } from "./StudyPage";
import { Studio } from "./Studio";
export function Palette(p: { app: ApplicationState }) {
  const app = p.app;
  const m = app.palette,
    nav = app.navigation;
  function choose(i: number) {
    if (m.detail()) return;
    const row = m.results()[i];
    if (!row) return;
    if (row.id) {
      const index = app.session
        .data()
        .books.findIndex((b) => b.localBookId === row.id);
      if (index < 0) return;
      nav.typesetting.set(null);
      app.manuscript.selectBook(index);
      m.toggle();
    } else if (row.feature) launch(app, row.feature);
  }
  cleanup(
    keymap.bind({ escape: m.toggle }, { when: "always", overFocused: true }),
  );
  return (
    <View class="absolute inset-0 bg-[#fcfbf7] dark:bg-[#122526] px-6 py-5 gap-2">
      <View class="flex-row items-center gap-3 border-b border-[#e8e4db] dark:border-[#355051] pb-3 mb-3">
        <Text class="text-xl font-bold flex-1 text-[#302d26] dark:text-white">{m.detail() || "全局搜索"}</Text>
        <Action label={m.fromHome() ? "返回首页" : "关闭搜索"} run={m.toggle} />
      </View>
      {m.detail() ? (
        <Scroll class="flex-1">
          {m.detail() === "我的作品" ? (
            <MyBooks app={app} />
          ) : m.detail() === "灵感速记" ? (
            <HomeNote app={app} />
          ) : m.detail() === "检查更新" ? (
            <Updates />
          ) : m.detail() === "微信机器人" ? (
            <Bot app={app} />
          ) : m.detail() === "问题反馈" ? (
            <Feedback />
          ) : m.detail() === "码字统计" ? (
            <BackupSettings app={app} />
          ) : m.detail() === "榜单风向" ? (
            <Charts app={app} />
          ) : m.detail() === "竞品拆书" ? (
            <StudyPage app={app} />
          ) : m.detail() === "提示词管理" ? (
            <PromptScenes app={app} />
          ) : (
            <Studio app={app} />
          )}
        </Scroll>
      ) : (
        <Results app={app} choose={choose} />
      )}
    </View>
  );
}
function Results(p: { app: ApplicationState; choose: (i: number) => void }) {
  const m = p.app.palette,
    choose = p.choose;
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
  return (
    <View class="flex-1 gap-2">
      <Input
        autoFocus
        class="h-10 bg-white dark:bg-[#20393a] dark:text-white px-2"
        testID="globalQuery"
        placeholder="搜索作品或功能"
        value={m.text()}
        onChange={(e) => m.search(e.value)}
      />
      <Scroll class="flex-1">
        {m.results().map((row, i) => (
          <View
            ref={(ref) => {
              reveal[i] = () =>
                ref.reveal({ vertical: "nearest", animated: false });
            }}
          >
            <Action
              label={
                (i === m.cursor() ? "› " : "") +
                (row.id
                  ? "作品 · " + row.title + " #" + row.id
                  : "功能 · " + row.title)
              }
              run={() => choose(i)}
            />
          </View>
        ))}
        {!m.results().length ? (
          <Text class="dark:text-white">没有匹配的作品或功能</Text>
        ) : null}
      </Scroll>
    </View>
  );
}

function Feedback() {
  const text = signal("");
  return (
    <View class="gap-3">
      <Text class="dark:text-white">
        反馈草稿仅在本页保留，请勿填写密钥或稿件。关闭即清空，不会发送。
      </Text>
      <Input
        testID="feedback"
        multiline
        class="h-32 dark:text-white"
        placeholder="现象、复现步骤和期待结果"
        value={text()}
        onChange={(e) => text.set(e.value)}
      />
      <RescueCopy label="展开反馈草稿" raw={text} />
    </View>
  );
}
