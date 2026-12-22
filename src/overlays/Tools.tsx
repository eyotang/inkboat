import { Offline } from "../settings/Offline";
import { Panes } from "./Panes";
import { Listening } from "../settings/Listening";
import { Overview } from "../settings/Overview";
import { Appearance } from "../settings/Appearance";
import { Order } from "./Order";
import { Writing } from "../settings/Writing";
import type { ApplicationState } from "../state/application";
import { View, Scroll, Text } from "nsh";
import { Button, Input, TextView } from "nsh/base";
import { Action, dark } from "../ui/Action";
import { Transfers } from "./Transfers";
import { ModelTools } from "./ModelTools";
import { Charts } from "./Charts";
import { BackupSettings } from "../settings/BackupSettings";
export function Tools(p: { app: ApplicationState }) {
  const { b, c } = p.app.session;
  const locked = p.app.workflow.structureLocked;
  const {
    typesetting,
    panel,
    buffer,
    volumeInput,
    volumeStatus,
    addVolume,
    emptyVolumes,
  } = p.app.navigation;
  const groups = [
    ["卷章", "章节与排序"],
    ["偏好", "写作与外观"],
    ["导入导出", "导入与导出"],
    ["统计", "统计与备份"],
    ["模型", "模型与工作流"],
    ["榜单", "平台榜单"],
    ["预览", "Markdown 预览"],
  ];
  const anchors: (() => void)[] = [];
  const heading = (i: number) => (
    <View
      ref={(ref) => {
        anchors[i] = () => ref.reveal({ vertical: "start", animated: false });
      }}
      class="border-b border-[#ded9cc] dark:border-[#405657] py-2 mb-1"
    >
      <Text class="text-lg font-bold text-[#29261f] dark:text-[#faf7ef]">
        {groups[i][1]}
      </Text>
    </View>
  );
  return (
    <View class="flex-1 gap-3">
      <View class="flex-row items-center flex-wrap gap-1">
        {groups.map(([label], i) => (
          <Button
            class="py-2 px-2 rounded-md bg-[#eeece4] dark:bg-[#254340] hover:bg-[#e3dfd3] dark:hover:bg-[#325351]"
            onPress={() => anchors[i]?.()}
          >
            <Text class="text-sm text-[#394b46] dark:text-[#edeee7]">
              {label}
            </Text>
          </Button>
        ))}
        <View class="flex-1" />
        <Action label="返回正文" run={p.app.navigation.enter} />
      </View>
      <Scroll class="flex-1">
        <View class="gap-4 pb-8">
          <View class="gap-3">
            {heading(0)}
            <View class="flex-row gap-3 items-center">
              <Action label="参考与素材" run={() => p.app.cards.show("大纲")} />
              <Action
                label="富文本排版"
                disabled={p.app.workflow.contentLocked()}
                run={() => {
                  panel.set(false);
                  typesetting.set(c());
                }}
              />
            </View>
            <Text class="text-sm text-[#6c665c] dark:text-[#c8d6d3]">
              普通编辑保留标题、段落和行内标记。复杂节点请在排版模式修改，转纯文本前自动留版。
            </Text>
            {locked() ? (
              <Text class="text-sm text-[#6c665c] dark:text-[#c8d6d3]">
                {c().volume} · 自动生文或等待确认期间，目录暂时只读。
              </Text>
            ) : (
              <View class="gap-3">
                <Text class="dark:text-[#faf7ef]">当前章所属卷 · 同名归组</Text>
                <Input
                  class="h-9 rounded-lg bg-white dark:bg-[#20393a] px-2"
                  value={c().volume}
                  onChange={(e) =>
                    p.app.manuscript.setChapter("volume", e.value)
                  }
                />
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
                <View class="flex-row gap-2">
                  <Action
                    label="卷上移"
                    run={() => p.app.manuscript.reorder(-1, true)}
                  />
                  <Action
                    label="卷下移"
                    run={() => p.app.manuscript.reorder(1, true)}
                  />
                  <Action
                    label="章上移"
                    run={() => p.app.manuscript.reorder(-1)}
                  />
                  <Action
                    label="章下移"
                    run={() => p.app.manuscript.reorder(1)}
                  />
                </View>
              </View>
            )}
            <Order app={p.app} />
          </View>
          {heading(1)}
          <Appearance app={p.app} />
          <Writing app={p.app} />
          <Overview app={p.app} />
          <Offline app={p.app} />
          <Panes app={p.app} />
          <Listening app={p.app} />
          <Action label="切换打字音" run={p.app.toggleSound} />
          {heading(2)}
          <Transfers app={p.app} />
          {heading(3)}
          <BackupSettings app={p.app} />
          {heading(4)}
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
          <ModelTools app={p.app} />
          {heading(5)}
          <Charts app={p.app} />
          {heading(6)}
          <TextView markdown={c().body} />
        </View>
      </Scroll>
    </View>
  );
}
