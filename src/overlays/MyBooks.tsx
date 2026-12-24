import { interfaceFont } from "../ui/typography";
import {
  Scroll,
  View,
  Text,
  signal,
  computed,
  windowSize,
  cleanup,
  type ScrollRef,
} from "nsh";
import { Button, Input, Menu, MenuItem, Tooltip } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { dark, feedback } from "../ui/Action";
import {
  BookCover,
  bookDate,
  BookIcon,
  ManuscriptIcon,
  bookShadow,
  inkSheen,
  type BookIconName,
} from "./BookArt";
import { catalogue, sortOptions, type BookSort } from "../core/catalog";
import { bookLabel } from "../core/identity";
import { themes } from "../core/skin";
import { BookTransfer } from "./BookTransfer";
import { BookForm } from "./BookForm";
import { BookGroups, type BookDialog } from "./BookGroups";
import { launch } from "../state/commands";

type Book = ReturnType<ApplicationState["session"]["b"]>;
const body = "text-sm text-[#594f44] dark:text-[#d5ccc1]";

const popup =
  "p-1.5 rounded-lg border border-[#a690703f] shadow-lg bg-[#fffefa] dark:bg-[#302e29]";
const row =
  "flex-row items-center gap-2.5 px-3 h-9 rounded hover:bg-[#998e7820] focus:bg-[#998e7820]";
const iconButton =
  "w-8 h-8 items-center justify-center rounded hover:bg-[#998e7826]" + feedback;
const quickAction =
  iconButton + " opacity-0 group-hover:opacity-100 focus-visible:opacity-100";

