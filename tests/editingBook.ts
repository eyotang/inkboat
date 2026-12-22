import { initial, chapter } from "../src/core/library.ts";
import { profileDefaults } from "../src/core/bookProfile.ts";

export function editingBook() {
  const data = initial(),
    b = data.books[0];
  data.preferences.theme = "light";
  b.name = "落潮以后";
  b.profile = profileDefaults();
  b.chapters = [
    [
      "回潮",
      [
        "潮水退得比往常更早。",
        "沈川将缆绳在木桩上绕了两圈，刚要打结，有人从身后叫了他的名字。",
        "他回头一看，雾里升起一抹暗红。",
        "离港三年的渡船靠了岸。船头立着一盏早已熄灭的马灯，灯罩被海水磨成了乳白色。沈川认得灯座上那道细小的豁口，是他小时候拿鱼叉磕出来的。",
        "“哥？”",
        "没有人回答。远处灯塔上的光转了一圈，扫过空荡荡的船舱。靠窗的座位上，整整齐齐叠着一件蓝布外套。",
        "沈川迈上跳板，木头在脚下轻轻一沉。他这才发现，甲板上有两行湿漉漉的脚印，都从船舱里出来，走到船舷边就断了。",
        "岸边有人摇响了铜铃。一下，又一下。",
        "第三声还没落，林知夏已经沿着石阶跑下来。她手里捏着半张潮汐表，纸角洇开一片水渍。",
        "“别上去。”她说，“你看看今天是哪一天。”",
        "沈川低头去看，表上的日期是三年前的今天。",
      ].join("\n"),
    ],
    [
      "灯塔",
      "林知夏把灯塔值班记录翻到最后一页。\n在那艘船出海前的最后一晚，沈川曾经来过这里。",
    ],
    ["迷雾", "沈川和岑野沿着防波堤走进雾里，脚边是一排锈迹斑斑的铁环。"],
    ["渡口", "潮水开始回涨。"],
    ["船影", "天快亮了，林知夏和沈川在甲板上找到一张尚未褪色的照片。"],
  ].map(([name, body], i) => ({
    ...chapter(i + 1),
    title: "第" + (i + 1) + "章 " + name,
    body,
  }));
  const card = (title: string, content: string) => ({
    title,
    content,
    removed: false,
  });
  const chart = [
    ["沈川", 0, 160, 40],
    ["林知夏", 1, 40, 230],
    ["岑野", 2, 280, 230],
  ] as const;
  for (const [i, [name, role, x, y]] of chart.entries()) {
    b.cards.push({
      kind: "角色",
      ...card(name, ""),
      character: { role },
      node: 11 + i,
      materialId: 11 + i,
      canvasPosition: { x, y },
      ...(i
        ? {}
        : {
            links: [
              { to: 12, label: "发小", relationType: "friend" },
              { to: 13, label: "宿敌", relationType: "enemy" },
            ],
          }),
    });
  }
  b.cards.push(
    {
      kind: "大纲",
      ...card(
        "第一卷 · 退潮",
        '<h2>雾夜靠岸</h2><p><strong>沈川</strong>追随铜铃上岸。</p><table style="width: 100%;"><tbody><tr><th>时间</th><th>地点</th></tr><tr><td>深夜</td><td>旧港</td></tr></tbody></table><p>灯塔熄灭。</p>',
      ),
    },
    {
      kind: "设定",
      ...card(
        "旧港灯塔",
        "<h2>旧港灯塔</h2><p>白色的塔身立在防波堤尽头。</p><p><strong>守灯规则</strong></p><ul><li>日落点灯</li><li>退潮鸣铃</li></ul>",
      ),
      world: { type: 0 },
    },
  );
  return data;
}
