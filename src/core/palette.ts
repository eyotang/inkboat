const features = [
  ["首页", "home shouye sy"],
  ["我的作品", "books mybooks wodezuopin wdzp zuopin 书架"],
  ["工作流建书", "workflow gongzuoliujianshu gzljs jianshu 一键建书"],
  ["工作流历史", "workflow history 建书方案 草稿 gongzuoliulishi"],
  ["码字统计", "statistics mazitongji mztj tongji"],
  ["榜单风向", "rank bangdanfengxiang bdfx bangdan"],
  [
    "竞品拆书",
    "breakdown jingpinchaishu jpcs chaishu 结构化拆书 拆解工作台 拆书历史 章节卡 全书报告 节奏对比 项目交换 拆书 ZIP",
  ],
  ["灵感素材", "inspiration linggansucai lgsc linggan"],
  ["灵感速记", "quick note suji"],
  ["封面制作", "cover fengmian"],
  ["听书", "listen tingshu 朗读"],
  ["参考与素材", "参考面板 大纲卡 角色卡 时间线卡 设定卡"],
  ["备份与恢复", "backup beifen 导入 导出 恢复 同步"],
  ["设置", "settings shezhi 菜单管理 外观 快捷"],
  ["模型管理", "models moxingguanli mxgl moxing"],
  ["提示词管理", "prompts tishici 场景提示词"],
  ["问题反馈", "feedback wentifankui wtfk fankui"],
  ["检查更新", "update jianchagengxin"],
  ["微信机器人", "weixin wechat bot"],
  ["Agent 写作", "agent 对话 agent写作"],
] as const;
export type Feature = (typeof features)[number][0];
export const shortcuts = [
  "工作流建书",
  "竞品拆书",
  "封面制作",
  "灵感速记",
] as const satisfies readonly Feature[];
export const homeGroups: { title: string; items: Feature[] }[] = [
  {
    title: "创作",
    items: ["我的作品", "Agent 写作", "工作流历史", "码字统计", "听书"],
  },
  {
    title: "素材",
    items: ["榜单风向", "灵感素材", "参考与素材", "提示词管理"],
  },
  {
    title: "工具",
    items: ["模型管理", "备份与恢复", "微信机器人", "问题反馈", "检查更新"],
  },
];
export const homeItems = [...shortcuts, ...homeGroups.flatMap((g) => g.items)];
export function paletteResults(
  books: { localBookId: number; name: string }[],
  text: string,
) {
  const q = text.trim().toLowerCase();
  return [
    ...features
      .filter(([title, words]) =>
        (title + " " + words).toLowerCase().includes(q),
      )
      .map(([title]) => ({ id: 0, title, feature: title })),
    ...books
      .filter((b) => b.name.toLowerCase().includes(q))
      .slice(0, 20)
      .map((b) => ({ id: b.localBookId, title: b.name, feature: undefined })),
  ];
}
