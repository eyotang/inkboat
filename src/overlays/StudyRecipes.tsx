import { signal, Text, View } from "nsh";
import type { ApplicationState } from "../state/application";
import type { StudyRecipe } from "../core/studyRecipes";
import { Action } from "../ui/Action";
import { ink, subtle, heading } from "./StudySource";
export function StudyRecipes(p: { app: ApplicationState }) {
  const m = p.app.studio.breakdown;
  const selected = signal<StudyRecipe | null>(null);
  const recipes = () =>
    p.app.session
      .b()
      .studyProject?.recipes?.filter((r) => r.deletedAt === undefined) ?? [];
  return (
    <View class="gap-2">
      {recipes().length ? <Text class={heading}>可复用配方</Text> : null}
      {recipes().map((r) => (
        <View class="gap-2 p-3 border border-[#998e7840] rounded-lg">
          <View class="flex-row items-center gap-2">
            <Text class={"flex-1 font-semibold " + ink}>{r.title}</Text>
            <Action
              testID={"recipeRemove-" + r.id}
              compact
              label="删除"
              disabled={m.running()}
              run={() => selected.set(r)}
            />
          </View>
          {selected() === r ? (
            <View class="gap-2 rounded-md bg-[#a8372512] p-3">
              <Text class={ink}>删除这条配方？</Text>
              <View class="flex-row gap-2 justify-end">
                <Action compact label="取消" run={() => selected.set(null)} />
                <Action
                  compact
                  tone="destructive"
                  label="确认删除配方"
                  disabled={m.running()}
                  run={() => {
                    m.removeRecipe(r);
                    selected.set(null);
                  }}
                />
              </View>
            </View>
          ) : null}
          {r.steps.map((step) => (
            <View class="flex-row gap-2">
              <Text class={"w-20 font-semibold " + subtle}>
                {step.position}
              </Text>
              <Text class={"flex-1 " + ink}>{step.tasks}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
