import { View, Text } from "nsh";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";
export function Order(p: { app: ApplicationState }) {
  const { expanded, message, volumes, payload, drop } = p.app.order;
  const { b } = p.app.session;
  return (
    <View class={p.app.session.access.structureLocked() ? "hidden" : "gap-2"}>
      <Action
        label={expanded() ? "收起排序" : "拖动卷章排序"}
        run={() => expanded.set(!expanded())}
      />
      {expanded() ? (
        <View class="gap-2">
          <Text class="dark:text-[#faf7ef]">
            拖卷名排序。同卷拖章节排序，拖到其他卷名可移至该卷末尾。
          </Text>
          <Text class="dark:text-[#faf7ef]">{message()}</Text>
          {volumes().map((v, i) => (
            <View class="gap-1">
              <View
                testID={"order-v-" + i}
                class="py-2 bg-[#eeeae0] dark:bg-[#244041]"
                dragValue={payload("volume", i)}
                onDrop={(e) => drop("volume", i, e.value)}
              >
                <Text class="dark:text-[#faf7ef]">≡　{v}</Text>
              </View>
              {b().chapters.map((c, j) =>
                c.volume === v ? (
                  <View
                    testID={"order-c-" + j}
                    class="py-2 pl-5"
                    dragValue={payload("chapter", j)}
                    onDrop={(e) => drop("chapter", j, e.value)}
                  >
                    <Text class="dark:text-[#faf7ef]">≡　{c.title}</Text>
                  </View>
                ) : null,
              )}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
