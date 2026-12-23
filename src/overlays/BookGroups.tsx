import { ToastHost } from "./ToastHost";
import { interfaceFont } from "../ui/typography";
import { TopDialog } from "../ui/TopPrompt";
import { Button, Input, Select } from "nsh/base";
import { View, Text, Scroll, signal, windowSize, keymap, cleanup } from "nsh";
import type { ApplicationState } from "../state/application";
import { groupName } from "../core/catalog";
import { bookLabel } from "../core/identity";
import { themes } from "../core/skin";
import { dark, feedback } from "../ui/Action";
import { BookIcon, bookShadow, inkSheen, type BookIconName } from "./BookArt";
import { BookRecycle, type DeletedBook } from "./BookRecycle";

type Book = ReturnType<ApplicationState["session"]["b"]>;
export type BookDialog =
  | "新建分组"
  | "管理分组"
  | "回收站"
  | "移动分组"
  | "删除作品";

const serif = { fontFamily: interfaceFont };
const panelLine = "border-[#998e7840]";
const field =
  "rounded border border-[#bfb6ab] dark:border-[#766958] bg-[#fffefa] dark:bg-[#292722] focus:border-[#a63324] dark:focus:border-[#ffc4aa]";

export function BookGroups(p: {
  app: ApplicationState;
  mode: BookDialog;
  item: Book;
  close: (old?: string, next?: string) => void;
}) {
  const catalog = p.app.catalog,
    data = p.app.session.data;
  const mode = signal<BookDialog | "重命名分组" | "删除分组">(p.mode);
  const old = signal(""),
    value = signal(""),
    expanded = signal(false),
    error = signal("");
  const destination = signal(groupName(p.item));
  const removal = signal<DeletedBook | null>(null);
  const theme = () => themes[dark() ? "dark" : p.app.desk.prefs().paperTone];
  const accent = () => (dark() ? "#ffc1aa" : theme().accent);
  const danger = () => (dark() ? "#ffbda6" : "#9d3120");
  const label = (book: Book) => bookLabel(data(), book);
  const width = () =>
    mode() === "管理分组" ? 560 : mode() === "回收站" && !removal() ? 800 : 420;
  function cancel() {
    if (removal()) removal.set(null);
    else if (expanded()) expanded.set(false);
    else if (mode() === "删除分组") mode.set("管理分组");
    else p.close();
  }
  cleanup(
    keymap.bind({ escape: cancel }, { when: "always", overFocused: true }),
  );
  function save() {
    const name = value().trim();
    if (!name) return error.set("分组名称不能为空");
    if (name === old()) return p.close();
    if (!catalog.renameGroup(old(), name)) {
      error.set("请输入未使用的分组名称，最长 40 字符");
      return;
    }
    p.close(old(), name);
  }
  function submit() {
    switch (mode()) {
      case "管理分组":
        old.set("");
        value.set("");
        mode.set("新建分组");
        break;
      case "删除分组":
        catalog.dropGroup(old());
        p.close(old());
        break;
      case "删除作品":
        catalog.recycleBook(p.item);
        p.close();
        break;
      case "移动分组":
        catalog.moveGroup(p.item, destination());
        p.close();
        break;
      default:
        save();
    }
  }
  const action = () =>
    ({
      新建分组: "创建",
      重命名分组: "保存",
      管理分组: "新建分组",
      删除分组: "确认删除分组",
      删除作品: "确认删除作品",
      移动分组: "确认移动",
      回收站: "",
    })[mode()];
  const groupAction = (label: string, icon: BookIconName, run: () => void) => (
    <Button
      class={
        "flex-row items-center gap-1.5 px-2 py-1.5 rounded hover:bg-[#998e7820]" +
        feedback
      }
      onPress={run}
    >
      <BookIcon
        icon={icon}
        size={12}
        color={icon === "trash" ? danger() : theme().secondary}
      />
      <Text
        class="text-[13px]"
        style={{
          ...serif,
          color: icon === "trash" ? danger() : theme().secondary,
        }}
      >
        {label}
      </Text>
    </Button>
  );
  const groupItems = () => ["", ...catalog.groups()];
  return (
    <TopDialog
      prompt={mode().startsWith("删除") || !!removal()}
      closeOnEscape={false}
      animation="fade"
      open
      onOpenChange={(e) => {
        if (!e.open) cancel();
      }}
      class={"m-auto rounded-lg border " + panelLine}
      backdropClass="bg-[#00000066]"
      backdropStyle={{
        backdropFilter: "blur(3px)",
        maskImage: "linear-gradient(#fff, #fff)",
      }}
      style={{
        width: Math.min(width(), windowSize().width - 32),
        maxHeight: Math.round(windowSize().height * 0.95),
        backgroundColor: theme().surface + (dark() ? "f3" : "ce"),
        boxShadow: bookShadow,
      }}
    >
      <View
        class={
          "flex-row items-center gap-3 px-3.5 h-[46px] border-b " + panelLine
        }
      >
        <View
          class="w-1 h-4 rounded-full"
          style={{ backgroundColor: theme().accent }}
        />
        <Text
          testID="groupHeading"
          class="flex-1 text-lg font-bold"
          style={{ ...serif, letterSpacing: 1.8, color: theme().ink }}
        >
          {removal() ? "彻底删除" : mode() === "删除作品" ? "删除确认" : mode()}
        </Text>
        <Button
          accessibilityLabel={mode() === "管理分组" ? "关闭分组管理" : "关闭"}
          class="rounded-full w-6 h-6 items-center justify-center hover:bg-[#998e7822] focus-visible:bg-[#998e781a] active:opacity-70"
          onPress={cancel}
        >
          <BookIcon icon="close" size={13} />
        </Button>
      </View>
      {mode() === "回收站" ? (
        <BookRecycle
          app={p.app}
          removal={removal}
          choose={(entry) => removal.set(entry)}
        />
      ) : (
        <Scroll class="shrink">
          <View class="px-3.5 py-3 gap-2">
            {mode() === "删除作品" || mode() === "删除分组" ? (
              <View class="flex-row gap-3 items-center py-3">
                <BookIcon icon="trash" size={20} color={danger()} />
                <Text
                  class="flex-1 text-sm"
                  style={{ ...serif, lineHeight: 23, color: theme().ink }}
                >
                  {mode() === "删除作品"
                    ? "确定要删除《" +
                      label(p.item) +
                      "》吗？删除后可在回收站找回。"
                    : "确定要删除“" +
                      old() +
                      "”吗？分组内作品（含回收站）会移入未分组。"}
                </Text>
              </View>
            ) : mode() === "移动分组" ? (
              <View class="gap-2">
                <Text
                  class="text-[13px] font-bold"
                  style={{ ...serif, color: theme().secondary }}
                >
                  目标分组
                </Text>
                {catalog.groups().length <= 1 ? (
                  <View class="flex-row gap-2">
                    {groupItems().map((name) => (
                      <Button
                        class={
                          "flex-1 px-3 h-9 justify-center hover:opacity-80 " +
                          field +
                          feedback
                        }
                        selected={destination() === name}
                        accessibilityLabel={name || "未分组"}
                        style={
                          destination() === name
                            ? {
                                borderColor: accent(),
                                backgroundColor: theme().accent + "18",
                              }
                            : undefined
                        }
                        onPress={() => destination.set(name)}
                      >
                        <Text
                          class="text-sm line-clamp-1"
                          style={{
                            ...serif,
                            color:
                              destination() === name ? accent() : theme().ink,
                          }}
                        >
                          {name || "未分组"}
                        </Text>
                      </Button>
                    ))}
                  </View>
                ) : (
                  <Select
                    accessibilityLabel="目标分组选择"
                    open={expanded()}
                    onOpenChange={(e) => expanded.set(e.open)}
                    items={groupItems().map((name) => ({
                      value: name,
                      title: name || "未分组",
                    }))}
                    value={destination() || null}
                    onChange={(e) => {
                      destination.set(e.value ?? "");
                      expanded.set(false);
                    }}
                    trigger={
                      <View
                        class={"flex-row items-center h-9 px-3 gap-2 " + field}
                      >
                        <Text
                          class="flex-1 text-sm line-clamp-1"
                          style={{ ...serif, color: theme().ink }}
                        >
                          {destination() || "未分组"}
                        </Text>
                        <BookIcon icon="arrow" size={11} />
                      </View>
                    }
                    cover={false}
                    placement="bottom"
                    align="start"
                    popupClass="p-1 rounded-lg border border-[#cec6bc] bg-[#fffefa] dark:bg-[#352f29] dark:border-[#776e62] shadow-lg"
                    popupStyle={{
                      minWidth: Math.min(386, windowSize().width - 66),
                      maxHeight: 238,
                    }}
                    itemClass="flex-row items-center h-8 px-3 rounded text-sm text-[#302820] dark:text-[#faf7ef] focus:bg-[#f3e6de] dark:focus:bg-[#594531] selected:font-bold"
                  />
                )}
              </View>
            ) : mode() === "管理分组" ? (
              <View class="gap-2.5">
                {!catalog.groups().length ? (
                  <View class="h-[150px] items-center justify-center gap-3">
                    <BookIcon
                      icon="openFolder"
                      size={36}
                      color={theme().secondary}
                    />
                    <Text
                      class="text-sm"
                      style={{ ...serif, color: theme().secondary }}
                    >
                      暂无自定义分组
                    </Text>
                  </View>
                ) : null}
                {catalog.groups().map((name) => (
                  <View
                    class={
                      "flex-row items-center gap-2 px-3 py-2.5 min-h-[52px] rounded-lg border " +
                      panelLine
                    }
                    style={{ backgroundColor: theme().surface + "aa" }}
                  >
                    <BookIcon icon="folder" size={15} color={accent()} />
                    <Text
                      class="flex-1 font-bold line-clamp-1"
                      style={{ ...serif, color: theme().ink }}
                    >
                      {name}
                    </Text>
                    <Text class="text-xs" style={{ color: theme().secondary }}>
                      {data().books.filter((b) => groupName(b) === name)
                        .length + "本"}
                    </Text>
                    {groupAction("重命名", "pen", () => {
                      old.set(name);
                      value.set(name);
                      mode.set("重命名分组");
                    })}
                    {groupAction("删除", "trash", () => {
                      old.set(name);
                      mode.set("删除分组");
                    })}
                  </View>
                ))}
              </View>
            ) : (
              <Input
                class={"h-9 px-3 text-sm " + field}
                style={{
                  ...serif,
                  color: theme().ink,
                  placeholderColor: theme().secondary,
                }}
                testID="groupTitle"
                value={value()}
                maxLength={Math.max(40, Array.from(old()).length)}
                placeholder="分组名称"
                submitBehavior="submit"
                onChange={(e) => {
                  value.set(e.value);
                  error.set("");
                }}
                onSubmit={save}
              />
            )}
            {error() ? (
              <Text class="text-sm" style={{ color: danger() }}>
                {error()}
              </Text>
            ) : null}
          </View>
        </Scroll>
      )}
      {mode() !== "回收站" ? (
        <View
          class={
            "flex-row justify-end items-center gap-3 px-3.5 py-3 border-t " +
            panelLine
          }
        >
          <Button
            class={
              "w-[70px] h-[38px] rounded-md border border-[#998e7880] items-center justify-center hover:bg-[#998e7820]" +
              feedback
            }
            onPress={cancel}
          >
            <Text
              class="text-sm"
              style={{ ...serif, color: theme().secondary }}
            >
              {mode() === "管理分组" ? "关闭" : "取消"}
            </Text>
          </Button>
          <Button
            class={
              "flex-row gap-1.5 items-center justify-center min-w-[70px] h-[38px] px-4 rounded-md hover:opacity-80" +
              feedback
            }
            style={{
              backgroundColor: mode().startsWith("删除")
                ? "#a43524"
                : theme().accent,
              backgroundImage: inkSheen,
            }}
            onPress={submit}
          >
            {mode() === "管理分组" ? (
              <BookIcon icon="plus" size={13} color="#ffffff" />
            ) : null}
            <Text class="text-sm text-white font-bold" style={serif}>
              {action()}
            </Text>
          </Button>
        </View>
      ) : null}
      <ToastHost app={p.app} modal />
    </TopDialog>
  );
}
