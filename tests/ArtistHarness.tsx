import { mount, signal, View, Text } from "nsh";
import { Button } from "nsh/base";
import { Window } from "nsh/desktop";
import { createArtist } from "../src/state/artist";
import { artistRequest, type ArtistImage } from "../src/core/artist";
import { createSession } from "../src/state/session";
import { desktop } from "../src/platform/desktop";
import { DeclinedRequest } from "../src/core/providers";

const picture =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
function Harness() {
  const output = signal(""),
    calls = signal(0),
    input = signal(""),
    aborted = signal(0),
    locked = signal(false);
  let fail = "",
    mode: "ok" | "wait" | "decline" | "bad" = "ok",
    defaultCode = "";
  const pending: (() => void)[] = [];
  const disk = {
    ...desktop,
    dataDir: null,
    storage: {
      getItem: (k: string) => desktop.storage.getItem(k),
      removeItem: (k: string) => desktop.storage.removeItem(k),
      setItem: async (k: string, v: string) => {
        if (k === fail) {
          fail = "";
          throw Error("合成空间不足");
        }
        return desktop.storage.setItem(k, v);
      },
    },
  };
  const session = createSession(disk);
  session.bindWritingAccess({
    actionLocked: locked,
    structureLocked: () => false,
    contentLocked: () => false,
  });
  const model = { name: "离线图样", code: "sd-webui", enabled: true };
  const m = createArtist(
    session,
    {
      ...disk,
      dataDir: "/模拟",
      atomic: async (path, value) => {
        if (!path.startsWith("/模拟/")) throw Error();
        output.set(
          typeof value === "string"
            ? "记录数 " + JSON.parse(value).length
            : "下载字节 " + value.byteLength,
        );
      },
      reveal: async (path) =>
        output.set(path === m.filename() ? "已定位" : "位置不符"),
    },
    {
      async image(code, prompt, options) {
        calls.set(calls() + 1);
        input.set(
          [
            code,
            options.recordBook?.localBookId,
            options.scene,
            prompt,
            options.negativePrompt || "-",
            options.size || "-",
            options.quality || "-",
          ].join("|"),
        );
        options.signal?.addEventListener("abort", () =>
          aborted.set(aborted() + 1),
        );
        if (mode === "decline")
          await options.authorize!(code, prompt, options.signal, "image");
        if (mode === "bad") return "https://invalid.example/forbidden.png";
        if (mode === "wait")
          return new Promise<string>((resolve) =>
            pending.push(() => resolve(picture)),
          );
        return picture;
      },
    },
    {
      ready: Promise.resolve(),
      resolve: (override) => override || defaultCode,
      find: (code) => (code === model.code ? model : undefined),
    },
    async () => {
      throw new DeclinedRequest();
    },
  );
  void session.load();
  const first = () => m.history()[0];
  async function cover(action: "并发" | "拒绝" | "尝试") {
    const book = session.data().books[0];
    const item: ArtistImage = {
      ...artistRequest("character", "旧港", "海岸水墨画", "", "lineart"),
      id: -7,
      title: "落潮以后",
      scene: "cover",
      status: 1,
      imageUrl: picture,
      modelCode: model.code,
      modelName: model.name,
      createTime: new Date().toISOString(),
    };
    const results = await Promise.all(
      action === "并发"
        ? [m.rememberCover(book, item), m.rememberCover(book, item)]
        : action === "拒绝"
          ? [
              m.rememberCover({ ...book }, item),
              m.rememberCover(book, { ...item, scene: "character" }),
              m.rememberCover(book, {
                ...item,
                imageUrl: "https://invalid.example/a",
              }),
            ]
          : [m.rememberCover(book, item)],
    );
    output.set("封面 " + results.join("/"));
  }
  const actions: Record<string, () => void> = {
    并发封面: () => void cover("并发"),
    不合规: () => void cover("拒绝"),
    追加封面: () => void cover("尝试"),
    打开: m.open,
    关闭: m.close,
    清预览: m.clearPreview,
    预设: () => {
      m.name.set("潮生");
      m.prompt.set(" 灯火 ");
      m.negative.set(" 无水印 ");
      m.example();
    },
    本机: () => m.model.set(model.code),
    默认: () => {
      defaultCode = model.code;
      m.model.set("");
    },
    地图: () => {
      m.scene.set("world");
      m.style.set("lineart");
      m.world.set(" 旧港 ");
    },
    生成: () => void m.generate(),
    重画: () => void m.retry(first()),
    取消生成: m.cancel,
    拒绝: () => {
      mode = "decline";
    },
    坏图: () => {
      mode = "bad";
    },
    等候: () => {
      mode = "wait";
    },
    正常: () => {
      mode = "ok";
    },
    放行: () => pending.shift()?.(),
    主失败: () => {
      fail = "library.v1";
    },
    副失败: () => {
      fail = "library.v1.backup";
    },
    补存: () => void m.retrySave(),
    删一条: () => void m.remove(first()),
    清图库: () => void m.remove(),
    展示: () => m.show(first()),
    下载: () => void m.download(),
    定位: () => void m.reveal(),
    导记录: () => void m.exportHistory(),
    加载更多: m.more,
    仅封面: () => m.filter.set("cover"),
    全部: () => m.filter.set("all"),
    切书: () =>
      session.edit(() => {
        session.data().index = 1 - session.data().index;
      }),
    锁定: () => locked.set(true),
    解锁: () => locked.set(false),
  };
  return (
    <View class="flex-1 p-4 gap-2">
      <Text>{session.status()}</Text>
      <Text>{m.visible() ? "已打开" : "已关闭"}</Text>
      <Text>
        {[
          m.preview() ? "有图" : "无图",
          m.unsaved() ? "未保存" : "无待存",
          "总" + m.total(),
          "页" + m.history().length,
          "筛" + m.filteredTotal(),
        ].join(" ")}
      </Text>
      <Text>
        {"调用" +
          calls() +
          " 中止" +
          aborted() +
          " " +
          (m.generating() ? "生成中" : "空闲") +
          " " +
          (m.regeneratingId() ?? "-")}
      </Text>
      <Text>
        {"表单 " + [m.name(), m.prompt(), m.world(), m.model()].join("|")}
      </Text>
      <Text>{m.message()}</Text>
      <Text>{input()}</Text>
      <Text>{output()}</Text>
      <View class="flex-row flex-wrap gap-1">
        {Object.entries(actions).map(([label, run]) => (
          <Button class="w-24 h-8" onPress={run}>
            <Text>{label}</Text>
          </Button>
        ))}
      </View>
    </View>
  );
}
mount(() => <Window id="main">{Harness}</Window>);
