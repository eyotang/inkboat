import { PiTrash } from "./PiTrash";
import { ThreadLocator } from "./ThreadLocator";
import { threadTitles } from "../core/threadGroups";
import { computed, View, Text } from "nsh";
import { Action } from "../ui/Action";
import { Field } from "../ui/Field";
import type { ApplicationState } from "../state/application";
export function Threads(p: {
  app: ApplicationState;
  embedded?: boolean;
  onOpen?: () => void;
}) {
  const m = p.app.studio.directory;
  const title = computed(() => threadTitles(p.app.session.b().runs));
  function open(id: string) {
    if (p.app.studio.busy() || !m.results().some((r) => r.turn?.thread === id))
      return;
    if (p.app.studio.threadId() !== id) m.select(id);
    m.location.set(null);
    if (p.onOpen) {
      m.reset();
      p.onOpen();
    }
  }
  const assigned = () => p.app.studio.history()[0]?.turn?.group || "";
  return (
    <View class="gap-2">
      {p.embedded ? null : (
        <Action
          label={m.opened() ? "收起对话管理" : "搜索与管理对话"}
          run={() => m.opened.set(!m.opened())}
        />
      )}
      {m.opened() ? (
        <View class="gap-2">
          <Field
            testID="threadQuery"
            placeholder="搜索标题、问题、回答或分组"
            value={m.query()}
            change={(s) => m.query.set(s)}
          />
          <View class="flex-row flex-wrap gap-2">
            <Action
              label={m.trash() ? "返回在用对话" : "对话回收站"}
              run={() => {
                m.trash.set(!m.trash());
                m.filter.set("");
                m.query.set("");
              }}
            />
            <Action
              compact
              label="全部分组"
              selected={!m.filter()}
              run={() => m.filter.set("")}
            />
            {m.groups().map((g) => (
              <Action
                compact
                label={"分组 · " + g}
                selected={m.filter() === g}
                run={() => m.filter.set(g)}
              />
            ))}
          </View>
          {!m.trash() &&
          !m.query().trim() &&
          p.app.studio.history().length > 0 ? (
            <View class="gap-1">
              <Text class="text-sm font-bold dark:text-[#f8efe2]">
                当前对话
              </Text>
              {m.renaming() ? (
                <View class="gap-1">
                  <Field
                    testID="threadTitle"
                    placeholder="对话标题，留空恢复自动命名"
                    value={m.title()}
                    change={(s) =>
                      m.title.set(s.replace(/[\r\n]/g, "").slice(0, 80))
                    }
                  />
                  <View class="flex-row flex-wrap gap-2">
                    <Action
                      compact
                      label="保存标题"
                      run={m.rename}
                      disabled={p.app.studio.busy()}
                    />
                    <Action compact label="取消重命名" run={m.cancelRename} />
                  </View>
                </View>
              ) : (
                <View class="flex-row flex-wrap gap-2">
                  <Action compact label="重命名对话" run={m.beginRename} />
                  <Action
                    compact
                    label={
                      p.app.studio.history()[0]?.turn?.pinned
                        ? "取消置顶"
                        : "置顶对话"
                    }
                    run={m.pin}
                    disabled={p.app.studio.busy()}
                  />
                </View>
              )}
              <Field
                testID="threadGroup"
                placeholder="当前对话分组，留空移出"
                value={m.group()}
                change={(s) => m.group.set(s)}
              />
              <Action
                label="设置当前对话分组"
                run={m.assign}
                disabled={p.app.studio.busy() || m.group().trim().length > 40}
              />
              {m.group().trim().length > 40 ? (
                <Text class="text-xs text-[#963d32] dark:text-[#ffa18e]">
                  分组名称最多 40 字
                </Text>
              ) : null}
              {assigned() ? (
                <Action compact label="移出分组" run={() => m.move("")} />
              ) : null}
              {m
                .names()
                .filter((name) => name !== assigned())
                .map((name) => (
                  <Action
                    compact
                    label={"移到「" + name + "」"}
                    run={() => m.move(name)}
                  />
                ))}
            </View>
          ) : null}
          {m.trash() ? <PiTrash app={p.app} /> : null}
          {m.query().trim() && !m.hits().length ? (
            <Text class="text-sm dark:text-[#eee7db]">没有找到相关对话</Text>
          ) : null}
          {m.hits().map(({ run: r, ...hit }) => (
            <View class="gap-1">
              <Action
                label={
                  (m.trash() ? "恢复对话 · " : "打开对话 · ") +
                  title()(r.turn!).slice(0, 35)
                }
                run={() =>
                  m.trash()
                    ? m.change(r.turn!.thread, true)
                    : open(r.turn!.thread)
                }
              />
              {hit.excerpt ? (
                <View class="gap-1">
                  <Text class="text-xs text-[#716452] dark:text-[#d6cab8] line-clamp-4">
                    {hit.field} · {hit.excerpt}
                  </Text>
                  {!m.trash() ? (
                    <Action
                      compact
                      label={"定位" + hit.field}
                      run={() => m.location.set({ ...hit, run: r })}
                    />
                  ) : null}
                </View>
              ) : null}
              {!m.trash() ? (
                <Action
                  label={"回收对话 · " + title()(r.turn!).slice(0, 35)}
                  run={() => m.change(r.turn!.thread, false)}
                />
              ) : null}
            </View>
          ))}
          {m.focused() ? (
            <ThreadLocator
              app={p.app}
              open={() => open(m.focused()!.run.turn!.thread)}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
