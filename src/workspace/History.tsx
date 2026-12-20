import { View, Text, Scroll, computed, signal, windowSize } from "nsh";
import { Button, Input } from "nsh/base";
import { count } from "../core/library";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
import { Glyph } from "./Glyph";

// Limit the comparison to the changed span of paragraphs. Keep common context
// accessible in the full text view without a quadratic diff on long chapters.
function changed(before: string, after: string) {
  const a = before.split("\n"),
    b = after.split("\n");
  let first = 0,
    end = a.length,
    last = b.length;
  while (first < end && first < last && a[first] === b[first]) first++;
  while (end > first && last > first && a[end - 1] === b[last - 1]) {
    end--;
    last--;
  }
  return {
    first: first + 1,
    old: a.slice(first, end).join("\n"),
    current: b.slice(first, last).join("\n"),
  };
}
export function History(p: { app: ApplicationState; docked?: boolean }) {
  const { c, data } = p.app.session;
  const input = signal(""),
    comparing = signal(false);
  const index = () => (input() === "" ? 0 : Number(input()) - 1);
  const text = () => c().history[index()];
  const pending = signal<{
    revision: ReturnType<typeof data>;
    index: number;
  } | null>(null);
  const confirm = () =>
    pending()?.revision === data() && pending()?.index === index();
  const difference = computed(() => changed(text() ?? "", c().body));
  function select(value: string) {
    pending.set(null);
    input.set(value);
  }
  function request(i: number) {
    if (c().history[i] === undefined) return;
    if (i !== index()) select(String(i + 1));
    pending.set({ revision: data(), index: i });
  }
  function recover() {
    if (!confirm()) return;
    p.app.manuscript.recover(index());
    select("");
    comparing.set(false);
  }
  return (
    <View
      class="rounded-xl bg-[#f5f3ec] dark:bg-[#1a3232] border border-[#e0dacf] dark:border-[#355051] p-3 gap-2"
      style={
        p.docked
          ? { flex: 1 }
          : { height: Math.max(172, Math.min(340, windowSize().height - 295)) }
      }
    >
      <View class="flex-row items-center gap-2">
        <Glyph name="clock" />
        <Text class="text-sm font-bold text-[#40392e] dark:text-[#faf7ef] flex-1">
          已留存 {c().history.length} 版
        </Text>
        <Action
          label="留存版本"
          run={() => {
            p.app.manuscript.keep();
            select("");
          }}
        />
        <Action label="恢复上版" run={() => request(0)} />
        <Action label="收起历史" run={() => p.app.navigation.section.set("")} />
      </View>
      {c().history.length ? (
        <View class="flex-1 gap-2">
          <View class="flex-1 flex-row gap-3">
            <Scroll class="w-[100px]">
              {c().history.map((body, i) => (
                <Button
                  class={
                    i === index()
                      ? "rounded-md px-2 py-2 bg-[#f2e0d6] dark:bg-[#503933]"
                      : "rounded-md px-2 py-2 hover:bg-[#ece8df] dark:hover:bg-[#344948]"
                  }
                  onPress={() => select(String(i + 1))}
                >
                  <Text class="text-sm text-[#38332a] dark:text-[#f7f6ef]">
                    第 {i + 1} 版
                  </Text>
                  <Text class="text-xs text-[#6b6155] dark:text-[#c4d3ce]">
                    {count(body)} 字{c().formats?.[i] ? " · 排版" : ""}
                  </Text>
                </Button>
              ))}
            </Scroll>
            <Scroll class="flex-1 rounded-lg bg-[#fffefa] dark:bg-[#122526]">
              <View class="p-3 gap-2">
                {text() === undefined ? (
                  <Text class="text-sm dark:text-white">请选择已有版本</Text>
                ) : comparing() ? (
                  text() === c().body ? (
                    <Text class="text-sm dark:text-white">
                      正文文字相同，排版可能不同
                    </Text>
                  ) : (
                    <View class="gap-2">
                      <Text class="text-xs text-[#8d3b29] dark:text-[#ffaa8e]">
                        所选版本 · 从第 {difference().first} 段起
                      </Text>
                      <Text class="text-sm leading-6 text-[#8d3b29] dark:text-[#ffbea9]">
                        {difference().old || "（空）"}
                      </Text>
                      <Text class="text-xs text-[#28665a] dark:text-[#98dbcd]">
                        当前正文
                      </Text>
                      <Text class="text-sm leading-6 text-[#24564b] dark:text-[#b5ecdb]">
                        {difference().current || "（空）"}
                      </Text>
                    </View>
                  )
                ) : (
                  <Text class="text-sm leading-6 text-[#2d2a26] dark:text-[#faf7ef]">
                    {text() || "（空稿）"}
                  </Text>
                )}
              </View>
            </Scroll>
          </View>
          {confirm() ? (
            <View class="flex-row gap-2 items-center">
              <Text class="flex-1 text-xs text-[#963e2c] dark:text-[#ffb39b]">
                用第 {index() + 1} 版替换正文，当前稿将保留
              </Text>
              <Action label="取消恢复" run={() => pending.set(null)} />
              <Button
                class="px-3 py-2 rounded-md bg-[#a63a27]"
                onPress={recover}
              >
                <Text class="text-sm text-white">确认恢复</Text>
              </Button>
            </View>
          ) : (
            <View class="flex-row gap-2 items-center">
              <Input
                class="flex-1 h-8 text-sm dark:text-white"
                testID="versionIndex"
                placeholder="版本序号"
                value={input()}
                onChange={(e) => select(e.value)}
              />
              <Action
                label={comparing() ? "查看全文" : "与当前对比"}
                run={() => comparing.set(!comparing())}
              />
              <Action label="恢复所选版本" run={() => request(index())} />
            </View>
          )}
        </View>
      ) : (
        <Text class="text-sm text-[#645c50] dark:text-[#c2d2cf]">
          还没有历史版本。点“留存版本”保存当前稿。
        </Text>
      )}
    </View>
  );
}
