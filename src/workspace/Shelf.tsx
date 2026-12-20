import { QuickTools, HomePanel, HomeMenu } from "./Home";
import { bookLabel } from "../core/identity";
import type { ApplicationState } from "../state/application";
import { View, Scroll, Text, windowSize } from "nsh";
import { Button } from "nsh/base";
import { Manage } from "./Manage";
import { previewCover } from "../core/catalog";
import { Image } from "nsh";
import { Action, dark } from "../ui/Action";
export function Shelf(p: { app: ApplicationState }) {
  const { data, b, c } = p.app.session;
  const { total, enter } = p.app.navigation;
  const wide = () => windowSize().width >= 960;
  return (
    <Scroll class="flex-1">
      <View
        style={{
          width: Math.min(1136, windowSize().width - (wide() ? 80 : 40)),
          alignSelf: "center",
          paddingTop: wide() ? 40 : 20,
          paddingBottom: 68,
        }}
      >
        <View class="flex-row gap-8">
          <View class="flex-1 gap-4">
            <View class="flex-row items-center gap-3">
              <View class="w-5 h-[2px] bg-[#ac3929]" />
              <Text class="text-[#a33323] dark:text-[#d8d6ca] text-sm">
                上次写到
              </Text>
              <View class="flex-1" />
              <Action
                label={p.app.catalog.open() ? "收起管理" : "管理书架"}
                run={p.app.catalog.toggle}
              />
            </View>
            <View class="flex-row items-center gap-4">
              {previewCover(b()) ? (
                <Image
                  src={previewCover(b())}
                  style={{ width: 64, height: 88 }}
                />
              ) : null}
              <View class="flex-1 gap-3">
                <Text
                  style={{
                    fontFamily: "Songti SC",
                    fontSize: wide() ? 34 : 26,
                    color: dark() ? "#faf7ef" : "#221f19",
                  }}
                >
                  {bookLabel(data(), b())}
                </Text>
                <Text class="text-base text-[#4f4a40] dark:text-[#d8d6ca]">
                  {(c().title || "未命名章节").split("\n")[0]} ·{" "}
                  {b().chapters.length} 章 · {total(b())} 字
                </Text>
              </View>
              <Button class="bg-[#a63324] px-6 py-3 rounded-sm" onPress={enter}>
                <Text class="text-white text-base">继续写作</Text>
              </Button>
            </View>
            {p.app.catalog.open() ? <Manage app={p.app} /> : null}
            <QuickTools app={p.app} />
            <HomeMenu app={p.app} />
            {!wide() ? <HomePanel app={p.app} /> : null}
            <View class="mt-3 pb-3 border-b border-[#d8d3c8] dark:border-[#365252] flex-row items-center">
              <Text class="text-lg flex-1 dark:text-[#faf7ef]">其他作品</Text>
              <Text class="text-xs text-[#777166] dark:text-[#d8d6ca]">
                共 {p.app.catalog.others().length} 部
              </Text>
            </View>
            <Each of={p.app.catalog.others()}>
              {(row) => (
                <Button
                  class="flex-row py-5 items-center gap-4 border-b border-[#eae6dd] dark:border-[#365252]"
                  onPress={() => p.app.manuscript.selectBook(row().i)}
                >
                  <Text
                    style={{
                      fontFamily: "Songti SC",
                      fontSize: 21,
                      color: dark() ? "#faf7ef" : "#221f19",
                      flex: 1,
                    }}
                  >
                    {bookLabel(data(), row().item)}
                  </Text>
                  <Text class="flex-1 text-sm text-[#716b61] dark:text-[#d8d6ca]">
                    {row().item.chapters[row().item.index]?.title ?? "暂无章节"}
                  </Text>
                  <Text class="text-sm text-[#716b61] dark:text-[#d8d6ca]">
                    {total(row().item)} 字
                  </Text>
                </Button>
              )}
            </Each>
          </View>
          {wide() ? (
            <View style={{ width: 310 }}>
              <HomePanel app={p.app} />
            </View>
          ) : null}
        </View>
      </View>
    </Scroll>
  );
}
