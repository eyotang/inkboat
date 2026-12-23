import { View, Scroll, Text, signal, mount } from "nsh";
import { Window } from "nsh/desktop";
import { Action } from "../../src/ui/Action";
import { StorageSpace } from "../../src/settings/StorageSpace";
import { createCache } from "../../src/state/cache";
import { measureDirectory } from "../../src/persistence/space";

function App() {
  let readable = true;
  const show = signal(true),
    removed = signal<string[]>([]);
  const files = new Map([
    ["rank-1-0-1.json", 1024],
    ["rank-2-1-0.json", 512],
    ["inkboat-library.json", 4096],
    ["inkboat-auto-1.json", 256],
    ["rank-1-0-9.json", 10],
  ]);
  const cache = createCache({
    dataDir: "/mock",
    storage: {
      keys: async () => ["test"],
      getItem: async () => "a🌙",
      setItem: async () => {
        throw Error();
      },
      removeItem: async () => {
        throw Error();
      },
    },
    measureDirectory: () =>
      measureDirectory(
        "/mock",
        async () => {
          if (!readable) throw Error("EACCES");
          return [...files.keys()];
        },
        async (path) => ({
          isFile: () => path !== "/mock",
          isDirectory: () => path === "/mock",
          isSymbolicLink: () => false,
          size: files.get(path.slice(6)) ?? 0,
        }),
      ),
    rankFiles: async () => {
      if (!readable) throw Error("EACCES");
      return [...files.entries()].map(([name, size]) => ({
        name,
        size,
        time: 10,
      }));
    },
    removeRank: async (item) => {
      if (item.name === "rank-2-1-0.json") throw Error("changed");
      files.delete(item.name);
      removed.set([...removed(), item.name]);
    },
  });
  return (
    <View class="flex-1 p-2 gap-2">
      <Action
        label="模拟目录不可读"
        run={() => {
          readable = false;
        }}
      />
      <Text>已移除 {removed().length} 份</Text>
      {removed().map((name) => (
        <Text>{"模拟删除 " + name}</Text>
      ))}
      <Scroll class="flex-1">
        {show() ? (
          <StorageSpace cache={cache} onBackups={() => show.set(false)} />
        ) : (
          <Action label="返回统计" run={() => show.set(true)} />
        )}
      </Scroll>
    </View>
  );
}
mount(() => <Window id="main">{App}</Window>);
