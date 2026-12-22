import { View, Text, signal } from "nsh";
import { Action } from "../ui/Action";
import { DraftBody } from "./DraftBody";
import { count } from "../core/library";
import type { Run } from "../core/writing";
import type { ApplicationState } from "../state/application";
export function Revision(p: { app: ApplicationState; run: Run }) {
  const m = p.app.studio.agent.revisions,
    r = p.run;
  const check = signal(false),
    editing = signal(false),
    c = () => m.target(r);
  return (
    <View class="gap-2 p-3 bg-[#eaf0ec] dark:bg-[#183737] rounded-lg">
      <Text class="font-bold dark:text-white">
        改稿候选 · {r.revision!.title}
      </Text>
      {r.applied || r.revision!.declined ? (
        <Text class="dark:text-white">
          {r.applied ? "已采纳候选" : "已放弃候选"}
        </Text>
      ) : (
        <View class="gap-2">
          <Text class="dark:text-white">
            {c() ? c()!.volume + " · " + c()!.title : "原章已不存在"}
          </Text>
          {m.matches(r) ? (
            <View class="gap-2">
              <Action
                label={check() ? "收起原文" : "对照原文"}
                run={() => check.set(!check())}
              />
              {check() ? (
                <View class="gap-2">
                  <Text class="text-sm dark:text-white">
                    原文 · 采用前保留历史版本，章名不变
                  </Text>
                  {r.revision!.range ? (
                    <Text class="text-sm dark:text-white">
                      只替换选段，保留前后文和原有排版。新文字不沿用选段样式。
                    </Text>
                  ) : c()!.rich || c()!.formatted ? (
                    <Text class="text-sm text-[#9a4517] dark:text-[#ffc591]">
                      整章采用会重建普通段落，原排版可从章节历史恢复。
                    </Text>
                  ) : null}
                  <Text class="dark:text-white">{c()!.body}</Text>
                </View>
              ) : null}
            </View>
          ) : (
            <Text class="text-[#a43520] dark:text-[#ffaf90]">
              原章已变化，不能覆盖。请重新读取章节。
            </Text>
          )}
        </View>
      )}
      <Text class="text-sm dark:text-white">
        {r.turn?.draftEdit?.manual
          ? "本机编辑"
          : r.revision!.verbatim
            ? "本轮提供的定稿"
            : "模型改写的候选正文"}{" "}
        · {count(r.output)} 字
      </Text>
      <DraftBody
        app={p.app}
        run={r}
        available={() => m.matches(r)}
        editing={editing}
        checking={check}
      />
      {!editing() &&
      !r.applied &&
      !r.revision!.declined &&
      !p.app.studio.busy() ? (
        <View class="flex-row flex-wrap gap-3">
          {check() && m.matches(r) ? (
            m.projection(r) === null ? (
              <Text class="text-[#a43520] dark:text-[#ffaf90]">
                选段与原排版无法对应，未修改原章。
              </Text>
            ) : (
              <Action label="确认采用候选正文" run={() => m.decide(r, true)} />
            )
          ) : null}
          <Action label="放弃候选" run={() => m.decide(r, false)} />
        </View>
      ) : null}
    </View>
  );
}
