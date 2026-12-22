import { View, Text } from "nsh";
import type { WritingDecision as Decision } from "../state/writingPreparation";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
export function WritingDecision(p: {
  request: Decision;
  app: ApplicationState;
}) {
  const req = p.request,
    agent = p.app.studio.agent;
  return (
    <View class="gap-3 rounded-xl p-4 bg-[#fffdf8] dark:bg-[#2b2724]">
      <Text class="font-bold text-base dark:text-white">
        {req.kind === "volume"
          ? "新章节放在哪一卷？"
          : req.kind === "book"
            ? "确认创建并切换作品"
            : "确认保存作品资料"}
      </Text>
      {req.kind === "volume"
        ? req.volumes.map((v) => (
            <Action
              label={v.title + " · " + v.count + " 章"}
              run={() => agent.decideWriting(req, v.id)}
            />
          ))
        : req.items.map((item) => (
            <View class="gap-1">
              <Text class="font-bold dark:text-white">{item.title}</Text>
              <Text class="dark:text-[#e3ddcc]">{item.detail}</Text>
            </View>
          ))}
      <View class="flex-row flex-wrap gap-2">
        {req.kind !== "volume" ? (
          <Action
            label={
              req.kind === "book"
                ? "创建新书并切换"
                : "确认采用 " + req.items.length + " 份资料"
            }
            tone="primary"
            run={() => agent.decideWriting(req, "apply")}
          />
        ) : null}
        <Action
          label={req.kind === "volume" ? "取消选卷" : "取消本次采用"}
          run={agent.cancel}
        />
      </View>
    </View>
  );
}
