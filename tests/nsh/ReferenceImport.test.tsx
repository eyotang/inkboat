import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";

const opts = { width: 500, height: 475, platform: "macos" as const };
const md = "# 第一章 过河\n溪流\n# 第二章 信\n晚风\n# 第三章 山\n青岩";
test("首页拆书自动保存项目，核对末章，重复导入复用同名副本且重启能区分", async () => {
  const lib = initial();
  lib.books[0].name = "河岸";
  lib.books[0].chapters[0].body = "作者原文";
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": JSON.stringify(lib) },
  });
  await a.waitFor("已保存");
  await a.press("竞品拆书");
  for (const label of ["选择文件", "拆书历史"])
    expect(a.layout(label)?.clipped).toBe(false);
  a.onPick(() => [{ name: "河岸.md", data: new TextEncoder().encode(md) }]);
  await a.press("选择文件");
  await a.waitFor("项目已创建");
  await a.waitFor("3 章");
  await a.press("查看章节预览");
  await a.press("末章");
  await a.waitFor("预览 3 / 3 · 第三章 山");
  await a.press("重新上传");
  expect(a.shows("项目已创建")).toBe(false);
  const created = JSON.parse(a.storage()["library.v1"]!);
  expect(created.books.length).toBe(2);
  expect(created.index).toBe(0);
  expect(created.books[1].studySource).toBe(true);
  await a.press("拆书历史");
  await a.waitFor("继续拆书 · 河岸 #2");
  await a.press("关闭拆书历史");
  await a.press("选择文件");
  await a.waitFor("已找到相同内容，沿用已有拆书项目和进度。");
  await a.press("进入拆解工作台");
  await a.waitFor("河岸 #2");
  await a.waitFor("id:studyMore");
  await a.waitFor("已保存");
  const saved = JSON.parse(a.storage()["library.v1"]!);
  expect(saved.books.length).toBe(2);
  expect(saved.books[0].chapters[0].body).toBe("作者原文");
  expect(
    saved.books[1].chapters.map((c: { body: string }) => c.body).join("|"),
  ).toBe("溪流|晚风|青岩");
  expect(a.requests().length).toBe(0);
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("竞品拆书");
  await b.press("拆书历史");
  await b.waitFor("继续拆书 · 河岸 #2");
  expect(b.shows("继续拆书 · 河岸 #1")).toBe(false);
  await b.press("继续拆书 · 河岸 #2");
  await b.waitFor("河岸 #2");
  expect(b.requests().length).toBe(0);
});

test("拆书不显示写作对话的附件，重新上传和返回首页均保留原对话附件", async () => {
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("Agent 写作");
  await a.press("展开拆书与文件");
  a.onPick(() => [
    { name: "对话附件.txt", data: new TextEncoder().encode("本轮标记") },
  ]);
  await a.press("选择 TXT 分章拆解");
  await a.press("仅本轮带入文件文字");
  await a.press("返回首页");
  await a.press("竞品拆书");
  expect(a.shows("对话附件 · 共 1 章")).toBe(false);
  a.onPick(() => [{ name: "河岸.md", data: new TextEncoder().encode(md) }]);
  await a.press("选择文件");
  await a.waitFor("项目已创建");
  await a.press("重新上传");
  await a.press("选择文件");
  await a.waitFor("项目已创建");
  await a.press("返回首页");
  await a.press("竞品拆书");
  expect(a.shows("项目已创建")).toBe(false);
  await a.press("返回首页");
  await a.press("Agent 写作");
  await a.press("展开拆书与文件");
  await a.waitFor("对话附件 · 共 1 章");
  await a.waitFor("移除本轮文件");
  expect(a.requests().length).toBe(0);
});

test("两卷重复章号，当前位置与选章列表区分全书顺序和原标题", async () => {
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("竞品拆书");
  const sample =
    "# 第一卷 晨雾\n" +
    md +
    "\n# 第二卷 夜雨\n" +
    md.replace("第三章 山", "第三章 灯塔");
  a.onPick(() => [{ name: "六章.md", data: new TextEncoder().encode(sample) }]);
  await a.press("选择文件");
  await a.waitFor("项目已创建");
  await a.press("进入拆解工作台");
  await a.press("展开拆书目录");
  await a.press("id:studyChapter-6");
  const position = "全书序号 6 / 6 · 第二卷 夜雨 · 第三章 灯塔";
  expect(a.shows(position)).toBe(true);
  await a.press("id:studyMore");
  await a.press("筛选与选章");
  await a.type("id:studyFind", "6");
  await a.press("查看第6章");
  expect(a.shows(position)).toBe(true);
  expect(a.requests().length).toBe(0);
});