export function MyBooks(p: { app: ApplicationState }) {
  const app = p.app,
    { data, b } = app.session,
    catalog = app.catalog;
  const text = signal(""),
    group = signal<string | null>(null),
    tiles = signal(true),
    count = signal(12);
  const available = signal(windowSize().width - 48),
    sort = signal<BookSort>("最近更新");
  const focused = signal(false);
  const modal = signal<{ mode: BookDialog; item: Book } | null>(null);
  const colors = () => themes[dark() ? "dark" : app.desk.prefs().paperTone];
  const cols = () =>
    tiles() ? Math.max(1, Math.floor((available() + 20) / 364)) : 1;
  const width = () =>
    Math.floor(((available() - 4 - (cols() - 1) * 24) * 100) / cols()) / 100;
  let list: ScrollRef | undefined;
  const batch = () =>
    Math.max(12, cols() * (2 + Math.ceil(windowSize().height / 180)));
  const limit = () => Math.max(batch(), count());
  function rewind() {
    list?.scrollTo({ y: 0, animated: false });
    count.set(batch());
  }
  // Do not recount the entire manuscript while the search term is changing.
  const counts = computed(
    () =>
      new Map(data().books.map((item) => [item, app.navigation.total(item)])),
  );
  const labels = computed(
    () => new Map(data().books.map((item) => [item, bookLabel(data(), item)])),
  );
  const entries = computed(() =>
    catalogue(
      app.session.untouched() ? { ...data(), books: [] } : data(),
      text(),
      group(),
      sort(),
      (item) => labels().get(item)!,
      (item) => counts().get(item)!,
    ),
  );
  const tabs = () => [
    { name: null, label: "全部作品", n: entries().total },
    ...entries().groups.map((g) => ({
      name: g.name,
      label: g.name || "未分组",
      n: g.count,
    })),
  ];
  const sections = computed(() => {
    let left = limit();
    return entries()
      .groups.map((g) => {
        const rows = g.rows.slice(0, left);
        left -= rows.length;
        return { title: g.name || "未分组", rows };
      })
      .filter((g) => g.rows.length);
  });
  cleanup(catalog.cancelBook);
  cleanup(app.bookTransfer.close);
  function navigate(item: Book, mode: "write" | "edit" | "listen") {
    const index = data().books.indexOf(item);
    if (index < 0 || !app.session.ready()) return;
    if (app.palette.visible()) app.palette.toggle();
    app.desk.focus.set(false);
    app.navigation.typesetting.set(null);
    if (mode === "listen") {
      if (!app.reading.history.open(item)) return;
      app.navigation.leave();
      launch(app, "听书", true);
      return;
    }
    if (mode === "write") app.paper.open(index);
    else app.manuscript.selectBook(index);
    if (mode === "edit") app.navigation.section.set("设定");
  }
  function show(mode: BookDialog, item = b()) {
    modal.set({ mode, item });
  }
  function close(old?: string, next?: string) {
    if (old && old === group()) group.set(next ?? null);
    modal.set(null);
  }

  function search(value: string) {
    text.set(value);
    rewind();
  }
  const accent = () => (dark() ? "#ffc1a9" : colors().accent);
  const glass = () => colors().surface + (dark() ? "e6" : "e0");
  const filtered = () => !!text().trim() || group() !== null;
  const compact = () => windowSize().height < 570;
  const coverSize = () =>
    Math.max(
      76,
      Math.min(
        tiles() ? 116 : 124,
        Math.floor(windowSize().width * 0.16) - (tiles() ? 24 : 16),
        Math.floor(width() * 0.32),
      ),
    );
  const tools = (
    label: string,
    icon: BookIconName,
    run: () => void,
    primary = false,
  ) => (
    <Button
      class={
        "flex-row gap-1.5 items-center justify-center rounded-md border hover:opacity-80" +
        feedback
      }
      style={{
        width: icon === "nib" ? 132 : primary ? 116 : 90,
        height: icon === "nib" ? 43 : 38,
        backgroundColor: primary
          ? colors().accent
          : icon === "scissors"
            ? colors().surface
            : colors().surface + "9c",
        backgroundImage: primary ? inkSheen : undefined,
        boxShadow: primary ? "0px 3px 9px #241f1b1a" : undefined,
        borderColor: primary
          ? colors().accent
          : icon === "scissors"
            ? accent() + "34"
            : "#998e78a0",
      }}
      onPress={run}
    >
      <BookIcon
        icon={icon}
        color={
          primary
            ? "#ffffff"
            : icon === "scissors"
              ? accent()
              : colors().secondary
        }
        size={14}
      />
      <Text
        class="text-sm"
        style={{
          fontFamily: interfaceFont,
          fontSize: icon === "nib" ? 15 : 14,
          fontWeight: primary ? "700" : "500",
          color: primary
            ? "#ffffff"
            : icon === "scissors"
              ? accent()
              : colors().secondary,
        }}
      >
        {label}
      </Text>
    </Button>
  );
  const blocked = () =>
    !!(catalog.form.active() || modal() || app.bookTransfer.mode());
  const quickEdit = (item: Book) =>
    item.profile ? catalog.startBook(item) : navigate(item, "edit");
  const mode = (grid: boolean) => (
    <Button
      class={iconButton}
      accessibilityLabel={grid ? "卡片查看" : "列表查看"}
      style={{
        width: 30,
        height: 30,
        backgroundColor: tiles() === grid ? colors().ink : "transparent",
      }}
      selected={tiles() === grid}
      onPress={() => {
        tiles.set(grid);
        rewind();
      }}
    >
      <BookIcon
        size={14}
        icon={grid ? "grid" : "list"}
        color={tiles() === grid ? colors().surface : colors().secondary}
      />
    </Button>
  );
  return (
    <View
      testID="worksPage"
      class="flex-1"
      style={{ paddingTop: compact() ? 4 : 16, gap: compact() ? 8 : 24 }}
      onLayout={(e) => available.set(e.bounds.size.width)}
    >
      <View
        testID="bookFilters"
        class={compact() ? "gap-2" : "gap-[18px]"}
        accessibilityElementsHidden={blocked()}
        style={{
          pointerEvents: blocked() ? "none" : "auto",
        }}
      >
        <View
          testID="worksToolbar"
          class="flex-row flex-wrap items-center justify-between gap-3"
        >
          <View class="flex-row flex-wrap gap-3 items-center">
            {tools("创建作品", "plus", () => catalog.startBook(), true)}
            {tools("拆书", "scissors", () => launch(app, "竞品拆书", true))}
            {tools("导入", "load", () => app.bookTransfer.open())}
            {app.reading.history.recent()
              ? tools("继续听", "listen", () => {
                  const last = app.reading.history.recent();
                  if (last) navigate(last, "listen");
                })
              : null}
          </View>
          <View
            class="flex-row flex-wrap items-center gap-4"
            style={{ width: Math.min(available(), 527) }}
          >
            <View
              testID="workSearch"
              class="flex-1 flex-row gap-2 h-9 items-center px-2.5 rounded-md border"
              style={{
                minWidth: Math.min(154, available()),
                backgroundColor: glass(),
                boxShadow: bookShadow,
                borderColor: focused() ? accent() : "#998e785e",
              }}
            >
              <BookIcon icon="search" size={13} />
              <Input
                testID="findBooks"
                class="flex-1 h-9 text-sm"
                style={{
                  fontFamily: interfaceFont,
                  fontSize: 13,
                  color: colors().ink,
                  placeholderColor: colors().secondary + "bb",
                }}
                placeholder="搜索书名、分类、简介"
                value={text()}
                onChange={(e) => search(e.value)}
                onFocus={() => focused.set(true)}
                onBlur={() => focused.set(false)}
              />
              {text() ? (
                <Button
                  class={iconButton}
                  accessibilityLabel="清空搜索"
                  onPress={() => search("")}
                >
                  <BookIcon icon="close" size={12} />
                </Button>
              ) : null}
            </View>
            <Button
              class={
                "flex-row items-center justify-center rounded-md gap-2 py-1.5 px-3 hover:bg-[#998e781a]" +
                feedback
              }
              testID="binButton"
              style={{ width: available() >= 400 ? 88 : 40, height: 34 }}
              onPress={() => show("回收站")}
              accessibilityLabel="回收站"
            >
              <BookIcon icon="trash" size={14} />
              {available() >= 400 ? <Text class={body}>回收站</Text> : null}
            </Button>
            <View class="w-px h-5 bg-[#998e7850]" />
            <View
              testID="workViews"
              class="flex-row rounded-md border border-[#998e7850] p-1"
              style={{ backgroundColor: glass(), boxShadow: bookShadow }}
            >
              {mode(true)}
              {mode(false)}
            </View>
          </View>
        </View>
        <View
          testID="groupPanel"
          class="flex-row items-center gap-4 px-[18px] border rounded-lg h-[68px]"
          style={{
            backgroundColor: glass(),
            borderColor: accent() + "4b",
            boxShadow: bookShadow,
          }}
        >
          <Scroll horizontal scrollbar={false} class="flex-1">
            <View class="flex-row gap-3 py-3">
              {tabs().map((t) => (
                <Button
                  class={
                    "flex-row items-center gap-2 h-9 rounded-full border hover:opacity-80" +
                    feedback
                  }
                  testID={
                    "bookGroup-" +
                    (t.name === null ? "all" : t.name || "ungrouped")
                  }
                  accessibilityLabel={t.label + " · " + t.n}
                  selected={group() === t.name}
                  style={{
                    paddingHorizontal:
                      t.name === null ? 14.8 : t.name === "" ? 13.2 : 14,
                    borderColor:
                      group() === t.name ? accent() + "70" : "#998e7844",
                    boxShadow:
                      group() === t.name ? "0px 6px 14px #7a30281c" : undefined,
                    backgroundColor:
                      group() === t.name ? accent() + "38" : colors().paper,
                  }}
                  onPress={() => {
                    group.set(t.name);
                    rewind();
                  }}
                >
                  <BookIcon
                    size={13}
                    icon={
                      t.name === null ? "layers" : t.name ? "folder" : "book"
                    }
                    color={group() === t.name ? accent() : colors().secondary}
                  />
                  <Text
                    class="text-sm font-bold line-clamp-1"
                    style={{
                      color: colors().ink,
                      maxWidth: 118,
                      fontFamily: interfaceFont,
                    }}
                  >
                    {t.label}
                  </Text>
                  <View
                    class="rounded-full py-0.5 px-2 items-center"
                    style={{
                      minWidth: 28,
                      backgroundColor:
                        group() === t.name ? accent() + "28" : "#998e7824",
                    }}
                  >
                    <Text class="text-xs" style={{ color: colors().ink }}>
                      {t.n}
                    </Text>
                  </View>
                </Button>
              ))}
              <Button
                class={
                  "flex-row h-9 gap-2 items-center rounded-full border px-[13.25px] hover:opacity-80" +
                  feedback
                }
                style={{
                  borderColor: "#998e7844",
                  backgroundColor: colors().paper + "cb",
                  borderStyle: "dashed",
                }}
                testID="addBookGroup"
                onPress={() => show("新建分组")}
              >
                <BookIcon icon="plus" color={accent()} size={13} />
                <Text class="text-sm" style={{ color: accent() }}>
                  新建分组
                </Text>
              </Button>
            </View>
          </Scroll>
          <Button
            class={
              "flex-row gap-2 px-[15px] h-9 items-center rounded-full hover:bg-[#998e781a]" +
              feedback
            }
            testID="manageBookGroups"
            accessibilityLabel="管理分组"
            onPress={() => show("管理分组")}
          >
            <BookIcon icon="settings" size={13} />
            {available() >= 400 ? (
              <Text class={body + " font-bold"}>管理分组</Text>
            ) : null}
          </Button>
        </View>
      </View>
      <Scroll
        class="flex-1"
        testID="worksScroll"
        ref={(ref) => {
          list = ref;
        }}
        accessibilityElementsHidden={blocked()}
        style={{ pointerEvents: blocked() ? "none" : "auto" }}
        onScroll={(e) => {
          if (
            e.offset.y + e.size.height >= e.contentSize.height - 180 &&
            limit() < entries().matches
          )
            count.set(limit() + batch());
        }}
      >
        {!entries().matches ? (
          <View
            testID="emptyBooks"
            class="grow items-center justify-center py-4 rounded-xl border border-[#998e7844]"
            style={{ borderStyle: "dashed", backgroundColor: glass() }}
          >
            <View
              class="w-20 h-20 items-center justify-center opacity-50 mb-6"
              style={{
                backgroundImage:
                  "radial-gradient(circle, #241f1b19, transparent 70%)",
              }}
            >
              <ManuscriptIcon color={colors().secondary} />
            </View>
            <Text
              class="text-xl font-bold mb-3"
              style={{
                color: colors().ink,
                fontFamily: interfaceFont,
                letterSpacing: 2,
              }}
            >
              {filtered() ? "没有匹配作品" : "暂无作品"}
            </Text>
            <Text
              class={body + " text-center opacity-80 mb-8"}
              style={{ fontFamily: interfaceFont, lineHeight: 25 }}
            >
              {filtered()
                ? "调整搜索词或分组后再看看"
                : "提笔挥毫，绘出心中万千世界\n既然还没有作品，何不现在开始创作？"}
            </Text>
            {filtered()
              ? null
              : tools("开始创作", "nib", () => catalog.startBook(), true)}
          </View>
        ) : (
          <View class="gap-[18px] pr-1 pb-10">
            {sections().map((section, i) => (
              <View class="gap-3.5">
                <View
                  testID={"section-" + section.title}
                  class="flex-row gap-2.5 items-center"
                  style={{ height: i ? 24 : 26.5 }}
                >
                  <View
                    class="w-1 h-4 rounded-full"
                    style={{ backgroundColor: colors().accent }}
                  />
                  <Text
                    class="font-bold flex-1 line-clamp-1"
                    style={{
                      color: colors().ink,
                      fontSize: 17,
                      fontFamily: interfaceFont,
                    }}
                  >
                    {section.title}
                  </Text>
                  {!i ? (
                    <View
                      class="flex-row gap-3 items-center"
                      accessibilityLabel={
                        "找到 " + entries().matches + " 部作品"
                      }
                    >
                      <Menu
                        align="end"
                        popupClass={popup}
                        trigger={
                          <View class="flex-row gap-1.5 items-center py-1">
                            <Text
                              class={body + " font-bold"}
                              style={{ fontSize: 13 }}
                            >
                              {sort()}
                            </Text>
                            <BookIcon icon="arrow" size={11} />
                          </View>
                        }
                      >
                        {sortOptions.map((s) => (
                          <MenuItem
                            class={row}
                            role="menuitemradio"
                            checked={sort() === s}
                            onSelect={() => {
                              sort.set(s);
                              rewind();
                            }}
                          >
                            <BookIcon
                              icon={s === "最近更新" ? "clock" : "sort"}
                              size={13}
                              color={
                                sort() === s ? accent() : colors().secondary
                              }
                            />
                            <Text
                              class={body}
                              style={{
                                color: sort() === s ? accent() : colors().ink,
                              }}
                            >
                              {s}
                            </Text>
                          </MenuItem>
                        ))}
                      </Menu>
                    </View>
                  ) : null}
                </View>
                <View class={tiles() ? "flex-row flex-wrap gap-6" : "gap-4"}>
                  {section.rows.map(
                    ({ book: item, label: title, edited, words }) => (
                      <View
                        testID={"work-" + item.localBookId}
                        class="group border border-[#998e7840] rounded-[10px] hover:border-[#aa826980]"
                        style={{
                          width: width(),
                          backgroundColor: glass(),
                          boxShadow: bookShadow,
                        }}
                      >
                        <Button
                          class={
                            "flex-row pr-5 items-start hover:opacity-90" +
                            feedback
                          }
                          onPress={() => navigate(item, "write")}
                        >
                          <View class={tiles() ? "py-6 px-3" : "py-6 px-2"}>
                            <BookCover
                              item={item}
                              width={coverSize()}
                              app={app}
                              location={tiles() ? "grid" : "list"}
                            />
                          </View>
                          <View
                            testID={"metadata-" + item.localBookId}
                            class="flex-1 pl-5 pt-5 pb-[46px] items-start"
                          >
                            <Text
                              testID={"workName-" + item.localBookId}
                              class="font-bold text-lg line-clamp-2 mb-1.5"
                              style={{
                                color: colors().ink,
                                lineHeight: 25.2,
                                fontFamily: interfaceFont,
                                letterSpacing: 1,
                              }}
                            >
                              {title}
                            </Text>
                            <View
                              class="rounded border h-5 px-[7px] justify-center opacity-80 mb-2.5"
                              style={{
                                maxWidth: "100%",
                                borderColor: colors().secondary,
                              }}
                            >
                              <Text
                                class="text-xs line-clamp-1"
                                style={{
                                  color: colors().secondary,
                                  fontFamily: interfaceFont,
                                }}
                              >
                                {item.profile?.category || "未分类"}
                              </Text>
                            </View>
                            <Text
                              class="text-sm line-clamp-2 opacity-80 mb-3"
                              style={{
                                color: colors().secondary,
                                lineHeight: 22.4,
                                fontFamily: interfaceFont,
                              }}
                            >
                              {item.profile?.intro || ""}
                            </Text>
                            <Text
                              class="text-xs opacity-75 mb-1.5"
                              style={{
                                color: colors().secondary,
                                lineHeight: 15.25,
                              }}
                              accessibilityLabel={
                                words + "字 · " + item.chapters.length + " 章"
                              }
                            >
                              {words + "字"}
                            </Text>
                            <View
                              class="flex-row items-center gap-1.5 opacity-75"
                              style={{ height: 15.25 }}
                            >
                              <BookIcon icon="clock" size={12} />
                              <Text
                                class="text-xs"
                                style={{ color: colors().secondary }}
                              >
                                {bookDate(edited)}
                              </Text>
                            </View>
                          </View>
                        </Button>
                        <View
                          class="absolute right-[18px] flex-row items-center gap-1"
                          style={{
                            bottom: tiles()
                              ? 12
                              : !item.profile?.intro
                                ? 53
                                : 31,
                          }}
                        >
                          <Button
                            accessibilityLabel="编辑作品"
                            tooltip={
                              <Tooltip class="rounded bg-[#423c34] px-2 py-1">
                                <Text class="text-xs text-white">
                                  {item.profile ? "编辑作品" : "作品设定"}
                                </Text>
                              </Tooltip>
                            }
                            class={available() < 600 ? iconButton : quickAction}
                            onPress={() => quickEdit(item)}
                          >
                            <BookIcon icon="pen" size={14} />
                          </Button>
                          <Button
                            accessibilityLabel="导出作品"
                            tooltip={
                              <Tooltip class="rounded bg-[#423c34] px-2 py-1">
                                <Text class="text-xs text-white">导出作品</Text>
                              </Tooltip>
                            }
                            class={available() < 600 ? iconButton : quickAction}
                            onPress={() => app.bookTransfer.open(item)}
                          >
                            <BookIcon icon="export" size={14} />
                          </Button>
                          <Menu
                            align="end"
                            popupClass={popup}
                            trigger={
                              <View
                                testID={"workOptions-" + item.localBookId}
                                class={iconButton}
                                accessibilityLabel="更多 ···"
                              >
                                <BookIcon icon="more" size={13} />
                              </View>
                            }
                          >
                            <MenuItem
                              class={row}
                              onSelect={() => catalog.startBook(item)}
                            >
                              <BookIcon icon="pen" size={14} />
                              <Text class={body}>编辑作品</Text>
                            </MenuItem>
                            <MenuItem
                              testID={"workListen-" + item.localBookId}
                              class={row}
                              onSelect={() => navigate(item, "listen")}
                            >
                              <BookIcon icon="listen" size={14} />
                              <Text class={body}>听书</Text>
                            </MenuItem>
                            <MenuItem
                              class={row}
                              onSelect={() => app.bookTransfer.open(item)}
                            >
                              <BookIcon icon="export" size={14} />
                              <Text class={body}>导出作品</Text>
                            </MenuItem>
                            <MenuItem
                              class={row}
                              onSelect={() => show("移动分组", item)}
                            >
                              <BookIcon icon="folder" size={14} />
                              <Text class={body}>移动分组</Text>
                            </MenuItem>
                            <MenuItem
                              class={row}
                              destructive
                              onSelect={() => show("删除作品", item)}
                            >
                              <BookIcon
                                icon="trash"
                                color={accent()}
                                size={14}
                              />
                              <Text class="text-sm text-[#9d3120] dark:text-[#ffbda6]">
                                删除作品
                              </Text>
                            </MenuItem>
                          </Menu>
                        </View>
                      </View>
                    ),
                  )}
                </View>
              </View>
            ))}
          </View>
        )}
      </Scroll>
      {app.bookTransfer.mode() ? (
        <BookTransfer app={app} write={(item) => navigate(item, "write")} />
      ) : catalog.form.active() ? (
        <BookForm app={app} />
      ) : modal() ? (
        <BookGroups
          app={app}
          mode={modal()!.mode}
          item={modal()!.item}
          close={close}
        />
      ) : null}
    </View>
  );
}
