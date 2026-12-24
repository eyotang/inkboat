import { computed, Text, View, signal } from "nsh";
import { studyDisplay } from "../core/studyDisplay";
import { Action } from "../ui/Action";

export function StudyText(p: { text: string; original?: string }) {
  const raw = signal(false);
  const readable = computed(() => studyDisplay(p.text));
  return (
    <View class="gap-2">
      {raw() ? (
        <Text class="text-xs dark:text-white">{p.original ?? p.text}</Text>
      ) : (
        readable()
          .split(/\n\n(?=### )/)
          .map((part) => {
            const heading = /^### ([^\n]+)\n\n/.exec(part);
            return (
              <View class="gap-1.5">
                {heading ? (
                  <Text class="text-sm font-bold text-[#88442f] dark:text-[#ffbc9a]">
                    {heading[1]}
                  </Text>
                ) : null}
                <Text
                  class="text-sm text-[#322a23] dark:text-[#f3ede4]"
                  style={{ lineHeight: 23 }}
                >
                  {part.slice(heading?.[0].length ?? 0)}
                </Text>
              </View>
            );
          })
      )}
      {p.original || readable() !== p.text ? (
        <View class="flex-row">
          <Action
            compact
            label={raw() ? "返回解读" : "查看原始结果"}
            run={() => raw.set(!raw())}
          />
        </View>
      ) : null}
    </View>
  );
}
