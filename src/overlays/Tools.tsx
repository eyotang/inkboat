import {Offline} from "../settings/Offline";
import {Panes} from "./Panes";
import {Listening} from "../settings/Listening";
import {Overview} from "../settings/Overview";
import {Appearance} from "../settings/Appearance";
import {Order} from "./Order";
import {Writing} from "../settings/Writing";
import type { ApplicationState } from "../state/application";
import { View, Scroll, Text } from "nsh";
import { Input, TextView } from "nsh/base";
import { Action, dark } from "../ui/Action";
import { Transfers } from "./Transfers";
import { ModelTools } from "./ModelTools";
import { Charts } from "./Charts";
import { BackupSettings } from "../settings/BackupSettings";
export function Tools(p: { app: ApplicationState }) {
  const { b, c } = p.app.session;
  const {
    typesetting,
    panel,
    buffer,
    volumeInput,
    volumeStatus,
    addVolume,
    emptyVolumes,
  } = p.app.navigation;
  return (
    <Scroll class="flex-1">
      <View class="gap-3">
        <Text class="dark:text-[#faf7ef]">当前章所属卷 · 同名归组</Text>
        <Action
          label="富文本排版"
          run={() => {
            panel.set(false);
            typesetting.set(c());
          }}
        />
        <Text class="dark:text-[#faf7ef]">
          普通编辑保留标题、段落和行内标记。复杂节点请在排版模式修改，转纯文本前自动留版。
        </Text>
        <View class="flex-row gap-2">
          <Input
            class="flex-1 h-9 dark:text-[#faf7ef]"
            placeholder="新卷名"
            testID="volumeName"
            value={volumeInput()}
            onChange={(e) => volumeInput.set(e.value)}
          />
          <Action label="新建空卷" run={addVolume} />
        </View>
        <Text class="dark:text-[#faf7ef]">{volumeStatus()}</Text>
        {emptyVolumes().map((v) => (
          <Action
            label={"在空卷新建章节 · " + v}
            run={() => p.app.manuscript.newChapter(v)}
          />
        ))}
        <Input
          value={c().volume}
          onChange={(e) =>
            p.app.manuscript.setChapter("volume", e.value)
          }
        />
        <View class="flex-row gap-2">
          <Action label="卷上移" run={() => p.app.manuscript.reorder(-1, true)} />
          <Action label="卷下移" run={() => p.app.manuscript.reorder(1, true)} />
        </View>
        <View class="flex-row gap-2">
          <Action label="章上移" run={() => p.app.manuscript.reorder(-1)} />
          <Action label="章下移" run={() => p.app.manuscript.reorder(1)} />
        </View>
        <Action label="参考与素材" run={()=>p.app.cards.show("大纲")}/>
        <Order app={p.app}/>
        <Overview app={p.app}/><Offline app={p.app}/>
        <Panes app={p.app}/>
        <Listening app={p.app}/>
        <Action label="切换打字音" run={p.app.toggleSound} />
        <Transfers app={p.app} />
        <Action
          label="生成续写提示词（离线）"
          run={() =>
            buffer.set(
              "根据设定：" +
                b().notes +
                "，接续以下章节，先列冲突再写下文。\n" +
                c().body,
            )
          }
        />
        <Appearance app={p.app} />
        <Writing app={p.app} />
        <BackupSettings app={p.app} />
        <ModelTools app={p.app} />
        <Charts app={p.app} />
        <Text class="dark:text-[#faf7ef]">Markdown 预览</Text>
        <TextView markdown={c().body} />
      </View>
    </Scroll>
  );
}