test("竞品拆书读取 GB18030，首末章预览与存档均保留生僻字", async () => {
  const a = await open("../../App.tsx", { ...opts, network: {} });
  await a.waitFor("尚未写入");
  await a.press("竞品拆书");
  const data = Uint8Array.from([
    181, 218, 210, 187, 213, 194, 32, 186, 211, 10, 207, 170, 193, 247, 10, 181,
    218, 182, 254, 213, 194, 32, 208, 197, 10, 149, 50, 130, 54, 215, 214, 10,
    181, 218, 200, 253, 213, 194, 32, 201, 189, 10, 199, 224, 209, 210,
  ]);
  a.onPick(() => [{ name: "旧卷.txt", data }]);
  await a.press("选择文件");
  await a.waitFor("项目已创建");
  await a.press("查看章节预览");
  await a.waitFor("预览 1 / 3 · 第一章 河");
  await a.press("末章");
  await a.waitFor("预览 3 / 3 · 第三章 山");
  await a.waitFor("项目已创建");
  await a.press("进入拆解工作台");
  await a.waitFor("已保存");
  const saved = JSON.parse(a.storage()["library.v1"]!);
  const chapters = saved.books[saved.index].chapters;
  expect(chapters.map((c: { body: string }) => c.body).join("|")).toBe(
    "溪流|𠀀字|青岩",
  );
  expect(a.requests().length).toBe(0);
});

test("取消上传不发布半本，下一次导入可立即重试，未进入工作台也能从历史恢复", async () => {
  const lib = initial();
  lib.books[0].chapters[0].body = "原书仍在";
  const a = await open("../../App.tsx", {
    clock: {},
    ...opts,
    storage: { "library.v1": JSON.stringify(lib) },
    network: {},
  });
  await a.waitFor("已保存");
  await a.press("竞品拆书");
  const novel = Array.from(
    { length: 80 },
    (_, i) => "第" + (i + 1) + "章 破晓\n内容" + i,
  ).join("\n");
  a.onPick(() => [{ name: "清晨.txt", data: new TextEncoder().encode(novel) }]);
  await a.press("选择文件");
  await a.press("取消上传");
  await a.waitFor("已取消");
  await a.wait(100);
  expect(JSON.parse(a.storage()["library.v1"]!).books.length).toBe(1);
  await a.press("选择文件");
  await a.waitFor("项目已创建");
  await a.waitFor("80 章");
  const saved = JSON.parse(a.storage()["library.v1"]!);
  expect(saved.index).toBe(0);
  expect(saved.books.length).toBe(2);
  expect(
    new Set(saved.books[1].chapters.map((c: any) => c.studyChapterId)).size,
  ).toBe(80);
  const cold = await open("../../App.tsx", {
    ...opts,
    storage: a.storage(),
    network: {},
  });
  await cold.waitFor("已保存");
  await cold.press("竞品拆书");
  await cold.press("拆书历史");
  await cold.press("继续拆书 · 清晨");
  await cold.press("解析");
  await cold.waitFor("解析面板");
  expect(cold.requests().length).toBe(0);
});

