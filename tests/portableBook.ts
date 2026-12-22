// Legacy exporters may restart their ID sequence for each resource type.
export const summary =
  "大纲 1 / 角色 2 / 常用词 1 / 角色关系 1 / 设定 1 / 时间线事件 2 / 故事线 2 / 故事节点 2";
export function portableBook() {
  const row = <T extends object>(id: number, fields: T) => ({
    id,
    bookId: "-51",
    userId: "guest",
    ...fields,
  });
  return {
    version: 1,
    book: {
      id: -51,
      title: "归航",
      intro: "港口的旧友等着一艘失联的船。",
      lastChapterId: "draft",
    },
    volumes: [row(-1, { title: "第一卷 雾海", summary: "渡口" })],
    chapters: [
      {
        id: "001",
        bookId: "-51",
        volumeId: "-1",
        title: "第一章 离港",
        textContent: "海面起雾了。",
        summary: "告别",
      },
      {
        id: "draft",
        bookId: "-51",
        volumeId: "-1",
        title: "第二章 灯火",
        textContent: "灯塔亮了。",
        summary: "相遇",
      },
    ],
    reference: {
      outlineNodes: [
        row(1, { nodeType: 0, parentId: "0", title: "第一幕" }),
        row(2, {
          nodeType: 1,
          parentId: "1",
          title: "归人",
          content: "穿过海雾。",
        }),
      ],
      commonWords: [{ id: 3, text: "雾笛", bookId: "-51", note: "港口" }],
      characterGroups: [row(1, { title: "船员" })],
      characters: [
        row(1, { name: "阿舟", groupId: "1", sortNo: 1 }),
        row(2, { name: "林青", sortNo: 2 }),
      ],
      characterRelations: [
        row(7, { fromId: 1, toId: 2, label: "旧友", relationType: "friend" }),
      ],
      characterCanvasPositions: {
        "1": { x: 84, y: 113 },
        "2": { x: 331, y: 210 },
      },
      worldSettingGroups: [row(1, { title: "海岛" })],
      worldSettings: [
        row(1, {
          name: "白塔",
          groupId: "1",
          relatedChapterIds: ["001", "draft"],
        }),
      ],
      timelineEvents: [
        row(1, {
          title: "离港",
          characterIds: ["1"],
          settingIds: ["1"],
          relatedEventIds: ["2"],
          storylineId: "1",
          chapterId: "001",
          timeOrder: 1,
        }),
        row(2, { title: "归航", timeOrder: 2, chapterId: "draft" }),
      ],
      storylines: [
        row(1, {
          title: "返航",
          firstChapterId: "001",
          revealChapterId: "draft",
          keyCharacterIds: ["2"],
          payload: { id: 1, chapterId: "draft" },
        }),
        row(2, { title: "旧约" }),
      ],
      storylineRelations: [
        row(11, {
          fromStorylineId: "1",
          toStorylineId: "2",
          relationType: "drive",
        }),
      ],
      storylineNodes: [
        row(1, {
          title: "启程",
          storylineId: "1",
          chapterIds: ["001"],
          characterIds: ["1"],
          settingIds: ["1"],
          successorNodeIds: ["2"],
        }),
        row(2, {
          title: "重逢",
          storylineId: "2",
          chapterIds: ["draft"],
          predecessorNodeIds: ["1"],
        }),
      ],
      storylineNodeRelations: [
        row(12, { fromNodeId: "1", toNodeId: "2", relationType: "cause" }),
      ],
      plotBindings: [
        row(1, {
          storylineNodeId: "2",
          timelineEventId: "2",
          chapterId: "draft",
          anchorStart: 0,
          anchorEnd: 2,
          anchorText: "灯塔",
        }),
      ],
    },
  };
}
