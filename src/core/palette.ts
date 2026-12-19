const features = [
  ["首页", "home shouye sy"],
  ["我的作品", "books mybooks wodezuopin wdzp zuopin 书架"],
  ["工作流建书", "workflow gongzuoliujianshu gzljs jianshu"],
  ["码字统计", "statistics mazitongji mztj tongji"],
  ["榜单风向", "rank bangdanfengxiang bdfx bangdan"],
  ["竞品拆书", "breakdown jingpinchaishu jpcs chaishu 结构化拆书 拆解工作台 章节卡 全书报告 节奏对比 项目交换 拆书 ZIP"],
  ["灵感素材", "inspiration linggansucai lgsc linggan"],
  ["模型管理", "models moxingguanli mxgl moxing"],
  ["提示词管理", "prompts tishici"],
  ["问题反馈","feedback wentifankui wtfk fankui"],
  ["检查更新","update jianchagengxin"],["微信机器人","weixin wechat bot"],
  ["Agent 写作", "agent 对话"],
] as const;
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
      .map(([title]) => ({ id: 0, title })),
    ...books
      .filter((b) => b.name.toLowerCase().includes(q))
      .slice(0, 20)
      .map((b) => ({ id: b.localBookId, title: b.name })),
  ];
}
