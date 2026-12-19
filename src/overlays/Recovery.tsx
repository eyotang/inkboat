import { View, Text } from "nsh";
import type { ApplicationState } from "../state/application";
import { decode } from "../core/library";
import { Action } from "../ui/Action";
function summary(raw: string) {
  const data = decode(raw);
  const b = data.books[data.index],
    c = b.chapters[b.index];
  return (
    data.books.length +
    " 部 · " +
    b.name +
    " · " +
    (c?.title ?? "空书") +
    " · " +
    (c?.body.slice(-48) ?? "")
  );
}
export function Recovery(p: { app: ApplicationState }) {
  const { conflict, resolve, resolving, status } = p.app.session;
  return (
    <View class="px-5 py-3 gap-2">
      <Text class="dark:text-[#faf7ef]">{status()}</Text>
      {conflict() ? (
        <View class="gap-2">
          <Text class="dark:text-[#faf7ef]">
            两份内容均可读取，无法确定新旧。选择前会分别存档，另一份可在工具中读取覆盖前快照。
          </Text>
          <Text class="dark:text-[#faf7ef]">
            主文件 · {summary(conflict()!.main)}
          </Text>
          <Text class="dark:text-[#faf7ef]">
            副本 · {summary(conflict()!.backup)}
          </Text>
          {!resolving() ? (
            <View class="flex-row gap-3">
              <Action label="存档并使用主文件" run={() => resolve("main")} />
              <Action label="存档并使用副本" run={() => resolve("backup")} />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
