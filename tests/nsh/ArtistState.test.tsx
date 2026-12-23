import { open, test, expect } from "nsh/test";
import { initial, decode, book, type Library } from "../../src/core/library";
import { type ArtistImage, artistRequest } from "../../src/core/artist";

function sample(count = 0) {
  const data = initial();
  data.books[0].name = "旧港";
  data.books[0].chapters[0].body = "原文不交给模型";
  const other = book(2);
  other.localBookId = 2;
  other.name = "旧港";
  data.books.push(other);
  data.lastBookId = 2;
  if (count)
    data.books[0].artist = Array.from(
      { length: count },
      (_, i): ArtistImage => ({
        ...artistRequest("character", "潮生", " 旧图 ", " 雾 ", "rpg"),
        scene: i % 2 ? "world" : "cover",
        size: "768x1024",
        quality: "high",
        modelCode: "old",
        modelName: "旧绘图",
        id: -7 - i,
        status: 0,
        errorMsg: "远程地址已过期",
        imageUrl: "",
        createTime: new Date(Date.UTC(2025, 0, 8) - 1000 * i).toISOString(),
      }),
    );
  return data;
}
async function launch(data: Library = sample()) {
  const a = await open("../ArtistHarness.tsx", {
    platform: "macos",
    width: 960,
    height: 660,
    network: {},
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  await a.press("打开");
  await a.waitFor("已打开");
  return a;
}
type App = Awaited<ReturnType<typeof launch>>;
function owner(a: App) {
  return decode(a.storage()["library.v1"]!).books[0];
}
test("未设默认不发送，角色和地图各自的输入、临时模型及按书记录可重新读取", async () => {
  const a = await launch();
  await a.press("生成");
  await a.waitFor("请先填写描述");
  await a.press("预设");
  await a.press("生成");
  await a.waitFor("请先到模型管理添加并启用图片模型");
  expect(a.shows("调用0 中止0 空闲 -")).toBe(true);
  await a.press("本机");
  await a.press("生成");
  await a.waitFor("已生成");
  await a.waitFor("sd-webui|1|character|灯火|无水印|-|-");
  expect(a.shows("有图 无待存 总1 页1 筛1")).toBe(true);
  const item = owner(a).artist![0];
  expect(item.title).toBe("角色立绘：潮生");
  expect(item.modelName).toBe("离线图样");
  expect(item.prompt).toBe("灯火");
  expect(item.style).toBe("");
  await a.press("下载");
  await a.waitFor("下载字节 68");
  await a.press("定位");
  await a.waitFor("已定位");
  await a.press("地图");
  await a.press("生成");
  await a.waitFor("sd-webui|1|world|旧港|-|-|-");
  await a.waitFor("有图 无待存 总2 页2 筛2");
  expect(owner(a).artist![0].style).toBe("lineart");
  expect(owner(a).artist![0].title).toBe("创世神：世界纲地图");
  expect(a.storage()["library.v1.backup"]).toBe(a.storage()["library.v1"]);
  expect(owner(a).chapters[0].body).toBe("原文不交给模型");
  await a.press("关闭");
  await a.press("打开");
  await a.waitFor("无图 无待存 总2 页2 筛2");
  await a.press("展示");
  await a.waitFor("有图 无待存 总2 页2 筛2");
  await a.press("删一条");
  await a.waitFor("已删除");
  expect(a.shows("无图 无待存 总1 页1 筛1")).toBe(true);
  await a.press("清图库");
  await a.waitFor("已清空历史");
  expect(owner(a).artist!.length).toBe(0);
  expect(a.requests().length).toBe(0);
});
test("导出仅含当前已加载并筛选的记录，重绘缺图以当前可用模型重新生成并保留原记录", async () => {
  const a = await launch(sample(45));
  await a.waitFor("无图 无待存 总45 页20 筛45");
  await a.press("导记录");
  await a.waitFor("记录数 20");
  await a.press("加载更多");
  await a.press("导记录");
  await a.waitFor("记录数 40");
  await a.press("仅封面");
  await a.waitFor("无图 无待存 总45 页20 筛23");
  await a.press("加载更多");
  await a.press("导记录");
  await a.waitFor("记录数 23");
  await a.press("默认");
  await a.press("等候");
  await a.press("重画");
  await a.waitFor("调用1 中止0 生成中 -7");
  await a.waitFor("sd-webui|1|cover|旧图|雾|768x1024|high");
  await a.press("重画");
  await a.press("放行");
  await a.waitFor("已重新生成");
  expect(a.shows("有图 无待存 总46 页20 筛24")).toBe(true);
  const rows = owner(a).artist!;
  expect(rows[0].scene).toBe("cover");
  expect(rows[0].modelCode).toBe("sd-webui");
  expect(rows[1].id).toBe(-7);
  expect(rows[1].imageUrl).toBe("");
  expect(a.requests().length).toBe(0);
});
test("主库写失败回滚新增或删除，保留未存预览可下载和补存，副本失败单独提示", async () => {
  const a = await launch(sample(1));
  await a.press("默认");
  await a.press("预设");
  await a.press("主失败");
  await a.press("生成");
  await a.waitFor("图库保存失败，预览仍在。请下载图片或检查存储空间后重试保存");
  expect(a.shows("有图 未保存 总1 页1 筛1")).toBe(true);
  expect(owner(a).artist![0].id).toBe(-7);
  await a.press("地图");
  await a.press("生成");
  await a.waitFor("当前预览尚未保存，请先重试保存、下载或清空预览");
  await a.press("下载");
  await a.waitFor("下载成功");
  await a.press("补存");
  await a.waitFor("已保存到历史图库");
  expect(owner(a).artist![0].scene).toBe("character");
  expect(owner(a).artist!.length).toBe(2);
  expect(a.shows("调用1 中止0 空闲 -")).toBe(true);
  await a.press("主失败");
  await a.press("删一条");
  await a.waitFor("图库保存失败，原记录已保留");
  expect(owner(a).artist!.length).toBe(2);
  expect(a.shows("有图 无待存 总2 页2 筛2")).toBe(true);
  await a.press("副失败");
  await a.press("生成");
  await a.waitFor("已保存到主文件，副本写入失败，请重试保存");
  expect(owner(a).artist!.length).toBe(3);
  expect(
    decode(a.storage()["library.v1.backup"]!).books[0].artist!.length,
  ).toBe(2);
  expect(a.requests().length).toBe(0);
});
test("取消和关闭后迟到的响应不能覆盖新请求，切同名书和写作锁立即中止", async () => {
  const a = await launch();
  await a.press("本机");
  await a.press("预设");
  await a.press("等候");
  await a.press("生成");
  await a.waitFor("调用1 中止0 生成中 -");
  await a.press("取消生成");
  await a.waitFor("已取消生成");
  await a.press("生成");
  await a.waitFor("调用2 中止1 生成中 -");
  await a.press("放行");
  await a.wait(30);
  expect(a.shows("调用2 中止1 生成中 -")).toBe(true);
  await a.press("关闭");
  await a.press("打开");
  await a.press("放行");
  await a.wait(30);
  expect(a.shows("调用2 中止2 空闲 -")).toBe(true);
  expect(a.shows("无图 无待存 总0 页0 筛0")).toBe(true);
  await a.press("生成");
  await a.waitFor("调用3 中止2 生成中 -");
  await a.press("切书");
  await a.waitFor("已关闭");
  await a.press("打开");
  await a.press("放行");
  await a.wait(30);
  expect(a.shows("表单 |||")).toBe(true);
  expect(a.shows("调用3 中止3 空闲 -")).toBe(true);
  await a.press("默认");
  await a.press("地图");
  await a.press("生成");
  await a.waitFor("sd-webui|2|world|旧港|-|-|-");
  await a.press("锁定");
  await a.waitFor("已关闭");
  await a.press("打开");
  await a.press("放行");
  await a.wait(30);
  expect(a.shows("已关闭")).toBe(true);
  expect(a.shows("调用4 中止4 空闲 -")).toBe(true);
  expect(decode(a.storage()["library.v1"]!).books.every((b) => !b.artist)).toBe(
    true,
  );
  expect(a.requests().length).toBe(0);
});
test("授权被拒和服务返回外部链接不入库，不覆盖上次预览", async () => {
  const a = await launch();
  await a.press("默认");
  await a.press("预设");
  await a.press("生成");
  await a.waitFor("已生成");
  await a.press("拒绝");
  await a.press("生成");
  await a.waitFor("已取消云端请求");
  await a.press("坏图");
  await a.press("生成");
  await a.waitFor("生成失败，请检查图片模型、输出格式和图片大小");
  expect(a.shows("有图 无待存 总1 页1 筛1")).toBe(true);
  expect(owner(a).artist!.length).toBe(1);
  expect(a.requests().length).toBe(0);
});

test("封面工坊后台归档以原书对象为准，拒绝重入、假书和坏图，保存失败仅回滚图库", async () => {
  const a = await launch(sample(1));
  await a.press("切书");
  await a.waitFor("已关闭");
  await a.press("打开");
  await a.press("默认");
  await a.press("地图");
  await a.press("生成");
  await a.waitFor("已生成");
  await a.press("不合规");
  await a.waitFor("封面 false/false/false");
  expect(owner(a).artist!.length).toBe(1);
  await a.press("并发封面");
  await a.waitFor("封面 saved/false");
  expect(a.shows("有图 无待存 总1 页1 筛1")).toBe(true);
  const rows = owner(a).artist!;
  expect(rows.length).toBe(2);
  expect(rows[0].title).toBe("落潮以后");
  expect(rows[0].id === rows[1].id).toBe(false);
  await a.press("主失败");
  await a.press("追加封面");
  await a.waitFor("封面 false");
  expect(owner(a).artist!.length).toBe(2);
  expect(owner(a).chapters[0].body).toBe("原文不交给模型");
  expect(decode(a.storage()["library.v1"]!).books[1].artist![0].scene).toBe(
    "world",
  );
  expect(a.shows("已生成")).toBe(true);
  expect(a.requests().length).toBe(0);
});

test("非文件宿主已有大书库时拒绝挤占主副本容量，仍可下载预览及清除旧图库", async () => {
  const data = sample(1);
  data.books[0].chapters[0].body = "潮".repeat(820000);
  const a = await launch(data);
  await a.press("默认");
  await a.press("预设");
  await a.press("生成");
  await a.waitFor("图库保存失败，预览仍在。请下载图片或检查存储空间后重试保存");
  expect(a.shows("有图 未保存 总1 页1 筛1")).toBe(true);
  expect(owner(a).artist![0].id).toBe(-7);
  await a.press("下载");
  await a.waitFor("下载成功");
  await a.press("清图库");
  await a.waitFor("已清空历史");
  expect(a.shows("有图 未保存 总0 页0 筛0")).toBe(true);
  expect(owner(a).chapters[0].body.length).toBe(820000);
  expect(owner(a).artist!.length).toBe(0);
  expect(a.storage()["library.v1"]).toBe(a.storage()["library.v1.backup"]);
  expect(a.requests().length).toBe(0);
});
