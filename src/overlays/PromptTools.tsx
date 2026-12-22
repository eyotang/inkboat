import { Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import { Action, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { scenes, slotCount } from "../core/prompts/catalog";
import type { PromptScenesModel } from "../state/promptScenes";
import { theme, note } from "./PromptEditor";
type Props = { m: PromptScenesModel };
export function PromptTools(p: Props) {
  const m = p.m,
    files = m.app.promptFiles;
  return (
    <View class="gap-2">
      <View class="flex-row items-center gap-2 flex-wrap">
        <Text class="font-bold" style={{ fontSize: 16, color: theme(m).ink }}>
          {scenes.length} 个场景 · {slotCount} 段提示词
        </Text>
        <View class="flex-1" />
        <Action compact label="全局提示词" run={() => m.cards(true)} />
        <Action compact label="本书提示词" run={() => m.cards(false)} />
        <Action compact label="新建卡片" run={() => m.cards(true, true)} />
      </View>
      <Text class={note} style={{ lineHeight: 20 }}>
        {
          "按场景或内容搜索。编辑时打开更多操作，可填写变量并将该段带入模型草稿。"
        }
      </Text>
      <View class="flex-row gap-2 flex-wrap items-center">
        <View
          class="flex-1 flex-row gap-2 px-2 items-center h-9 rounded-md border border-[#99836270]"
          style={{ minWidth: 168, backgroundColor: theme(m).surface }}
        >
          <Glyph name="search" size={14} color={theme(m).secondary} />
          <Input
            testID="sceneSearch"
            class="flex-1 h-9"
            style={{
              color: theme(m).ink,
              placeholderColor: theme(m).secondary,
            }}
            placeholder="搜索场景或指令"
            value={m.query()}
            onChange={(e) => m.search(e.value)}
          />
          {m.query() ? (
            <Button class={"p-1" + feedback} onPress={() => m.search("")}>
              <Text class={note}>清空</Text>
            </Button>
          ) : null}
        </View>
        <Action
          compact
          label="仅看已修改"
          selected={m.modifiedOnly()}
          run={() => {
            m.toggle(null);
            m.modifiedOnly.set(!m.modifiedOnly());
          }}
        />
        <Action
          compact
          label="导入 Markdown"
          disabled={files.busy() || !m.writable()}
          run={() => void files.choose()}
        />
        {m.app.session.hasFiles ? (
          <View class="flex-row items-center gap-2">
            <Action
              compact
              label="导出 Markdown"
              disabled={files.busy()}
              run={() => void files.saveFiles()}
            />
            <Action
              compact
              label="查看导出目录"
              disabled={files.busy()}
              run={() => void files.reveal()}
            />
          </View>
        ) : null}
      </View>
      {files.status() ? <Text class={note}>{files.status()}</Text> : null}
      {files.folder() ? (
        <View selectable>
          <Text class={note}>{files.folder()}</Text>
        </View>
      ) : null}
    </View>
  );
}
