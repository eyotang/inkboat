import horizontal from "./assets/brand/inkboat-horizontal.svg";
import horizontalDark from "./assets/brand/inkboat-horizontal-reverse.svg";
import small from "./assets/brand/inkboat-mark-small.svg";
import smallDark from "./assets/brand/inkboat-mark-small-reverse.svg";
import process from "process";
import { readFile, writeFile, rename, mkdir } from "fs/promises";
import { stats, ranking, clickWave } from "./tools";
import {
  Image,
  colorScheme,
  mount,
  signal,
  Sound,
  windowSize,
  Text,
  View,
  Scroll,
  Storage,
} from "nsh";
import { Window } from "nsh/desktop";
import { Button, Input, TextView, Tooltip } from "nsh/base";
import {
  initial,
  decode,
  chapter,
  book,
  count,
  snapshot,
  replace,
  write,
  move,
} from "./library";

const dark = () => colorScheme() === "dark";
function Action(p: { label: string; run: () => void }) {
  return (
    <Button class="py-2 px-1" onPress={() => p.run()}>
      <Text class="text-sm text-[#504c44] dark:text-[#d8d6ca]">{p.label}</Text>
    </Button>
  );
}
function splitTitle(title: string) {
  const match =
    /^(第[零〇一二三四五六七八九十百千万两0-9]+章)[ 　]+(.*)$/u.exec(title);
  return match
    ? { number: match[1], name: match[2] }
    : { number: "", name: title };
}
function App() {
  const key = "library.v1";
  const data = signal(initial()),
    status = signal("正在读取"),
    ready = signal(false);
  const query = signal(""),
    replacement = signal("");
  const b = () => data().books[data().index];
  const c = () => b().chapters[b().index];
  const panel = signal(false),
    drawer = signal(false),
    buffer = signal(""),
    message = signal("");
  const shelf = signal(true);
  const wide = () => windowSize().width >= 1100;
  const section = signal("");
  const visible = () => drawer() || (!drawerClosed() && wide());
  const drawerClosed = signal(false);
  const total = (x: ReturnType<typeof book>) =>
    x.chapters.reduce((n, y) => n + count(y.body), 0);
  function enter() {
    shelf.set(false);
    section.set("");
    panel.set(false);
    drawer.set(false);
    query.set("");
  }
  function toggle(name: string) {
    drawer.set(false);
    section.set(section() === name ? "" : name);
    panel.set(false);
  }
  const failed = () => status().includes("失败") || status().includes("禁止");

  let sound: Sound | undefined;
  let revision = 0;
  let completion: number | undefined;
  function append() {
    if (!ready()) return;
    try {
      const imported = decode(buffer());
      edit(() => {
        data().index = data().books.length;
        data().books.push(...imported.books);
      });
      message.set("已追加作品，未覆盖原稿");
    } catch {
      message.set("格式错误，未导入");
    }
  }
  const backupPath = process.dataDir + "/inkboat-recovery.json";
  async function readCopy() {
    const copy = await Storage.getItem(key + ".backup");
    if (copy === "@file" && process.dataDir)
      return readFile(backupPath, "utf8");
    return copy;
  }
  let pending = Promise.resolve();
  async function saveCopy(raw: string, id: number) {
    try {
      await Storage.setItem(key + ".backup", raw);
    } catch {
      if (!process.dataDir) throw Error();
      await mkdir(process.dataDir, { recursive: true });
      await writeFile(backupPath + ".tmp", raw);
      await rename(backupPath + ".tmp", backupPath);
      if (id === revision) await Storage.setItem(key + ".backup", "@file");
    }
  }
  Storage.getItem(key)
    .then(async (raw) => {
      try {
        if (raw == null) {
          const backup = await readCopy();
          if (backup != null) throw Error();
        }
        data.set(decode(raw));
      } catch {
        const copy = await readCopy();
        if (!copy) throw Error();
        data.set(decode(copy));
        ready.set(true);
        status.set("已恢复备份");
        return;
      }
      ready.set(true);
      status.set(raw == null ? "尚未写入" : "已保存");
    })
    .catch(() => status.set("读取失败，已禁止写入"));
  function edit(change: () => void) {
    if (!ready()) return;
    change();
    data.set({ ...data() });
    const id = ++revision;
    clearTimeout(completion);
    if (!failed()) status.set("保存中");
    const raw = JSON.stringify(data());
    Storage.setItem(key, raw).then(
      () => {
        if (id === revision) {
          completion = setTimeout(() => {
            if (id === revision) status.set("已保存");
          }, 220);
          pending = pending
            .then(async () => {
              if (id === revision) await saveCopy(raw, id);
            })
            .catch(() => {
              if (id === revision) {
                clearTimeout(completion);
                status.set("已保存 · 副本写入失败");
              }
            });
        }
      },
      () => {
        if (id === revision) status.set("保存失败，请复制备份");
      },
    );
  }
  const matches = () =>
    b()
      .chapters.map((item, i) => ({ item, i }))
      .filter(
        ({ item }) =>
          item.title.includes(query()) || item.body.includes(query()),
      );

  return (
    <View class="flex-1 bg-[#fcfbf7] dark:bg-[#122526]">
      <View class="flex-row items-center px-3 h-14 border-b border-[#e8e5dc] dark:border-[#365252] gap-1">
        {shelf() ? (
          <Image
            accessibilityLabel="砚舟"
            src={dark() ? horizontalDark : horizontal}
            style={{ width: (40 * 3330) / 1254, height: 40 }}
          />
        ) : (
          <View class="flex-row gap-1 items-center">
            <Button
              class="flex-row items-center gap-1 py-2"
              onPress={() => shelf.set(true)}
            >
              <Image
                src={dark() ? smallDark : small}
                style={{
                  width:
                    windowSize().width < 640
                      ? 16
                      : windowSize().width < 1100
                        ? 20
                        : 24,
                  height:
                    windowSize().width < 640
                      ? 16
                      : windowSize().width < 1100
                        ? 20
                        : 24,
                }}
              />
              <Text class="text-sm text-[#504c44] dark:text-[#d8d6ca]">
                书架
              </Text>
            </Button>
            <Action
              label="目录"
              run={() => {
                if (wide()) {
                  drawer.set(false);
                  drawerClosed.set(!drawerClosed());
                } else drawer.set(!drawer());
              }}
            />
          </View>
        )}
        <View class="flex-1" />
        {shelf() ? (
          <Action
            label="新建作品"
            run={() => {
              edit(() => {
                data().index =
                  data().books.push(book(data().books.length + 1)) - 1;
              });
              enter();
              section.set("设定");
            }}
          />
        ) : (
          <View class="flex-row gap-2">
            <Action label="设定" run={() => toggle("设定")} />
            <Action label="替换" run={() => toggle("替换")} />
            <Action label="历史" run={() => toggle("历史")} />
            <Action
              label="工具"
              run={() => {
                drawer.set(false);
                panel.set(!panel());
                section.set("");
              }}
            />
          </View>
        )}
      </View>
      {failed() ? (
        <Text class="bg-[#a42f23] p-2 text-white font-bold">{status()}</Text>
      ) : null}
      {shelf() ? (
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
                  onPress={() => {
                    edit(() => {
                      data().index = row().i;
                    });
                    enter();
                  }}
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
                    {row().item.chapters[row().item.index].title}
                  </Text>
                  <Text class="text-sm text-[#716b61] dark:text-[#d8d6ca]">
                    {total(row().item)} 字
                  </Text>
                </Button>
              )}
            </Each>
          </View>
        </Scroll>
      ) : (
        <View class="flex-1 flex-row">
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
              {b().name}
            </Text>
            <Input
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
                      tooltip={
                        <Tooltip>
                          <Text class="dark:text-[#faf7ef]">
                            {row().item.title}
                          </Text>
                        </Tooltip>
                      }
                      class="py-3"
                      onPress={() => {
                        edit(() => {
                          b().index = row().i;
                        });
                        drawer.set(false);
                        section.set("");
                        panel.set(false);
                      }}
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
              run={() =>
                edit(() => {
                  const next = chapter(b().chapters.length + 1);
                  next.volume = c().volume;
                  b().chapters.splice(++b().index, 0, next);
                  query.set("");
                  drawer.set(false);
                })
              }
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
          <View class={visible() && !wide() ? "hidden" : "flex-1 items-center"}>
            <View
              class="flex-1 py-5 gap-3"
              style={{
                width: Math.min(
                  726,
                  windowSize().width - (visible() ? 206 : 0) - 48,
                ),
              }}
            >
              {panel() ? (
                <Scroll class="flex-1">
                  <View class="gap-3">
                    <Text class="dark:text-[#faf7ef]">
                      当前章所属卷 · 同名归组
                    </Text>
                    <Input
                      value={c().volume}
                      onChange={(e) =>
                        edit(() => {
                          c().volume = e.value;
                        })
                      }
                    />
                    <View class="flex-row gap-2">
                      <Action
                        label="卷上移"
                        run={() => edit(() => move(b(), -1, true))}
                      />
                      <Action
                        label="卷下移"
                        run={() => edit(() => move(b(), 1, true))}
                      />
                    </View>
                    <View class="flex-row gap-2">
                      <Action
                        label="章上移"
                        run={() => edit(() => move(b(), -1))}
                      />
                      <Action
                        label="章下移"
                        run={() => edit(() => move(b(), 1))}
                      />
                    </View>
                    <Action
                      label="切换打字音"
                      run={async () => {
                        try {
                          sound = sound
                            ? undefined
                            : await Sound.load(clickWave());
                          message.set(sound ? "音效开启" : "音效关闭");
                        } catch {
                          message.set("无法加载音效");
                        }
                      }}
                    />
                    <Text class="dark:text-[#faf7ef]">{message()}</Text>
                    <View class="flex-row gap-2">
                      <Action
                        label="导出 JSON"
                        run={() => buffer.set(JSON.stringify(data()))}
                      />
                      <Action label="追加导入" run={append} />
                    </View>
                    <Input
                      multiline
                      class="dark:text-[#faf7ef] h-32 bg-white dark:bg-[#20393a]"
                      placeholder="粘贴 JSON 或复制备份"
                      value={buffer()}
                      onChange={(e) => buffer.set(e.value)}
                    />
                    <Action
                      label="生成续写提示词（离线）"
                      run={() =>
                        buffer.set(
                          "根据设定：" +
                            b().notes +
                            "，接续以下章节，先列冲突再写下文。\n" +
                            c().body,
                        )
                      }
                    />
                    <Text class="dark:text-[#faf7ef]">写作日历 · 每日新增</Text>
                    <Text class="dark:text-[#faf7ef]">{stats(data())}</Text>
                    <Text class="dark:text-[#faf7ef]">本地作品字数榜</Text>
                    <Text class="dark:text-[#faf7ef]">{ranking(data())}</Text>
                    <Text class="dark:text-[#faf7ef]">Markdown 预览</Text>
                    <TextView markdown={c().body} />
                  </View>
                </Scroll>
              ) : (
                <View class="flex-1">
                  {section() === "设定" ? (
                    <View class="gap-2 pb-4">
                      <Text class="dark:text-[#faf7ef]">作品名</Text>
                      <Input
                        class="h-9"
                        placeholder="作品名"
                        value={b().name}
                        onChange={(e) =>
                          edit(() => {
                            b().name = e.value;
                          })
                        }
                      />
                      <Text class="dark:text-[#faf7ef]">完整章题</Text>
                      <Input
                        placeholder="含章号的章题"
                        value={c().title}
                        onChange={(e) =>
                          edit(() => {
                            c().title = e.value;
                          })
                        }
                      />
                      <Text class="dark:text-[#faf7ef]">作品设定</Text>
                      <Input
                        class="dark:text-[#faf7ef] h-24 bg-white dark:bg-[#20393a] p-2"
                        multiline
                        placeholder="人物与大纲"
                        value={b().notes}
                        onChange={(e) =>
                          edit(() => {
                            b().notes = e.value;
                          })
                        }
                      />
                    </View>
                  ) : null}
                  {section() === "替换" ? (
                    <View class="gap-2">
                      <Input
                        class="dark:text-[#faf7ef] h-9 border-b border-[#aaa397]"
                        testID="find"
                        placeholder="查找正文"
                        value={query()}
                        onChange={(e) => query.set(e.value)}
                      />
                      <View class="flex-row gap-2 items-center flex-wrap">
                        <Input
                          class="dark:text-[#faf7ef] flex-1 h-9 border-b border-[#aaa397]"
                          testID="replacement"
                          placeholder="替换为"
                          value={replacement()}
                          onChange={(e) => replacement.set(e.value)}
                        />
                        <Action
                          label="本章替换"
                          run={() =>
                            edit(() => replace(c(), query(), replacement()))
                          }
                        />
                      </View>
                    </View>
                  ) : null}
                  {section() === "历史" ? (
                    <View>
                      <View class="flex-row gap-4 items-center">
                        <Text class="dark:text-[#faf7ef]">
                          已留存 {c().history.length} 版
                        </Text>
                        <Action
                          label="留存版本"
                          run={() => edit(() => snapshot(c()))}
                        />
                        <Action
                          label="恢复上版"
                          run={() =>
                            edit(() => {
                              if (c().history.length) {
                                const before = c().body;
                                c().body = c().history.shift()!;
                                c().history.push(before);
                                c().saved = 0;
                              }
                            })
                          }
                        />
                      </View>
                    </View>
                  ) : null}
                  <Text class="text-xs text-[#81796d] dark:text-[#d8d6ca] mt-3 mb-3">
                    {b().name}　 /　 {c().volume}
                  </Text>
                  <View class="flex-row gap-4">
                    {splitTitle(c().title).number ? (
                      <Text
                        style={{
                          fontFamily: "Songti SC",
                          fontSize: wide() ? 26 : 21,
                          lineHeight: 33,
                          color: dark() ? "#faf7ef" : "#211e19",
                        }}
                      >
                        {splitTitle(c().title).number}
                      </Text>
                    ) : null}
                    <Input
                      style={{
                        flex: 1,
                        fontFamily: "Songti SC",
                        fontSize: wide() ? 26 : 21,
                        color: dark() ? "#faf7ef" : "#211e19",
                        height: 68,
                        lineHeight: 33,
                      }}
                      multiline
                      testID="chapterTitle"
                      placeholder="章节名"
                      value={splitTitle(c().title).name}
                      onChange={(e) =>
                        edit(() => {
                          const prefix = splitTitle(c().title).number;
                          c().title = prefix
                            ? prefix + "　" + e.value
                            : e.value;
                        })
                      }
                    />
                  </View>
                  <Input
                    class="flex-1"
                    style={{
                      fontSize: 19,
                      lineHeight: 34,
                      color: dark() ? "#faf7ef" : "#282621",
                    }}
                    multiline
                    testID="draft"
                    placeholder="开始写作"
                    value={c().body}
                    onChange={(e) =>
                      edit(() => {
                        write(c(), e.value);
                        sound?.play();
                      })
                    }
                  />
                </View>
              )}
              <View class="flex-row items-center">
                <Text class="text-xs text-[#827c70] dark:text-[#d8d6ca]">
                  本章 {count(c().body)} 字 · 全书{" "}
                  {b().chapters.reduce((n, x) => n + count(x.body), 0)} 字
                </Text>
                <View class="flex-1" />
              </View>
            </View>
          </View>
        </View>
      )}
      {!failed() ? (
        <Text class="absolute bottom-5 right-4 text-xs text-[#777166] dark:text-[#d8d6ca]">
          {status()}
        </Text>
      ) : null}
    </View>
  );
}
mount(() => <Window id="main">{App}</Window>);
