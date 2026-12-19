import process from "process";
import { readFile, writeFile, rename, mkdir } from "fs/promises";
import { stats, ranking, clickWave } from "./tools";
import {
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
import { Button, Input, TextView } from "nsh/base";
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

function Action(p: { label: string; run: () => void }) {
  return (
    <Button class="rounded-lg bg-[#245e55] px-3 py-2" onPress={() => p.run()}>
      <Text class="text-white">{p.label}</Text>
    </Button>
  );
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
  const narrow = () => windowSize().width < 760;
  let sound: Sound | undefined;
  let revision = 0;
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
      status.set("本地写作");
    })
    .catch(() => status.set("读取失败，已禁止写入"));
  function edit(change: () => void) {
    if (!ready()) return;
    change();
    data.set({ ...data() });
    const id = ++revision;
    status.set("保存中");
    const raw = JSON.stringify(data());
    Storage.setItem(key, raw).then(
      () => {
        if (id === revision) {
          status.set("已保存");
          pending = pending
            .then(async () => {
              if (id === revision) await saveCopy(raw, id);
            })
            .catch(() => {
              if (id === revision) status.set("已保存 · 副本写入失败");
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
    <View class="flex-1 flex-row bg-[#faf9f5]">
      <View
        class={
          narrow()
            ? drawer()
              ? "flex-1 gap-3 p-4"
              : "hidden"
            : "w-[230px] bg-[#e7eee9] p-4 gap-3"
        }
      >
        <Action label="返回写作" run={() => drawer.set(false)} />
        <Text class="text-xl font-bold text-[#245e55]">
          砚舟 InkBoat · 书架
        </Text>
        <Action
          label="新建作品"
          run={() =>
            edit(() => {
              data().index =
                data().books.push(book(data().books.length + 1)) - 1;
              query.set("");
            })
          }
        />
        <Scroll class="flex-1">
          <Each of={data().books.map((item, i) => ({ item, i }))}>
            {(row) => (
              <Button
                class="py-2"
                onPress={() =>
                  edit(() => {
                    data().index = row().i;
                    query.set("");
                  })
                }
              >
                <Text>
                  {row().i === data().index ? "● " : ""}
                  {row().item.name}
                </Text>
              </Button>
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
            })
          }
        />
        <Input
          placeholder="全书搜索"
          value={query()}
          onChange={(e) => query.set(e.value)}
        />
        <Scroll class="flex-1">
          <Each of={matches()}>
            {(row) => (
              <Button
                class="py-2"
                onPress={() =>
                  edit(() => {
                    b().index = row().i;
                    drawer.set(false);
                  })
                }
              >
                <Text>
                  {row().i === b().index ? "● " : ""}
                  {row().item.volume + " · " + row().item.title}
                </Text>
              </Button>
            )}
          </Each>
        </Scroll>
        <Text>作品设定</Text>
        <Input
          class="h-24 bg-white p-2"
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
      <View class={narrow() && drawer() ? "hidden" : "flex-1 p-3 gap-3"}>
        <View class="flex-row gap-2">
          <Action label="目录" run={() => drawer.set(true)} />
          <Action label="工具" run={() => panel.set(!panel())} />
          <Text>{status()}</Text>
        </View>
        {panel() ? (
          <Scroll class="flex-1">
            <View class="gap-3">
              <Text>当前章所属卷 · 同名归组</Text>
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
                <Action label="章上移" run={() => edit(() => move(b(), -1))} />
                <Action label="章下移" run={() => edit(() => move(b(), 1))} />
              </View>
              <Action
                label="切换打字音"
                run={async () => {
                  try {
                    sound = sound ? undefined : await Sound.load(clickWave());
                    message.set(sound ? "音效开启" : "音效关闭");
                  } catch {
                    message.set("无法加载音效");
                  }
                }}
              />
              <Text>{message()}</Text>
              <View class="flex-row gap-2">
                <Action
                  label="导出 JSON"
                  run={() => buffer.set(JSON.stringify(data()))}
                />
                <Action label="追加导入" run={append} />
              </View>
              <Input
                multiline
                class="h-32 bg-white"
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
              <Text>写作日历 · 每日新增</Text>
              <Text>{stats(data())}</Text>
              <Text>本地作品字数榜</Text>
              <Text>{ranking(data())}</Text>
              <Text>Markdown 预览</Text>
              <TextView markdown={c().body} />
            </View>
          </Scroll>
        ) : (
          <View class="flex-1 gap-3">
            <View class="flex-row items-center gap-3">
              <Input
                class="flex-1"
                placeholder="作品名"
                value={b().name}
                onChange={(e) =>
                  edit(() => {
                    b().name = e.value;
                  })
                }
              />
            </View>
            <Input
              class="text-xl font-bold"
              placeholder="章节名"
              value={c().title}
              onChange={(e) =>
                edit(() => {
                  c().title = e.value;
                })
              }
            />
            <Input
              class="flex-1 bg-white p-5 text-lg"
              multiline
              placeholder="开始写作"
              value={c().body}
              onChange={(e) =>
                edit(() => {
                  write(c(), e.value);
                  sound?.play();
                })
              }
            />
            <Text>
              本章 {count(c().body)} 字 · 全书{" "}
              {b().chapters.reduce((n, x) => n + count(x.body), 0)} 字
            </Text>
            <View class="flex-row gap-2 items-center flex-wrap">
              <Input
                class="w-28"
                placeholder="替换为"
                value={replacement()}
                onChange={(e) => replacement.set(e.value)}
              />
              <Action
                label="本章替换"
                run={() => edit(() => replace(c(), query(), replacement()))}
              />
              <Action label="留存版本" run={() => edit(() => snapshot(c()))} />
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
        )}
      </View>
    </View>
  );
}
mount(() => <Window id="main">{App}</Window>);
