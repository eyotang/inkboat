// Derived from the reference implementation 819f83e, src/config/prompts. AGPL-3.0, see LICENSE.
// 提示词用 Markdown 文件分组。砚舟沿用场景和字段标识，将改动保存在本地书库。
// 场景请求按调用点解析变量与温度，已填入草稿的模板不重复套用。

export interface PromptSlotDef {
  /** 槽的稳定标识（代码取文本用） */
  key: string
  /** md 文件里的分段标题（## 槽名），也是编辑界面的字段名 */
  label: string
  /** 该槽支持的 {{变量}} 列表（展示给用户；空 = 纯文本原样使用） */
  variables?: string[]
  /** 默认文本（首次生成 md 与恢复默认用） */
  defaultText: string
  /**
   * 该槽的模型采样温度（0-2）。写进 md 的「温度：x」行，用户可改；
   * 未定义 = 该场景不调温，用模型默认值。数值沿用老服务端逐场景调优。
   */
  defaultTemperature?: number
}

export interface PromptFileDef {
  /** 稳定标识：写进 md frontmatter，文件被重命名也能对上号 */
  id: string
  /** md 文件名（不含扩展名）与界面里的场景名 */
  name: string
  /** 界面分组 */
  group: string
  /** 一句话说明这组提示词管什么 */
  description: string
  slots: PromptSlotDef[]
}
