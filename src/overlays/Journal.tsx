import { View, Text, computed } from "nsh";
import { Input } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
import { dark } from "../ui/Action";
export function Journal(p: { app: ApplicationState }) {
  const m = p.app.studio.journal;
  const hasOwner = computed<boolean>(() => !!m.owner());
  const count = () => p.app.session.b().chapters.length;
  return (
    <View class="gap-2">
      <Action
        label={m.open() ? "收起拆书笔记" : "离线拆书笔记"}
        run={() => (m.open() ? m.reset() : m.open.set(true))}
      />
      {m.open() ? (
        <View class="gap-2">
          <Text class="dark:text-white">
            随本书自动保存至全库 JSON。笔记不进入模型请求，不计入自动拆解进度。
          </Text>
          <Action
            label={m.whole() ? "返回章节卡" : "全书手记"}
            run={() => m.whole.set(!m.whole())}
          />
          {!m.whole() ? (
            <View class="gap-1">
              <Text class="dark:text-white">
                {m.row()
                  ? m.index() +
                    1 +
                    " / " +
                    count() +
                    " · " +
                    m.row().volume +
                    " · " +
                    m.row().title
                  : "暂无章节"}
              </Text>
              <View class="flex-row flex-wrap gap-2">
                {m.index() > 0 ? (
                  <Action
                    label="上一张章节卡"
                    run={() => m.index.set(m.index() - 1)}
                  />
                ) : null}
                {m.index() + 1 < count() ? (
                  <Action
                    label="下一张章节卡"
                    run={() => m.index.set(m.index() + 1)}
                  />
                ) : null}
              </View>
              {m.row() ? (
                <View class="flex-row flex-wrap gap-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Action
                      label={"强度 " + n + (m.row()?.pace === n ? " ✓" : "")}
                      run={() => m.rate(n)}
                    />
                  ))}
                  <Action label="清除强度" run={() => m.rate()} />
                </View>
              ) : null}
            </View>
          ) : (
            <View>
              {p.app.session.b().chapters.map((c, i) =>
                c.pace ? (
                  <Text class="dark:text-white">
                    {i + 1}. {"●".repeat(c.pace)} {c.pace}/5 · {c.title}
                  </Text>
                ) : null,
              )}
            </View>
          )}
          {hasOwner()
            ? m.fields().map((k, i) => (
                <View>
                  <Text class="dark:text-white">{k}</Text>
                  <Input
                    testID={"note" + i}
                    multiline
                    class="h-20 px-2 rounded"
                    style={{
                      backgroundColor: dark() ? "#20393a" : "#ffffff",
                      color: dark() ? "#faf7ef" : "#282621",
                    }}
                    value={m.owner()?.studyNotes?.[k] ?? ""}
                    onChange={(value) => m.update(k, value.value)}
                  />
                </View>
              ))
            : null}
          <Action label="导出笔记 Markdown" run={m.report.save} />
          <Text class="dark:text-white">{m.report.status()}</Text>
          {m.report.raw() ? (
            <Input
              testID="journalMarkdown"
              readonly
              multiline
              class="h-20 text-[#282621] bg-white"
              value={m.report.raw()}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
