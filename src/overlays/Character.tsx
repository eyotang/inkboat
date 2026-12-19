import { View, Text, signal } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import { roles, descriptions } from "../core/character";
import type { ApplicationState } from "../state/application";
export function Character(p: { cards: ApplicationState["cards"] }) {
  const m = p.cards,
    expanded = signal(false);
  const profile = () => m.active()?.character;
  return (
    <View class="gap-2">
      <Action
        label={expanded() ? "收起角色资料" : "角色资料"}
        run={() => expanded.set(!expanded())}
      />
      {expanded() ? (
        <View class="gap-2">
          <View class="flex-row flex-wrap gap-3">
            {roles.map((label, role) => (
              <Action
                label={(profile()?.role === role ? "✓ " : "") + label}
                run={() => m.profile({ role })}
              />
            ))}
          </View>
          <View class="flex-row gap-3">
            {["女", "男", "其他"].map((v, gender) => (
              <Action
                label={(profile()?.gender === gender ? "✓ " : "") + v}
                run={() => m.profile({ gender })}
              />
            ))}
          </View>
          {(
            [
              ["group", "分组"],
              ["age", "年龄"],
            ] as const
          ).map(([k, title]) => (
            <View>
              <Text class="dark:text-white">{title}</Text>
              <Input
                testID={"profile-" + k}
                class="dark:text-white"
                value={profile()?.[k] ?? ""}
                onChange={(e) => m.profile({ [k]: e.value })}
              />
            </View>
          ))}
          <Text class="dark:text-white">标签（用顿号分隔）</Text>
          <Input
            testID="profile-tags"
            class="dark:text-white"
            value={profile()?.tags?.join("、") ?? ""}
            onChange={(e) =>
              m.profile({ tags: e.value ? e.value.split("、") : [] })
            }
          />
          <Text class="dark:text-white">别名（用顿号分隔）</Text>
          <Input
            testID="aliases"
            class="dark:text-white"
            value={profile()?.aliases?.join("、") ?? ""}
            onChange={(e) =>
              m.profile({ aliases: e.value ? e.value.split("、") : [] })
            }
          />
          {(Object.keys(descriptions) as (keyof typeof descriptions)[]).map(
            (k) => (
              <View>
                <Text class="dark:text-white">{descriptions[k]}</Text>
                <Input
                  testID={"profile-" + k}
                  class="h-20 dark:text-white"
                  multiline
                  value={profile()?.[k] ?? ""}
                  onChange={(e) => m.profile({ [k]: e.value })}
                />
              </View>
            ),
          )}
        </View>
      ) : null}
    </View>
  );
}
