import { View, Scroll, Text, Image, windowSize } from "nsh";
import { Button } from "nsh/base";
import { QuickTools, HomePanel } from "./Home";
import { HomeRail, railWidth, rail } from "./HomeRail";
import { Palette } from "../overlays/Palette";
import { launch } from "../overlays/launch";
import { bookLabel } from "../core/identity";
import type { ApplicationState } from "../state/application";
import { Manage } from "./Manage";
import { previewCover, groupName } from "../core/catalog";
import { Action, dark } from "../ui/Action";
import { Glyph } from "./Glyph";
import wash from "../../assets/desk/ink.jpg";
import mark from "../../assets/brand/inkboat-mark-small.svg";

type Props = { app: ApplicationState };
export const homeDetail = (app: ApplicationState) =>
  app.navigation.shelf() &&
  app.palette.visible() &&
  app.palette.fromHome() &&
  !!app.palette.detail();
const short = () => windowSize().height < 570;
const columns = () => windowSize().width - railWidth() >= 920;
function BookCover(p: Props) {
  const { b } = p.app.session;
  return (
    <View
      class="overflow-hidden rounded-md bg-[#dfdecf]"
      style={{ width: short() ? 58 : 94, height: short() ? 84 : 136 }}
    >
      {previewCover(b()) ? (
        <Image
          class="absolute inset-0"
          src={previewCover(b())}
          style={{ objectFit: "cover" }}
        />
      ) : (
        <View class="flex-1 overflow-hidden">
          <Image
            class="absolute inset-0"
            src={wash}
            style={{
              objectFit: "cover",
              objectPosition: "left bottom",
              opacity: 0.86,
            }}
          />
          <View class="absolute left-0 top-0 bottom-0 w-1 bg-[#2d514d]" />
          <View class="absolute right-2 top-2 bg-[#fffdf3] px-1 py-1 border border-[#b6a983]">
            <Text
              style={{
                fontFamily: "Songti SC",
                fontSize: short() ? 11 : 15,
                lineHeight: short() ? 12 : 17,
                color: "#252820",
              }}
            >
              {Array.from(b().name.replace(/\s/g, ""))
                .slice(0, short() ? 4 : 6)
                .join("\n")}
            </Text>
          </View>
          <Image
            src={mark}
            class="absolute left-3 bottom-3"
            style={{ width: 16, height: 16 }}
          />
        </View>
      )}
    </View>
  );
}
function Resume(p: Props) {
  const { data, b, c } = p.app.session;
  const { total, enter } = p.app.navigation;
  return (
    <View
      class="bg-[#fffefa] dark:bg-[#1b3333] border border-[#e7e3d9] dark:border-[#355051] rounded-xl"
      style={{ gap: short() ? 6 : 14, padding: short() ? 12 : 20 }}
    >
      <View class="flex-row items-center gap-2">
        <Glyph name="books" size={19} />
        <Text class="text-base font-bold flex-1 text-[#2c2921] dark:text-[#fffefa]">
          我的书架
        </Text>
        <Action
          label={p.app.catalog.open() ? "收起管理" : "管理书架"}
          run={p.app.catalog.toggle}
        />
        {p.app.appearance.homeShown("我的作品") ? (
          <Button
            class="flex-row items-center gap-1 rounded-md py-2 hover:bg-[#f4f0e9] dark:hover:bg-[#304746]"
            onPress={() => launch(p.app, "我的作品", true)}
          >
            <Text class="text-sm text-[#94402e] dark:text-[#ffb39b]">
              全部作品
            </Text>
            <Glyph name="right" size={13} />
          </Button>
        ) : null}
      </View>
      <View
        class="flex-row gap-4 items-center rounded-lg bg-[#f7f5ef] dark:bg-[#233e3e]"
        style={{ padding: short() ? 9 : 16 }}
      >
        <BookCover app={p.app} />
        <View class="flex-1" style={{ gap: short() ? 5 : 11 }}>
          <Text class="text-xs text-[#9e402c] dark:text-[#ffb39b]">
            上次写到
          </Text>
          <Text
            style={{
              numberOfLines: 1,
              fontFamily: "Songti SC",
              fontSize: short() ? 21 : 25,
              color: dark() ? "#faf7ef" : "#25241f",
            }}
          >
            {bookLabel(data(), b())}
          </Text>
          <Text class="line-clamp-1 text-sm text-[#5b564b] dark:text-[#e4e0d5]">
            {c().title.split("\n")[0] || "未命名章节"}
          </Text>
          {!short() ? (
            <Text class="line-clamp-1 text-xs text-[#736d61] dark:text-[#c2d1cd]">
              {groupName(b()) || c().volume} · {b().chapters.length} 章 ·{" "}
              {total(b())} 字
            </Text>
          ) : null}
        </View>
        <Button
          class="flex-row gap-2 items-center rounded-lg bg-[#a53c29] hover:bg-[#8b3121] active:opacity-80 px-4 py-3"
          onPress={enter}
        >
          <Glyph name="write" size={16} color="#ffffff" />
          <Text class="text-white text-sm font-bold">继续写作</Text>
        </Button>
      </View>
      {p.app.catalog.open() ? <Manage app={p.app} /> : null}
    </View>
  );
}
function OtherBooks(p: Props) {
  const { data } = p.app.session;
  const { total } = p.app.navigation;
  return (
    <View class="rounded-xl bg-[#fffefa] dark:bg-[#1b3333] border border-[#e7e3d9] dark:border-[#355051] p-4">
      <Text class="font-bold text-base text-[#312e26] dark:text-[#faf7ef] mb-2">
        其他作品
      </Text>
      <Each of={p.app.catalog.others()}>
        {(row) => (
          <Button
            class="flex-row py-3 px-2 items-center gap-3 rounded-lg hover:bg-[#f5f2e9] dark:hover:bg-[#283f3f]"
            onPress={() => p.app.manuscript.selectBook(row().i)}
          >
            <Glyph name="books" />
            <Text class="flex-1 text-base text-[#322e26] dark:text-[#fbf7ed]">
              {bookLabel(data(), row().item)}
            </Text>
            <Text class="line-clamp-1 flex-1 text-sm text-[#716b61] dark:text-[#d8d6ca]">
              {row().item.chapters[row().item.index]?.title ?? "暂无章节"}
            </Text>
            <Text class="text-sm text-[#716b61] dark:text-[#d8d6ca]">
              {total(row().item)} 字
            </Text>
            <Glyph name="right" size={14} />
          </Button>
        )}
      </Each>
    </View>
  );
}
export function Shelf(p: Props) {
  const hour = new Date().getHours();
  const greeting =
    hour < 6
      ? "夜深了"
      : hour < 12
        ? "上午好"
        : hour < 18
          ? "下午好"
          : "晚上好";
  return (
    <View class="flex-1 flex-row bg-[#f5f2e9] dark:bg-[#102525]">
      <Image
        class="absolute inset-0"
        src={wash}
        style={{
          objectFit: "cover",
          opacity: dark() ? 0.055 : 0.5,
          pointerEvents: "none",
        }}
      />
      {rail() ? <HomeRail app={p.app} /> : null}
      <View class="flex-1">
        {homeDetail(p.app) ? (
          <Palette app={p.app} />
        ) : (
          <Scroll class="flex-1">
            <View
              style={{
                width: Math.min(
                  1190,
                  windowSize().width - railWidth() - (rail() ? 56 : 32),
                ),
                alignSelf: "center",
                paddingTop: short() ? 10 : 26,
                paddingBottom: 48,
                gap: short() ? 10 : 20,
              }}
            >
              {!short() ? (
                <View class="flex-row items-center gap-3">
                  <Text
                    style={{
                      fontFamily: "Songti SC",
                      fontSize: 27,
                      color: dark() ? "#f6f4eb" : "#302e26",
                    }}
                  >
                    {greeting}，创作者。
                  </Text>
                </View>
              ) : null}
              <View class="flex-row gap-5">
                <View class="flex-1" style={{ gap: short() ? 10 : 20 }}>
                  <Resume app={p.app} />
                  <QuickTools app={p.app} />
                  {p.app.catalog.others().length ? (
                    <OtherBooks app={p.app} />
                  ) : null}
                  {!rail() ? <HomeRail app={p.app} /> : null}
                  {!columns() ? <HomePanel app={p.app} /> : null}
                </View>
                {columns() ? (
                  <View
                    style={{ width: windowSize().width >= 1280 ? 336 : 300 }}
                  >
                    <HomePanel app={p.app} />
                  </View>
                ) : null}
              </View>
            </View>
          </Scroll>
        )}
      </View>
    </View>
  );
}
