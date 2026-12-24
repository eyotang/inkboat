import { interfaceFont } from "../ui/typography";
import { ListenPage } from "../overlays/ListenPage";
import { AgentPage } from "../overlays/AgentPage";
import {
  View,
  Scroll,
  Text,
  signal,
  computed,
  effect,
  keymap,
  windowSize,
} from "nsh";
import { Button, Tooltip, Sheet } from "nsh/base";
import { QuickTools, HomePanel, card, createFirstBook } from "./Home";
import {
  HomeRail,
  RailToggle,
  rail,
  short,
  columns,
  inset,
  activePage,
} from "./HomeRail";
import { HomeHeader } from "./HomeHeader";
import { Backdrop, colors, SkinPicker } from "./Skin";
import { FeaturePage } from "../overlays/FeaturePage";
import { Palette } from "../overlays/Palette";
import { launch } from "../state/commands";
import { bookLabel } from "../core/identity";
import { editTime, wordLabel } from "../core/home";
import type { ApplicationState } from "../state/application";
import type { Library } from "../core/library";
import { Manage } from "./Manage";
import { BookCover } from "../overlays/BookArt";
import { recentBooks, updatedAt } from "../core/catalog";
import { Action, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";

type Props = { app: ApplicationState };
type Book = Library["books"][number];
export const homeDetail = (app: ApplicationState) =>
  app.navigation.shelf() &&
  app.palette.visible() &&
  app.palette.fromHome() &&
  !!app.palette.detail();

function BookRow(p: Props & { book: Book }) {
  const app = p.app;
  const current = () => p.book === app.session.b();
  function open() {
    if (current()) app.paper.open();
    else {
      const index = app.session.data().books.indexOf(p.book);
      if (index >= 0) app.paper.open(index);
    }
  }
  const theme = () => colors(app);
  return (
    <Button
      class={
        "flex-row gap-[18px] items-center rounded-[14px] border border-[#92795e40] hover:bg-[#98815819]" +
        feedback
      }
      style={{
        backgroundImage:
          "linear-gradient(180deg, " +
          theme().paper +
          "f5, " +
          theme().surface +
          "e0)",
        boxShadow: "0px 6px 16px #1c19170f",
        paddingHorizontal: short() ? 8 : 12,
        paddingVertical: short() ? 8 : 10,
      }}
      testID={"recentBook-" + p.book.localBookId}
      onPress={open}
    >
      <BookCover
        item={p.book}
        width={short() ? 50 : 84}
        app={app}
        location="shelf"
      />
      <View class="flex-1" style={{ gap: short() ? 4 : 6 }}>
        <Text
          class="line-clamp-1 font-bold"
          style={{
            fontFamily: interfaceFont,
            fontSize: 15,
            color: theme().ink,
          }}
        >
          {bookLabel(app.session.data(), p.book)}
        </Text>
        <Text
          class="line-clamp-1"
          style={{
            fontSize: 11,
            fontFamily: interfaceFont,
            color: theme().secondary,
          }}
        >
          {p.book.profile?.category || "未分类"} ·{" "}
          {wordLabel(app.navigation.total(p.book))}
        </Text>
        {!short() ? (
          <Text
            class="line-clamp-2 text-xs"
            style={{
              color: theme().secondary,
              fontFamily: interfaceFont,
              fontSize: 11,
              lineHeight: 15,
            }}
          >
            {p.book.profile?.intro || "暂无简介"}
          </Text>
        ) : null}
        <View class="flex-row gap-2 items-center">
          {!short() ? (
            <Text
              class="text-xs"
              style={{
                fontSize: 11,
                fontFamily: interfaceFont,
                color: theme().secondary,
              }}
            >
              上次编辑：{editTime(updatedAt(p.book))}
            </Text>
          ) : null}
          {current() && app.layout === "portable" && !columns(p.app) ? (
            <View class="flex-1 flex-row gap-1">
              <Text
                class="text-xs"
                style={{
                  fontSize: 11,
                  fontFamily: interfaceFont,
                  color: theme().secondary,
                }}
              >
                上次写到
              </Text>
              <Text
                class="line-clamp-1 text-xs flex-1"
                style={{ color: theme().secondary }}
              >
                {app.session.c().title.split("\n")[0] || "未命名章节"}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      <View
        class="w-8 h-8 rounded-full shadow-sm items-center justify-center"
        style={{
          backgroundColor: theme().surface,
          marginTop: short() ? 0 : 70,
        }}
      >
        <Glyph name="write" size={15} color={theme().ink} />
      </View>
    </Button>
  );
}
function Resume(p: Props) {
  const app = p.app;
  const { data, b } = app.session;
  const others = computed(() =>
    app.catalog.others().sort((a, b) => updatedAt(b.item) - updatedAt(a.item)),
  );
  const create = () => createFirstBook(app);
  const recent = computed(() => recentBooks(data()));
  const compact = () => rail(p.app) && !short() && !app.catalog.open();
  const command = (
    name: string,
    icon: "gear" | "plus" | "nib",
    onPress: () => void,
  ) => (
    <Button
      accessibilityLabel={name}
      testID={icon === "plus" ? "quickBook" : name}
      tooltip={
        <Tooltip class="rounded bg-[#423c34] px-2 py-1">
          <Text class="text-xs text-white">{name}</Text>
        </Tooltip>
      }
      class={
        "w-8 h-8 items-center justify-center rounded-lg bg-[#9f8e760c] border border-[#93837130] hover:bg-[#99754428]" +
        feedback
      }
      onPress={onPress}
    >
      <Glyph name={icon} size={12} color={colors(app).secondary} />
    </Button>
  );
  const empty = app.session.untouched;
  return (
    <View
      testID="recentShelf"
      class={card + " group"}
      style={{
        gap: short() ? 7 : 12,
        paddingHorizontal: short() ? 10 : 18,
        paddingTop: short() ? 10 : 18,
        paddingBottom: short() ? 10 : 18,
        backgroundColor: colors(app).surface + "e0",
        boxShadow: "0px 4px 10px #241f1b14",
      }}
    >
      <View
        class="flex-row items-center gap-2"
        style={{ height: short() ? undefined : 22.5 }}
      >
        <Glyph name="layers" size={17} color={colors(app).ink} />
        <Text
          class="text-base font-bold flex-1"
          style={{ fontFamily: interfaceFont, color: colors(app).ink }}
        >
          我的书架
        </Text>
        {compact() ? (
          <View class="flex-row items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
            {command("管理书架", "gear", app.catalog.toggle)}
            {command("继续写作", "nib", () => app.paper.open())}
            {command("新建作品", "plus", app.manuscript.newBook)}
          </View>
        ) : null}
        <Button
          class={
            "flex-row items-center gap-1 rounded-md hover:bg-[#98815819]" +
            feedback
          }
          onPress={() => launch(app, "我的作品", true)}
        >
          <Text
            class="text-xs"
            style={{ fontFamily: interfaceFont, color: colors(app).secondary }}
          >
            全部作品
          </Text>
          <Glyph name="right" size={13} />
        </Button>
      </View>
      {empty() ? (
        <View
          class="items-center justify-center rounded-xl border border-[#93837130] bg-[#9383710f]"
          style={{
            borderStyle: "dashed",
            gap: short() ? 5 : 10,
            padding: short() ? 8 : 24,
            height: short() ? undefined : 215,
          }}
        >
          {!short() ? (
            <View class="rounded-2xl shadow-md items-center justify-center w-[62px] h-[62px] bg-[#8c302010]">
              <Glyph name="openBook" size={18} color={colors(app).accent} />
            </View>
          ) : null}
          <Text
            class="text-base font-bold"
            style={{ fontFamily: interfaceFont, color: colors(app).ink }}
          >
            暂无作品
          </Text>
          <Text
            class="text-xs"
            style={{ fontFamily: interfaceFont, color: colors(app).secondary }}
          >
            还没有创建书籍，去开启你的第一本作品吧
          </Text>
          <Button
            class={
              "flex-row items-center justify-center rounded-lg px-3 gap-1 h-[30px] bg-[#9f8e7614] border border-[#93837130] hover:bg-[#99837025]" +
              feedback
            }
            accessibilityLabel="创建新作品"
            style={{ borderStyle: "dashed" }}
            onPress={create}
          >
            <Glyph name="plus" size={10} color={colors(app).ink} />
            <Text
              class="font-bold"
              style={{
                fontSize: 11,
                fontFamily: interfaceFont,
                color: colors(app).ink,
              }}
            >
              去创建作品
            </Text>
          </Button>
        </View>
      ) : (
        <View class="gap-[9px]">
          <BookRow
            app={app}
            book={
              app.catalog.open() || short() ? b() : (recent()[0]?.book ?? b())
            }
          />
          {!short() && recent().length > 1 && !app.catalog.open() ? (
            <BookRow app={app} book={recent()[1].book} />
          ) : null}
        </View>
      )}
      {compact() ? (
        !empty() ? (
          <View class="flex-row justify-end">
            <Button
              class={
                "flex-row h-[30px] items-center justify-center gap-1 px-3 rounded-lg bg-[#9f8e7614] border border-[#93837130] hover:bg-[#99837025]" +
                feedback
              }
              style={{ borderStyle: "dashed" }}
              onPress={create}
            >
              <Glyph name="plus" size={10} color={colors(app).ink} />
              <Text
                class="font-bold"
                style={{
                  fontFamily: interfaceFont,
                  fontSize: 11,
                  color: colors(app).ink,
                }}
              >
                创建新作品
              </Text>
            </Button>
          </View>
        ) : null
      ) : (
        <View class="flex-row gap-2 items-center flex-wrap">
          <Action
            selected={app.catalog.open()}
            compact
            label={app.catalog.open() ? "收起管理" : "管理书架"}
            run={app.catalog.toggle}
          />
          <Action label="继续写作" compact run={() => app.paper.open()} />
          <View class="flex-1" />
          <Button
            class={
              "flex-row gap-1 items-center justify-center h-8 w-8 rounded-lg border border-[#907b5c4f] hover:bg-[#99837025]" +
              feedback
            }
            accessibilityLabel="新建作品"
            testID="quickBook"
            onPress={app.manuscript.newBook}
          >
            <Glyph name="plus" size={16} />
          </Button>
          {!empty() ? <Action compact label="创建新作品" run={create} /> : null}
        </View>
      )}
      {app.catalog.open() ? (
        <View class="gap-2">
          <Manage app={app} />
          {others().map((row) => (
            <Action
              row
              label={bookLabel(data(), row.item)}
              run={() => app.paper.open(row.i)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
function Dashboard(p: Props) {
  return (
    <Scroll class="flex-1">
      <View class="flex-row gap-4 pr-[2px] pb-6">
        <View class="flex-1" style={{ gap: short() ? 10 : 16 }}>
          <Resume app={p.app} />
          {columns(p.app) || short() ? <QuickTools app={p.app} /> : null}
          {!columns(p.app) ? <HomePanel app={p.app} /> : null}
          {!columns(p.app) && !short() ? <QuickTools app={p.app} /> : null}
          {!rail(p.app) ? <HomeRail app={p.app} /> : null}
        </View>
        {columns(p.app) ? (
          <View style={{ width: 328 }}>
            <HomePanel app={p.app} />
          </View>
        ) : null}
      </View>
    </Scroll>
  );
}
export function Shelf(p: Props) {
  const app = p.app;
  // The workbench is a full-window route. Keep Palette mounted while its
  // surrounding navigation changes so selection, previews and dialogs survive.
  const workbench = () =>
    homeDetail(app) &&
    app.palette.detail() === "竞品拆书" &&
    app.palette.studyWorkbench();
  const drawer = signal<string | null>(null);
  const dismiss = () => drawer.set(null);
  const current = () => activePage(app) || "首页";
  effect(() => {
    if (
      drawer() &&
      (workbench() ||
        rail(p.app) ||
        drawer() !== current() ||
        app.navigation.settingsOpen() ||
        app.palette.stacked() ||
        (app.palette.visible() && !homeDetail(app)))
    )
      dismiss();
  });
  const pick = signal<"theme" | "skin" | null>(null);
  const close = () => pick.set(null);
  effect(() => {
    if (app.navigation.settingsOpen()) return;
    if (drawer())
      return keymap.bind("escape", dismiss, {
        when: "always",
        overFocused: true,
      });
    return keymap.bind(
      {
        escape: () => {
          if (pick()) close();
          else if (
            !app.palette.visible() &&
            app.navigation.homePage() !== "听书" &&
            app.navigation.homePage()
          )
            app.navigation.leave();
        },
      },
      { when: "always", overFocused: true },
    );
  });
  return (
    <View class="flex-1 flex-row">
      {app.navigation.homePage() !== "听书" ? <Backdrop app={app} /> : null}
      {app.navigation.homePage() === "听书" ? (
        <ListenPage app={app} />
      ) : homeDetail(app) && app.palette.detail() === "Agent 写作" ? (
        <View class="flex-1 flex-row">
          {rail(app) && !app.navigation.railCollapsed() ? (
            <HomeRail app={app} />
          ) : null}
          <AgentPage app={app}>
            {rail(app) && app.navigation.railCollapsed() ? (
              <RailToggle app={app} />
            ) : null}
          </AgentPage>
        </View>
      ) : (
        <View class="flex-1 flex-row">
          {!workbench() && rail(app) && !app.navigation.railCollapsed() ? (
            <HomeRail app={app} />
          ) : null}
          <View
            class="flex-1"
            style={{
              paddingTop: workbench() ? 24 : 0,
              paddingLeft: workbench() ? 16 : inset(p.app),
              paddingRight: workbench() ? 16 : rail(p.app) ? 24 : inset(p.app),
            }}
          >
            {!workbench() ? (
              <HomeHeader
                app={app}
                openNavigation={() => drawer.set(current())}
                pick={(kind) => pick.set(pick() === kind ? null : kind)}
              />
            ) : null}
            {homeDetail(app) ? (
              <Palette app={app} />
            ) : app.navigation.homePage() ? (
              <FeaturePage app={app} />
            ) : (
              <Dashboard app={app} />
            )}
          </View>
          {!workbench() && !rail(p.app) ? (
            <Sheet
              side="left"
              closeOnEscape={false}
              open={!!drawer()}
              onOpenChange={(e) => drawer.set(e.open ? current() : null)}
              accessibilityLabel="首页导航"
              backdropStyle={{ backgroundColor: "#11182752" }}
              popupStyle={{
                width: Math.min(280, windowSize().width - 72),
                backgroundColor: colors(app).paper + "f0",
                backdropFilter: "blur(16px)",
                boxShadow: "18px 0px 42px #0f172a2e",
              }}
            >
              <HomeRail app={app} close={dismiss} />
            </Sheet>
          ) : null}
        </View>
      )}
      {pick() ? (
        <SkinPicker
          shelf
          app={app}
          themesOnly={pick() === "theme"}
          close={close}
        />
      ) : null}
    </View>
  );
}