test("改名 Markdown 与 TXT 复用同一拆书进度，冷启动后改正文则另建", async () => {
  const a = await open("../../App.tsx", { ...opts, network: {} });
  await a.waitFor("尚未写入");
  await a.press("竞品拆书");
  a.onPick(() => [
    {
      name: "河岸.md",
      data: new TextEncoder().encode(md.replace("溪流", "**溪流**")),
    },
  ]);
  await a.press("选择文件");
  await a.waitFor("项目已创建");
  const saved = JSON.parse(a.storage()["library.v1"]!);
  const owner = saved.books[1];
  expect(owner.studyProject.fingerprint.sourceHash.length).toBe(64);
  const cold = await open("../../App.tsx", {
    ...opts,
    network: {},
    storage: a.storage(),
  });
  await cold.waitFor("已保存");
  await cold.press("竞品拆书");
  const txt = md.replace(/^# /gm, "").replace("溪流", "溪 流");
  cold.onPick(() => [
    { name: "新版.txt", data: new TextEncoder().encode(txt) },
  ]);
  await cold.press("选择文件");
  await cold.waitFor("已找到相同内容，沿用已有拆书项目和进度。");
  await cold.waitFor("河岸");
  await cold.press("重新上传");
  cold.onPick(() => [
    { name: "河岸.txt", data: new TextEncoder().encode(txt + "新结局") },
  ]);
  await cold.press("选择文件");
  await cold.waitFor("项目已创建");
  const result = JSON.parse(cold.storage()["library.v1"]!);
  expect(result.books.length).toBe(3);
  expect(result.books[1].studyProject.id).toBe(owner.studyProject.id);
  expect(result.books[1].chapters[0].body).toBe("溪流");
  expect(result.books[2].chapters[2].body.includes("新结局")).toBe(true);
  expect(cold.requests().length).toBe(0);
});

test("拆书仅提交所选正文段落，排除目录、重复标题、图片和链接地址", async () => {
  const a = await open("../../App.tsx", {
    width: 1512,
    height: 875,
    platform: "macos",
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: {
          done: true,
          response: JSON.stringify({
            summary: "渡口起雾",
            outline: [
              { title: "起航", text: "江上起雾", startPara: 1, endPara: 2 },
            ],
          }),
        },
      },
    },
  });
  await a.waitFor("尚未写入");
  await a.press("竞品拆书");
  const file = (s: string) => [
    { name: "《夜航》（校对版）.md", data: new TextEncoder().encode(s) },
  ];
  a.onPick(() => file("# 第一章\n# 第二章"));
  await a.press("选择文件");
  await a.waitFor("章节数量无效，请检查目录和正文");
  expect(a.shows("项目已创建")).toBe(false);
  a.onPick(() =>
    file(
      "短目录\n# 第一章 出航\n# 第二章 风\n# 第一卷 西江\n# 第一章 出航\n  **月升**  \n\n![插画](cover.png)\n> [舟行](private.test)\n# 第二章 风\n未选择的内容",
    ),
  );
  await a.press("选择文件");
  await a.waitFor("项目已创建");
  await a.waitFor("2 章");
  await a.press("进入拆解工作台");
  await a.type("id:studyModel", "fixture");
  await a.press("继续拆解");
  await a.waitFor("确认拆解");
  expect(a.requests().length).toBe(0);
  await a.press("确认拆解");
  await a.waitFor("已保存 1 份拆解结果");
  const prompt = JSON.parse(a.requests()[0].body!).prompt;
  expect(prompt.includes("【书名】\n夜航")).toBe(true);
  expect(prompt.includes("【正文（段落已编号）】\n[1] 月升\n[2] 舟行")).toBe(
    true,
  );
  expect(
    /短目录|第一卷|cover.png|private.test|未选择的内容|\[3\]/.test(prompt),
  ).toBe(false);
  const saved = JSON.parse(a.storage()["library.v1"]!);
  const c = saved.books[saved.index].chapters[0];
  expect(c.body).toBe("月升\n舟行");
  expect(c.title).toBe("第一章 出航");
  expect(c.volume).toBe("第一卷 西江");
});

test("破损 PDF、图片和旧 Word 均可重试，长章预览覆盖末尾且不切断字符",async()=>{
  const a=await open("../../App.tsx",{...opts,network:{}});
  await a.waitFor("尚未写入");
  await a.press("竞品拆书");
  await a.press("PDF 整页识别");
  for(const [name,warning] of [["错.pdf","PDF 文件头无效，请重新选择完整文件"],
    ["错.png","图片损坏或尺寸异常，请换用清晰的 PNG、JPEG 或 WebP"],
    ["错.doc","未识别旧版 Word 文件，请另存为 DOCX 后重试"]]){
    a.onPick(()=>[{name,data:new Uint8Array(64)}]);
    await a.press("选择文件");
    await a.waitFor(warning);
    expect(a.shows("项目已创建")).toBe(false);
  }
  const body="雾".repeat(699)+"𠀀最后一行";
  a.onPick(()=>[{name:"样本.txt",data:new TextEncoder().encode("第一章 雾\n"+body+"\n第二章 船\n海边")}]);
  await a.press("选择文件");
  await a.waitFor("项目已创建");
  await a.press("查看章节预览");
  await a.press("下页正文");
  await a.waitFor("最后一行");
  await a.press("下一章");
  await a.waitFor("海边");
  expect(a.requests().length).toBe(0);
});
