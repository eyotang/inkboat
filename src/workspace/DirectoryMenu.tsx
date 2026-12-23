import { interfaceFont } from "../ui/typography";
import { Text, View, Scroll, windowSize } from "nsh";
import { Button, Dialog } from "nsh/base";
import type { ApplicationState } from "../state/application";
import type { WritingDirectory } from "../state/writingDirectory";
import { chapterCreated } from "../core/directoryOrder";
import { chapterWords } from "../core/wordCount";
import { sectionTitle } from "../core/sections";
import { feedback } from "../ui/Action";
import { colors } from "./Skin";

export function DirectoryMenu(p: {
  app: ApplicationState;
  directory: WritingDirectory;
}) {
  const app = p.app,
    m = p.directory,
    entry = m.menu()!;
  const item = entry.item,
    chapter = item?.kind === "chapter" ? item.rows[0].chapter : undefined;
  const created = chapter && chapterCreated(chapter);
  const time = created ? new Date(created) : null;
  const pair = (n: number) => String(n).padStart(2, "0");
  const date = time
    ? pair(time.getMonth() + 1) +
      "-" +
      pair(time.getDate()) +
      " " +
      pair(time.getHours()) +
      ":" +
      pair(time.getMinutes())
    : "未知时间";
  const words =
    item?.rows.reduce(
      (n, r) => n + chapterWords(r.chapter, app.desk.prefs()),
      0,
    ) ?? 0;
  const width = chapter ? 180 : 210;
  const height =
    entry.kind === "sort"
      ? 198
      : entry.kind === "files"
        ? 90
        : chapter
          ? 364
          : 284;
  const option = (
    label: string,
    run: () => void,
    action: "edit" | "read" | "delete" = "edit",
  ) => (
    <Button
      class={
        "h-9 justify-center px-4 rounded hover:bg-[#9e89781f] focus-visible:bg-[#9e89781f]" +
        feedback
      }
      onPress={() => m.act(run, action === "read")}
    >
      <Text
        class="text-sm"
        style={{
          fontFamily: interfaceFont,
          color: action === "delete" ? "#c24940" : colors(app).ink,
        }}
      >
        {label}
      </Text>
    </Button>
  );
  const line = () => <View class="h-px bg-[#b5aca0] dark:bg-[#665e56] my-1" />;
  return (
    <Dialog
      open
      animation="fade"
      accessibilityLabel="目录操作"
      backdropClass="bg-transparent"
      class={
        "rounded-lg border border-[#8d7d6533] shadow-lg " +
        (chapter ? "py-2" : "py-1")
      }
      style={{
        backgroundColor: colors(app).surface,
        width,
        marginLeft: Math.max(
          4,
          Math.min(entry.point.x, windowSize().width - width - 6),
        ),
        marginTop: Math.max(
          4,
          Math.min(entry.point.y, windowSize().height - height - 6),
        ),
      }}
      onOpenChange={(e) => {
        if (!e.open) m.menu.set(null);
      }}
    >
      <Scroll style={{ maxHeight: Math.min(height, windowSize().height - 24) }}>
        <View testID="directoryMenuBody" class={chapter ? "" : "px-1"}>
          {item ? (
            <View>
              <View class={"py-2 gap-1" + (chapter ? " px-4" : " px-3")}>
                <Text
                  class="font-medium text-sm line-clamp-1"
                  style={{
                    color: colors(app).ink,
                    fontFamily: interfaceFont,
                    lineHeight: 20,
                  }}
                >
                  {sectionTitle(item) || "未命名"}
                </Text>
                <Text
                  class="text-xs"
                  style={{
                    color: colors(app).secondary,
                    fontFamily: interfaceFont,
                    opacity: 0.8,
                    lineHeight: 16,
                  }}
                >
                  {chapter
                    ? "创建于 " + date + "\n"
                    : item.rows.length + "章　"}
                  {words}字
                </Text>
              </View>
              {line()}
              {chapter ? (
                <View>
                  {option("侧边栏打开", () => m.select(entry.index), "read")}
                  {!m.locked() ? (
                    <>
                      {option("编辑章节", () => app.order.info.show(item))}
                      {option("重命名", () => m.begin(entry.index))}
                      {option("提取章纲", () =>
                        app.order.info.show(item, true),
                      )}
                    </>
                  ) : null}
                </View>
              ) : !m.locked() ? (
                <View>
                  {option("重命名", () => app.order.info.show(item))}
                  {option("分卷简介", () => app.order.info.show(item))}
                  {line()}
                  {option("新建章节", () => m.add(item.volume))}
                </View>
              ) : null}
              {option("合并导出章节", () => m.exportRows(item), "read")}
              {chapter
                ? option("历史版本", () => m.history(entry.index), "read")
                : null}
              {!m.locked() ? (
                <>
                  {line()}
                  {option(
                    chapter ? "删除本章" : "删除本卷",
                    () => m.manage(item.kind, entry.index, true),
                    "delete",
                  )}
                </>
              ) : null}
            </View>
          ) : entry.kind === "sort" ? (
            <View>
              {option("当前卷按章节号排序", () => m.sort("current_title"))}
              {option("当前卷按创建时间排序", () => m.sort("current_create"))}
              {line()}
              {option("全书章节按章节号排序", () => m.sort("all_title"))}
              {option("分卷按卷号排序", () => m.sort("volume_title"))}
              {option("拖动卷章排序", () => {
                app.navigation.enter();
                app.order.expanded.set(true);
                app.navigation.panel.set(true);
              })}
            </View>
          ) : (
            <View>
              {!m.locked()
                ? option("导入", () =>
                    app.bookTransfer.openChapters(m.volume()),
                  )
                : null}
              {option("导出", () => m.exportRows(), "read")}
            </View>
          )}
        </View>
      </Scroll>
    </Dialog>
  );
}
