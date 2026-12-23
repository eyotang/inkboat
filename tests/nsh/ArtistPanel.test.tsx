import { open, expect, test } from "nsh/test";
import { artistExample, type ArtistImage } from "../../src/core/artist";
import { initial, decode } from "../../src/core/library";
import { sdEndpoint } from "../../src/core/imageModels";

const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
function records(n: number) {
  return Array.from(
    { length: n },
    (_, i): ArtistImage => ({
      id: i + 1,
      scene: i === 0 ? "world" : "character",
      title: "旧港绘卷" + (i + 1),
      prompt: "渡口 · 第" + (i + 1) + "页",
      style: i === 0 ? "lineart" : "",
      imageUrl: "data:image/png;base64," + png,
      createTime: new Date(Date.UTC(2026, 5, 1, i)).toISOString(),
      modelCode: "sd-webui",
      modelName: "Stable Diffusion WebUI",
      size: "",
      quality: "",
      negativePrompt: "",
      status: 1,
    }),
  );
}
async function launch(rows: ArtistImage[] = [], delay = 0) {
  const lib = initial(),
    b = lib.books[0];
  b.name = "落潮以后";
  b.chapters[0].body = "海风吹来。";
  b.artist = rows;
  const raw = JSON.stringify(lib);
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 1512,
    height: 875,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: { ["POST " + sdEndpoint]: { delay, body: { images: [png] } } },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("画师");
  await a.waitFor("id:artist-dialog");
  return a;
}
type Desk = Awaited<ReturnType<typeof launch>>;
const saved = (a: Desk) => decode(a.storage()["library.v1"]).books[0];
async function local(a: Desk) {
  await a.press("id:artist-model");
  await a.waitFor("修改默认模型");
  await a.press("id:artist-model-sd-webui");
  await a.waitFor("本次使用 · Stable Diffusion WebUI");
}

test("创作中心原尺寸双栏、空图库、主次页签、示例保留输入，选择默认项前不发送", async () => {
  const a = await launch();
  expect(a.layout("id:artist-form")?.width).toBe(560);
  expect(a.layout("id:artist-preview")?.height).toBe(320);
  expect(a.layout("id:artist-model")?.clipped).toBe(false);
  expect(a.layout("id:artist-close")?.clipped).toBe(false);
  expect(a.shows("跟随默认 · 未设置")).toBe(true);
  await a.press("id:artist-model");
  await a.waitFor("修改默认模型");
  await a.keyboard.press("escape");
  expect(a.shows("id:artist-dialog")).toBe(true);
  expect(a.shows("修改默认模型")).toBe(false);
  expect(a.enabled("id:artist-generate")).toBe(false);
  expect(a.enabled("id:artist-download")).toBe(false);
  await a.type("id:artist-name", "南星");
  await a.press("id:artist-example");
  expect(a.value("id:artist-name")).toBe("南星");
  expect(a.value("id:artist-prompt")).toBe(artistExample.prompt);
  expect(a.value("id:artist-negative")).toBe(artistExample.negative);
  await a.press("id:artist-generate");
  await a.waitFor("请先到模型管理添加并启用图片模型");
  await a.press("id:artist-world");
  expect(a.value("id:artist-prompt")).toBe("");
  expect(a.accessibility("id:artist-style-parchment")?.selected).toBe(true);
  for (const style of ["satellite", "rpg", "lineart"]) {
    await a.press("id:artist-style-" + style);
    expect(a.accessibility("id:artist-style-" + style)?.selected).toBe(true);
  }
  expect(a.layout("id:artist-style-lineart")?.height).toBe(65);
  await a.press("id:artist-example");
  expect(a.value("id:artist-prompt")).toBe(artistExample.world);
  await a.press("id:artist-open-history");
  await a.waitFor("还没有历史图片");
  expect(a.layout("id:artist-dialog")?.height).toBe(448);
  expect(a.enabled("id:artist-export")).toBe(false);
  expect(a.enabled("id:artist-clear-history")).toBe(false);
  await a.press("去创作");
  expect(a.value("id:artist-prompt")).toBe(artistExample.world);
  await a.press("id:artist-character");
  expect(a.value("id:artist-name")).toBe("南星");
  await a.press("id:artist-close");
  expect(a.shows("id:artist-dialog")).toBe(false);
  expect(a.requests().length).toBe(0);
});

test("画师本次模型生成、清空与放大预览、重试并删除，关闭后正文不变", async () => {
  const a = await launch();
  await local(a);
  await a.press("id:artist-example");
  await a.press("id:artist-generate");
  await a.waitFor("已生成");
  await a.waitFor("id:artist-image");
  expect(a.requests().length).toBe(1);
  expect(JSON.parse(a.requests()[0].body!).negative_prompt).toBe(
    artistExample.negative,
  );
  expect(JSON.parse(a.requests()[0].body!).width).toBe(512);
  expect(JSON.parse(a.requests()[0].body!).height).toBe(768);
  const first = saved(a).artist![0];
  expect(first.scene).toBe("character");
  expect(first.title).toBe("角色立绘：林清禾");
  await a.press("id:artist-zoom");
  await a.waitFor("id:artist-full");
  await a.press("返回预览");
  await a.press("id:artist-download");
  await a.waitFor("当前环境不支持保存文件");
  await a.press("id:artist-clear");
  expect(a.shows("暂无预览")).toBe(true);
  await a.press("id:artist-history");
  expect(a.layout("id:artist-remove-" + first.id)?.clipped).toBe(false);
  expect(a.layout("id:artist-dialog")!.height < 600).toBe(true);
  await a.press("id:artist-preview-" + first.id);
  await a.waitFor("id:artist-image");
  await a.press("id:artist-history");
  await a.press("id:artist-retry-" + first.id);
  await a.waitFor("已重新生成");
  expect(saved(a).artist?.length).toBe(2);
  expect(a.requests().length).toBe(2);
  await a.press("id:artist-remove-" + first.id);
  await a.waitFor("删除确认");
  await a.press("取消");
  expect(saved(a).artist?.length).toBe(2);
  await a.press("id:artist-remove-" + first.id);
  await a.press("确认删除");
  await a.waitFor("已删除");
  expect(saved(a).artist?.length).toBe(1);
  expect(a.shows("id:artist-remove-" + first.id)).toBe(false);
  await a.press("id:artist-close");
  expect(a.value("id:draft")).toBe("海风吹来。");
  expect(a.storage()["model.image.profiles.v1"]).toBe(undefined);
});

