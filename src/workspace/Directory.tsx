import {bookLabel} from "../core/identity";
import type { ApplicationState } from "../state/application";
import { View, Scroll, Text } from "nsh";
import { Button, Input } from "nsh/base";
import { Action, dark } from "../ui/Action";
import { splitTitle } from "../core/library";
export function Directory(p: { app: ApplicationState }) {
  const { b, c } = p.app.session;
  const {
    query,
    drawer,
    wide,
    visible,
    drawerClosed,
    matches,
  } = p.app.navigation;
  return (
    <View
      class={
        visible()
          ? wide()
            ? "w-[206px] bg-[#f5f3ec] dark:bg-[#193031] px-5 py-6 gap-4"
            : "flex-1 px-6 py-5 gap-4"
          : "hidden"
      }
    >
      <Text
        class="dark:text-[#faf7ef]"
        style={{ fontFamily: "Songti SC", fontSize: 22 }}
      >
        {bookLabel(p.app.session.data(),b())}
      </Text>
      <Input
        class="h-9 text-[#282621] dark:text-[#faf7ef] bg-white dark:bg-[#20393a] px-2"
        testID="bookSearch" placeholder="全书搜索"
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
                class="py-3"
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

      <Action
        label="新建章节"
        run={() => p.app.manuscript.newChapter()}
      />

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
