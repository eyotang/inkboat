import { interfaceFont } from "../ui/typography";
import { Scroll, Text, View, signal, windowSize } from "nsh";
import { Button } from "nsh/base";
import { bookLabel } from "../core/identity";
import type { Library } from "../core/library";
import { themes } from "../core/skin";
import type { ApplicationState } from "../state/application";
import { Action, dark, feedback } from "../ui/Action";
import { BookCover, BookIcon, bookDate, inkSheen } from "./BookArt";

const serif = { fontFamily: interfaceFont };
const pageSize = 10;

export type DeletedBook = Library["trash"][number];
export function BookRecycle(p: {
  app: ApplicationState;
  removal: () => DeletedBook | null;
  choose: (entry: DeletedBook | null) => void;
}) {
  const {
    session: { data },
    catalog,
    navigation,
  } = p.app;
  const theme = () => themes[dark() ? "dark" : p.app.desk.prefs().paperTone];
  const offset = signal(0);
  const pages = () => Math.ceil(data().trash.length / pageSize);
  const current = () => Math.max(0, Math.min(offset(), pages() - 1));
  const start = () => current() * pageSize;
  const rows = () => data().trash.slice(start(), start() + pageSize);
  const notice = signal("");
  function purge() {
    const entry = p.removal();
    if (!entry) return;
    notice.set(
      catalog.purgeBook(entry)
        ? "已从当前书库彻底删除"
        : "回收站已变化，请重新确认",
    );
    offset.set(current());
    p.choose(null);
  }
  return (
    <View class="shrink">
      {p.removal() ? (
        <View class="shrink">
          <Scroll class="shrink">
            <View class="gap-2 px-3.5 py-4">
              <Text
                class="text-sm"
                style={{ ...serif, color: theme().ink, lineHeight: 23 }}
              >
                {"确定要彻底删除《" +
                  bookLabel(data(), p.removal()!.book) +
                  "》吗？章节正文、历史版本、参考资料和 AI 问答记录将一并删除，无法从回收站恢复。"}
              </Text>
              <Text
                class="text-sm font-bold"
                style={{
                  ...serif,
                  color: dark() ? "#ffbda6" : "#9d3120",
                  lineHeight: 22,
                }}
              >
                从当前书库彻底删除，已有备份及独立附件保留
              </Text>
            </View>
          </Scroll>
          <View class="flex-row gap-3 justify-end items-center px-3.5 py-3 border-t border-[#998e7840]">
            <Action label="再想想" run={() => p.choose(null)} />
            <Action label="确认彻底删除" tone="destructive" run={purge} />
          </View>
        </View>
      ) : (
        <View
          class="shrink gap-4 px-3.5 py-3"
          style={{
            minHeight: Math.max(0, Math.min(324, windowSize().height - 90)),
          }}
        >
          {notice() ? (
            <Text
              class="text-sm"
              style={{ ...serif, color: theme().secondary }}
            >
              {notice()}
            </Text>
          ) : null}
          <Scroll
            class="grow shrink"
            style={{
              maxHeight: Math.max(64, Math.min(500, windowSize().height - 160)),
            }}
          >
            {data().trash.length ? (
              <View class="px-1">
                {rows().map((entry, index) => (
                  <View
                    class={
                      "flex-row gap-3 items-center px-3 py-3 hover:bg-[#998e7810] " +
                      (index ? "border-t border-[#998e7840]" : "")
                    }
                  >
                    <BookCover
                      item={entry.book}
                      width={40}
                      app={p.app}
                      location="trash"
                    />
                    <View class="flex-1 gap-1">
                      <Text
                        class="text-sm font-bold line-clamp-1"
                        style={{ ...serif, color: theme().ink }}
                      >
                        {bookLabel(data(), entry.book)}
                      </Text>
                      <View class="flex-row flex-wrap items-center gap-2">
                        <Text
                          class="text-xs px-1.5 py-0.5 rounded bg-[#998e7820]"
                          style={{ color: theme().secondary }}
                        >
                          {entry.book.profile?.category || "未分类"}
                        </Text>
                        <Text
                          class="text-xs"
                          style={{ color: theme().secondary }}
                        >
                          {navigation.total(entry.book) + " 字"}
                        </Text>
                      </View>
                      <View class="flex-row items-center gap-1">
                        <BookIcon icon="clock" size={12} />
                        <Text
                          class="text-xs flex-1"
                          style={{ ...serif, color: theme().secondary }}
                        >
                          {"删除时间：" + bookDate(entry.recycledAt ?? 0)}
                        </Text>
                      </View>
                      {catalog.sharedArchive(entry) ? (
                        <Text
                          class="text-xs"
                          style={{
                            ...serif,
                            color: theme().secondary,
                            lineHeight: 18,
                          }}
                        >
                          同批作品需一起导出为砚舟 ZIP 或
                          SQLite，不能单独彻底删除。请在导出前恢复同批作品。
                        </Text>
                      ) : null}
                    </View>
                    <View
                      class={
                        windowSize().width < 580 ? "gap-2" : "flex-row gap-2"
                      }
                    >
                      <Button
                        class={
                          "flex-row gap-1.5 items-center justify-center rounded-md px-3 h-8 hover:opacity-80" +
                          feedback
                        }
                        style={{
                          backgroundColor: theme().accent,
                          backgroundImage: inkSheen,
                        }}
                        accessibilityLabel="恢复作品"
                        onPress={() => {
                          const index = data().trash.indexOf(entry);
                          if (index >= 0) catalog.restore(index);
                          notice.set("");
                          offset.set(current());
                        }}
                      >
                        <BookIcon icon="restore" size={12} color="#ffffff" />
                        <Text
                          class="text-[13px] text-white font-bold"
                          style={serif}
                        >
                          恢复
                        </Text>
                      </Button>
                      <Button
                        disabled={catalog.sharedArchive(entry)}
                        class={
                          "flex-row gap-1.5 items-center justify-center rounded-md px-3 h-8 " +
                          (catalog.sharedArchive(entry)
                            ? "bg-[#78716a] opacity-60"
                            : "bg-[#bf3931] hover:opacity-80" + feedback)
                        }
                        onPress={() => {
                          if (!catalog.sharedArchive(entry)) p.choose(entry);
                        }}
                      >
                        <BookIcon icon="trash" size={12} color="#ffffff" />
                        <Text
                          class="text-[13px] text-white font-bold"
                          style={serif}
                        >
                          彻底删除
                        </Text>
                      </Button>
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <View
                class="h-[300px] items-center justify-center"
                accessibilityLabel="回收站暂无作品"
              >
                <View class="w-20 h-20 items-center justify-center rounded-full bg-[#998e781c] opacity-60 mb-5">
                  <BookIcon icon="trash" size={36} />
                </View>
                <Text
                  class="text-lg font-bold mb-2"
                  style={{ ...serif, color: theme().ink }}
                >
                  回收站空空如也
                </Text>
                <Text
                  class="text-sm"
                  style={{ ...serif, color: theme().secondary }}
                >
                  落红不是无情物，化作春泥更护花
                </Text>
              </View>
            )}
          </Scroll>
          {pages() ? (
            <View class="flex-row items-center justify-center gap-2">
              <Button
                class={
                  "rounded-md w-7 h-7 justify-center items-center hover:bg-[#998e7820]" +
                  feedback
                }
                disabled={!current()}
                accessibilityLabel="上一页"
                onPress={() => offset.set(current() - 1)}
              >
                <Text class="text-sm" style={{ color: theme().secondary }}>
                  ‹
                </Text>
              </Button>
              <Text
                class="text-xs font-bold text-white rounded px-2 py-1"
                style={{ backgroundColor: theme().accent }}
              >
                {pages() === 1 ? "1" : current() + 1 + " / " + pages()}
              </Text>
              <Button
                class={
                  "rounded-md w-7 h-7 justify-center items-center hover:bg-[#998e7820]" +
                  feedback
                }
                disabled={current() + 1 >= pages()}
                accessibilityLabel="下一页"
                onPress={() => offset.set(current() + 1)}
              >
                <Text class="text-sm" style={{ color: theme().secondary }}>
                  ›
                </Text>
              </Button>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}
