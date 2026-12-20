import { bookLabel } from "../core/identity";
import type { ApplicationState } from "../state/application";
import { View, Scroll, Text } from "nsh";
import { Button, Input } from "nsh/base";
import { Action, dark } from "../ui/Action";
import { splitTitle } from "../core/library";
export function Directory(p: { app: ApplicationState }) {
  const { b, c } = p.app.session;
  const { query, drawer, wide, visible, drawerClosed, matches } =
    p.app.navigation;
  return (
    <View
      class={
        visible()
          ? wide()
            ? "w-[228px] border-r border-[#e3dfd5] dark:border-[#355051] bg-[#f5f3ec] dark:bg-[#193031] px-4 py-5 gap-4"
            : "flex-1 px-6 py-5 gap-4"
          : "hidden"
      }
    >
      <Text
        class="text-[#302d26] dark:text-[#faf7ef]"
        style={{ fontFamily: "Songti SC", fontSize: 22, numberOfLines: 2 }}
      >
        {bookLabel(p.app.session.data(), b())}
      </Text>
      <Input
        class="h-9 rounded-lg text-[#282621] dark:text-[#faf7ef] bg-white dark:bg-[#20393a] px-2"
        testID="bookSearch"
        placeholder="全书搜索"
        value={query()}
        onChange={(e) => query.set(e.value)}
      />
      <Scroll class="flex-1">
        <Each of={matches()}>
          {(row) => (
            <View>
              {row().i === 0 ||
              b().chapters[row().i - 1]?.volume !== row().item.volume ||
              query() ? (
                <Text class="text-xs text-[#797368] dark:text-[#d8d6ca] mt-2">
                  {row().item.volume}
                </Text>
              ) : null}
              <Button
                testID={"chapter-" + row().i}
                class={
                  row().i === b().index
                    ? "py-2 px-2 mt-1 rounded-md bg-[#f2e0d6] dark:bg-[#42332d]"
                    : "py-2 px-2 mt-1 rounded-md hover:bg-[#edeae1] dark:hover:bg-[#324747]"
                }
                onPress={() => p.app.manuscript.selectChapter(row().i)}
              >
                <View class="flex-row gap-2">
                  {splitTitle(row().item.title).number ? (
                    <Text
                      style={{
                        fontSize: 14,
                        lineHeight: 23,
                        color:
                          row().i === b().index
                            ? dark()
                              ? "#ff7353"
                              : "#ae3624"
                            : dark()
                              ? "#faf7ef"
                              : "#514d44",
                      }}
                    >
                      {splitTitle(row().item.title).number}
                    </Text>
                  ) : null}
                  <Text
                    class="flex-1"
                    style={{
                      fontSize: 14,
                      lineHeight: 23,
                      color:
                        row().i === b().index
                          ? dark()
                            ? "#ff7353"
                            : "#ae3624"
                          : dark()
                            ? "#faf7ef"
                            : "#514d44",
                    }}
                  >
                    {splitTitle(row().item.title).name}
                  </Text>
                </View>
              </Button>
            </View>
          )}
        </Each>
      </Scroll>

      <Button
        class="py-2 rounded-lg items-center bg-[#214c46] hover:bg-[#153c36] dark:bg-[#33655d]"
        onPress={() => p.app.manuscript.newChapter()}
      >
        <Text class="text-sm text-white">新建章节</Text>
      </Button>

      {!wide() ? (
        <Action
          label="返回写作"
          run={() => {
            drawer.set(false);
            drawerClosed.set(true);
          }}
        />
      ) : null}
    </View>
  );
}