test("图库按场景过滤和每 20 条加载，清空必须明确确认包含未显示的记录", async () => {
  const a = await launch(records(22));
  await a.press("id:artist-history");
  await a.waitFor("id:artist-more");
  expect(a.shows("id:artist-preview-1")).toBe(false);
  await a.press("id:artist-more");
  expect(a.shows("id:artist-preview-1")).toBe(true);
  expect(a.shows("id:artist-more")).toBe(false);
  await a.press("id:artist-filter-world");
  await a.waitFor("旧港绘卷1");
  expect(a.shows("id:artist-preview-22")).toBe(false);
  await a.press("导出记录");
  await a.waitFor("当前环境不支持保存文件");
  await a.press("id:artist-filter-cover");
  await a.waitFor("没有符合条件的图片");
  await a.press("查看全部");
  expect(a.shows("id:artist-more")).toBe(true);
  await a.press("id:artist-clear-history");
  await a.waitFor(
    "清空后本书历史图库中的全部 22 条记录都将删除，包括未显示的记录。确定继续吗？",
  );
  await a.keyboard.press("escape");
  expect(a.shows("id:artist-history")).toBe(true);
  expect(saved(a).artist?.length).toBe(22);
  await a.press("id:artist-clear-history");
  await a.press("确认清空");
  await a.waitFor("已清空历史");
  expect(saved(a).artist?.length).toBe(0);
  expect(a.requests().length).toBe(0);
});

test("窄窗创世神风格切换、取消生成、键盘退出与再次打开", async () => {
  const a = await launch([], 1800);
  await a.setViewport(448, 625);
  await local(a);
  await a.press("id:artist-world");
  await a.press("id:artist-style-rpg");
  await a.press("id:artist-example");
  await a.press("id:artist-generate");
  await a.waitFor("取消生成");
  await a.press("取消生成");
  await a.waitFor("已取消生成");
  expect(a.layout("id:artist-close")?.clipped).toBe(false);
  await a.keyboard.press("escape");
  expect(a.shows("id:artist-dialog")).toBe(false);
  await a.setViewport(1120, 720);
  await a.press("画师");
  expect(a.accessibility("id:artist-character")?.selected).toBe(true);
  await a.press("id:artist-world");
  expect(a.value("id:artist-prompt")).toBe(artistExample.world);
  await a.press("id:artist-generate");
  await a.waitFor("已生成");
  const rows = saved(a).artist!;
  expect(rows.length).toBe(1);
  expect(rows[0].scene).toBe("world");
  expect(rows[0].style).toBe("rpg");
  expect(JSON.parse(a.requests().slice(-1)[0].body!).width).toBe(1024);
  expect(JSON.parse(a.requests().slice(-1)[0].body!).height).toBe(768);
});

test("修改默认模型返回画师保留描述，并按新默认模拟生成", async () => {
  const a = await launch();
  await a.type("id:artist-prompt", "白衣行者");
  await a.press("id:artist-model");
  await a.press("id:artist-manage-models");
  await a.waitFor("id:image-models");
  expect(a.requests().length).toBe(0);
  await a.press("id:image-default-sd-webui");
  await a.waitFor("已设为默认");
  await a.press("id:image-close");
  await a.waitFor("跟随默认 · Stable Diffusion WebUI");
  expect(a.value("id:artist-prompt")).toBe("白衣行者");
  await a.press("id:artist-generate");
  await a.waitFor("已生成");
  expect(a.requests().length).toBe(1);
  expect(saved(a).artist![0].prompt).toBe("白衣行者");
});

test("保存失败后分别确认清空和退出，取消后可重试保存未入库图", async () => {
  const raw = JSON.stringify(initial());
  const a = await open("../ArtistPanelHarness.tsx", {
    platform: "macos",
    height: 875,
    width: 1512,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("画师");
  await local(a);
  await a.press("id:artist-example");
  await a.press("id:artist-generate");
  await a.waitFor("重试保存");
  expect(a.shows("id:artist-image")).toBe(true);
  expect(a.enabled("id:artist-generate")).toBe(false);
  expect(saved(a).artist?.length ?? 0).toBe(0);
  await a.press("id:artist-clear");
  await a.waitFor("放弃预览");
  await a.press("取消");
  expect(a.shows("id:artist-dialog")).toBe(true);
  expect(a.shows("重试保存")).toBe(true);
  await a.keyboard.press("escape");
  await a.waitFor("放弃并关闭");
  await a.press("取消");
  expect(a.shows("id:artist-image")).toBe(true);
  await a.press("重试保存");
  await a.waitFor("已保存到历史图库");
  expect(saved(a).artist?.length).toBe(1);
  await a.press("id:artist-close");
  expect(a.shows("id:artist-dialog")).toBe(false);
  expect(a.requests().length).toBe(0);
});
