import { destination } from "../core/providers";
import type { ApplicationState } from "../state/application";
import { View, Text, signal } from "nsh";
import { Action } from "../ui/Action";
import { Input } from "nsh/base";
import { Field } from "../ui/Field";
import { bookLabel } from "../core/identity";
export function Queue(p: { app: ApplicationState; agent?: boolean }) {
  const q = p.app.queue;
  const m = q.batch;
  const model = p.app.assistant.model;
  const quoted = signal<ReturnType<typeof q.output>>(undefined);
  const attached = () => !!q.output() && quoted() === q.output();
  return (
    <View class="gap-2">
      {p.agent &&
      p.app.models.scenes.chat.saved() &&
      (q.next() || m.planning()) ? (
        <Field
          testID="proseModel"
          placeholder="本机正文模型名"
          value={model()}
          change={(v) => model.set(v)}
        />
      ) : null}
      {q.next() ? (
        <View class="gap-2">
          <Text class="dark:text-[#faf7ef]">
            逐章断点 · 剩余 {q.pending().length} 章 · {q.next().step?.title}
          </Text>
          {q.next().step?.goal ? (
            <Text class="dark:text-white">
              本章目标 · {q.next().step?.goal}
            </Text>
          ) : null}
          {q.output() ? (
            <Text class="dark:text-[#faf7ef]">{q.output()?.output}</Text>
          ) : null}
          {!q.valid() ? (
            <Text class="dark:text-[#faf7ef]">
              章节已变化，禁止写入。跳过后可在工作流历史查看结果。
            </Text>
          ) : null}
          {q.busy() ? (
            <Text class="dark:text-[#faf7ef]">正在生成本步</Text>
          ) : (
            <View class="gap-2">
              {q.valid() ? (
                q.output() ? (
                  <View class="gap-2">
                    <Action
                      label="采纳至对应空章"
                      run={() => q.advance(true)}
                    />
                    {q.canContinue() ? (
                      <View class="gap-2">
                        <Text class="dark:text-white">
                          下一章将向{destination(q.model())} · {q.model()} 发送以下内容和正文指令。
                          {q.following()}
                        </Text>
                        <Action
                          label={
                            attached()
                              ? "取消带入末尾"
                              : "带入本章末尾 · 最多 600 字"
                          }
                          run={() =>
                            quoted.set(attached() ? undefined : q.output())
                          }
                        />
                        {attached() ? (
                          <Text class="dark:text-white">{q.tail()}</Text>
                        ) : null}
                        <Action
                          label={
                            attached()
                              ? "采纳并带入末尾生成下一章"
                              : "采纳并生成下一章"
                          }
                          run={() => q.advance(true, true, attached())}
                        />
                      </View>
                    ) : null}
                  </View>
                ) : (
                  <View class="gap-2">
                    <Text class="dark:text-[#faf7ef]">
                      仅将下列内容和正文生成指令发送给{destination(q.model())} · {q.model()}
                      ，每章单独确认。重开后不会自动发送。
                    </Text>
                    <Text class="dark:text-[#faf7ef]">{q.preview()}</Text>
                    <Action label="确认生成这一章" run={q.generate} />
                  </View>
                )
              ) : null}
              <Action label="跳过当前断点" run={() => q.advance(false)} />
            </View>
          )}
        </View>
      ) : m.planning() ? (
        <View class="gap-2 p-3 rounded-lg bg-[#eaf0ec] dark:bg-[#183737]">
          <Text class="font-bold dark:text-white">
            末卷连写 · {bookLabel(p.app.session.data(), p.app.session.b())}
          </Text>
          <Text class="text-sm dark:text-white">
            每行一个目标，最多 20 章，每行限 200 字。优先使用末卷结尾的空章。
          </Text>
          <Input
            testID="batchGoals"
            class="h-24 p-2 bg-white text-[#282621] dark:text-white dark:bg-[#20393a]"
            multiline
            placeholder="第一章的目标"
            value={m.text()}
            onChange={(e) => m.change(e.value)}
          />
          <Action label="预览连写计划" run={m.check} />
          {m.error() ? <Text class="dark:text-white">{m.error()}</Text> : null}
          {m.preview() ? (
            <View class="gap-2">
              <Text class="dark:text-white">
                {m.preview()!.volume} · 新增{" "}
                {m.preview()!.rows.filter((r) => r.added).length} 个空章 · 预计{" "}
                {m.preview()!.rows.length} 次正文请求
              </Text>
              {m.preview()!.rows.map((row) => (
                <Text class="dark:text-white">
                  {row.target.title} · {row.goal}
                </Text>
              ))}
              <Text class="text-sm dark:text-white">
                确认后建立断点，先向{destination(m.preview()!.model)} · {m.preview()!.model}{" "}
                发送首章卷章题、目标和正文指令。逐章确认，不自动覆盖正文。
              </Text>
              <Action label="按计划生成首章" run={m.begin} />
            </View>
          ) : null}
          <Action label="取消连写计划" run={m.clear} />
        </View>
      ) : (
        <View class="flex-row flex-wrap gap-2">
          <Action label="制定连写计划" run={() => q.plan()} />
          {!p.agent ? (
            <Action label="建立逐章队列 · 仅空白纯文本章" run={q.start} />
          ) : null}
        </View>
      )}
      <Text class="dark:text-[#faf7ef]">{q.message()}</Text>
    </View>
  );
}
