import { View, Text, Image, signal, computed, windowSize } from "nsh";
import { Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
import { Field } from "../ui/Field";
import { groupName, previewCover } from "../core/catalog";
import { bookLabel } from "../core/identity";
import { launch } from "./launch";

export function MyBooks(p: { app: ApplicationState }) {
  const app = p.app,
    { data, b } = app.session;
  type Book = ReturnType<typeof b>;
  const text = signal(""),
    group = signal<string | null>(null),
    tiles = signal(true),
    count = signal(12);
  const available = signal(windowSize().width-48);
  const grid = () => tiles() && available() >= 585;
  const label = (item: Book) => bookLabel(data(), item);
  const entries = computed(() => {
    const usage = new Map<string, number>();
    const q = text().trim().toLowerCase();
    const books = data().books.filter((item) => {
      const name = groupName(item);
      usage.set(name, (usage.get(name) ?? 0) + 1);
      return (
        (group() === null || group() === name) &&
        (!q ||
          [label(item), name, item.notes].some((s) =>
            s.toLowerCase().includes(q),
          ))
      );
    });
    return { books, usage };
  });
  const tabs = () => [
    { name: null, label: "全部作品", n: data().books.length },
    { name: "", label: "未分组", n: entries().usage.get("") ?? 0 },
    ...app.catalog
      .groups()
      .map((name) => ({
        name,
        label: name,
        n: entries().usage.get(name) ?? 0,
      })),
  ];
  const display = () => entries().books.slice(0, count());
  function navigate(item: Book, mode: "write" | "edit" | "manage" | "export") {
    const index = data().books.indexOf(item);
    if (index < 0 || !app.session.ready()) return;
    app.palette.toggle();
    app.desk.focus.set(false);
    app.navigation.typesetting.set(null);
    app.manuscript.selectBook(index);
    if (mode === "edit") app.navigation.section.set("设定");
    if (mode === "export") launch(app, "备份与恢复", true);
    if (mode === "manage") {
      app.navigation.leave();
      app.catalog.showManagement();
    }
  }
  return (
    <View class="gap-3 pb-8" onLayout={e=>available.set(e.bounds.size.width)}>
      <View class="flex-row flex-wrap gap-3 items-center">
        <Action
          label="创建作品"
          run={() => {
            app.palette.toggle();
            app.desk.focus.set(false);
            app.navigation.typesetting.set(null);
            app.manuscript.newBook();
          }}
        />
        <Action label="导入作品" run={() => launch(app, "备份与恢复", true)} />
        <Action
          label={"回收站 · " + data().trash.length}
          run={() => navigate(b(), "manage")}
        />
        {available() >= 585 ? (
          <Action
            label={grid() ? "列表查看" : "卡片查看"}
            run={() => tiles.set(!tiles())}
          />
        ) : null}
      </View>
      <View class="flex-row items-center gap-2">
        <Field
          grow
          testID="findBooks"
          placeholder="搜索书名、分组、简介或设定"
          value={text()}
          change={(v) => {
            text.set(v);
            count.set(12);
          }}
        />
        {text() ? (
          <Action
            label="清空搜索"
            run={() => {
              text.set("");
              count.set(12);
            }}
          />
        ) : null}
      </View>
      <View class="flex-row flex-wrap gap-3">
        {tabs().map((t) => (
          <Action
            label={(group() === t.name ? "● " : "") + t.label + " · " + t.n}
            run={() => {
              group.set(t.name);
              count.set(12);
            }}
          />
        ))}
      </View>
      <Text class="text-xs text-[#696356] dark:text-[#c8d6d3]">
        {entries().books.length
          ? "找到 " + entries().books.length + " 部作品"
          : "没有匹配作品"}
      </Text>
      <View class="flex-row flex-wrap gap-3">
        {display().map((item) => (
          <View
            class="gap-2 p-4 rounded-lg bg-[#f4f2eb] dark:bg-[#1b3333]"
            style={{
              width: grid()
                ? Math.floor(
                    (available() - 28) /
                      (available() >= 940 ? 3 : 2),
                  )
                : available()-4,
            }}
          >
            <Button
              class="flex-row gap-3 items-center"
              onPress={() => navigate(item, "write")}
            >
              {previewCover(item) ? (
                <Image
                  src={previewCover(item)}
                  style={{ width: 48, height: 66 }}
                />
              ) : null}
              <View class="flex-1 gap-2">
                <Text class="text-base font-bold text-[#29271e] dark:text-white">
                  {label(item)}
                </Text>
                <Text class="text-sm text-[#655e52] dark:text-[#d8d6ca]">
                  {groupName(item) || "未分组"} · {item.chapters.length} 章 ·{" "}
                  {app.navigation.total(item)} 字
                </Text>
                <Text class="text-sm text-[#655e52] dark:text-[#d8d6ca]">
                  {item.chapters[item.index]?.title || "暂无章节"}
                </Text>
              </View>
            </Button>
            <View class="flex-row flex-wrap gap-2">
              <Action label="编辑作品" run={() => navigate(item, "edit")} />
              <Action label="分组与封面" run={() => navigate(item, "manage")} />
              <Action label="导出作品" run={() => navigate(item, "export")} />
            </View>
          </View>
        ))}
      </View>
      {entries().books.length > count() ? (
        <Action label="加载更多作品" run={() => count.set(count() + 12)} />
      ) : null}
    </View>
  );
}
