import {noteInput} from "../core/sparkDrop";
import { interfaceFont } from "../ui/typography";
import { View, Text } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";
import { bookLabel } from "../core/identity";
export function HomeNote(p: { app: ApplicationState }) {
  const app = p.app,
    { b, data } = app.session;
  const recent = () =>
    b()
      .cards.filter((c) => c.kind === "灵感" && !c.removed && !c.syncJot)
      .slice(-3)
      .reverse();
  function open() {
    if (app.palette.visible()) app.palette.toggle();
    app.cards.show("灵感");
  }
  return (
    <View class="gap-2">
      <View class="flex-row items-center gap-2">
        <Text class="flex-1 text-base font-bold text-[#25221c] dark:text-[#faf7ef]">
          {"记在《" + bookLabel(data(), b()) + "》"}
        </Text>
        <Action label="查看本书灵感" run={open} />
      </View>
      <Input
        testID="homeNote"
        accessibilityLabel="本书速记"
        multiline
        autoFocus
        class="grow rounded-xl px-4 py-3 border border-[#cbc6bf] dark:border-[#625d54] bg-[#9678570f] text-[#27251f] dark:text-[#faf7ef]"
        style={{
          height: 195,
          fontFamily: interfaceFont,
          fontSize: 15,
        }}
        placeholder="点击记录灵感… 用 #标签 归类"
        value={b().jot}
        onChange={(e) => noteInput(b().jot,e.value,app.desk.jot,text=>app.toast.show("sparkDrop",text,"warning"))}
      />
      <View class="flex-row gap-2 items-center">
        <Text class="flex-1 text-xs text-[#696356] dark:text-[#c8d6d3]">
          {app.cards.synced()
            ? "正在同步本书灵感卡，收录后停止同步"
            : "草稿随本书保存"}
        </Text>
        {b().jot.trim() ? (
          <Action label="存为灵感卡" run={app.cards.saveNote} />
        ) : null}
      </View>
      {recent().map((card) => (
        <View class="flex-row items-center gap-2">
          <Action
            label={card.title || "未命名灵感"}
            run={() => {
              if (!b().cards.includes(card) || card.removed) return;
              open();
              app.cards.selected.set(card);
            }}
          />
          {card.tag ? (
            <Text class="text-xs text-[#35645d] dark:text-[#a8d7ca]">
              {"#" + card.tag}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}
