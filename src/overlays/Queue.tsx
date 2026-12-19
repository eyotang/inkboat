import type { ApplicationState } from "../state/application";
import { View, Text } from "nsh";
import { Action } from "../ui/Action";
export function Queue(p: { app: ApplicationState }) {
  const q = p.app.queue;
  return (
    <View class="gap-2">
      {q.next() ? (
        <View class="gap-2">
          <Text class="dark:text-[#faf7ef]">
            逐章断点 · 剩余 {q.pending().length} 章 · {q.next().step?.title}
          </Text>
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
                  <Action label="采纳至对应空章" run={() => q.advance(true)} />
                ) : (
                  <View class="gap-2">
                    <Text class="dark:text-[#faf7ef]">
                      仅将下列卷章题和正文生成指令发送给上方本机模型，每章单独确认。重开后不会自动发送。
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
      ) : (
        <Action label="建立逐章队列 · 仅空白纯文本章" run={q.start} />
      )}
      <Text class="dark:text-[#faf7ef]">{q.message()}</Text>
    </View>
  );
}
