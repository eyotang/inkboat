import type { ApplicationState } from "../state/application";
import { View, Scroll, Text, windowSize } from "nsh";
import { Button } from "nsh/base";
import { dark } from "../ui/Action";
export function Shelf(p: { app: ApplicationState }) {
  const { data, b, c } = p.app.session;
  const { total, enter } = p.app.navigation;
  return (
    <Scroll class="flex-1">
      <View
        style={{
          width: Math.min(850, windowSize().width - 64),
          alignSelf: "center",
          paddingTop: 56,
        }}
      >
        <View class="flex-row items-center gap-3">
          <View class="w-5 h-[2px] bg-[#ac3929]" />
          <Text class="text-[#a33323] dark:text-[#d8d6ca] text-sm">
            上次写到
          </Text>
        </View>
        <View class="mt-6 flex-row items-center gap-4">
          <View class="flex-1 gap-3">
            <Text
              style={{
                fontFamily: "Songti SC",
                fontSize: 38,
                color: dark() ? "#faf7ef" : "#221f19",
              }}
            >
              {b().name || "未命名作品"}
            </Text>
            <Text class="text-base text-[#4f4a40] dark:text-[#d8d6ca]">
              {c().title || "未命名章节"}
            </Text>
          </View>
          <Button class="bg-[#a63324] px-6 py-3 rounded-sm" onPress={enter}>
            <Text class="text-white text-base">继续写作</Text>
          </Button>
        </View>
        <Text class="text-sm text-[#797366] dark:text-[#d8d6ca] mt-5">
          {b().chapters.length} 章　·　{total(b())} 字
        </Text>
        <View class="mt-14 pb-3 border-b border-[#d8d3c8] dark:border-[#365252] flex-row items-center">
          <Text class="text-lg flex-1 dark:text-[#faf7ef]">其他作品</Text>
          <Text class="text-xs text-[#777166] dark:text-[#d8d6ca]">
            共 {data().books.length - 1} 部
          </Text>
        </View>
        <Each
          of={data()
            .books.map((item, i) => ({ item, i }))
            .filter((x) => x.i !== data().index)}
        >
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
                {row().item.name || "未命名作品"}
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
    </Scroll>
  );
}
