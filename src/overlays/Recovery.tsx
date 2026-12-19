import { RescueCopy } from "./RescueCopy";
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
            {p.app.session.hasFiles
              ? "两份内容均可读取，无法确定新旧。选择前会分别存档，另一份可在工具中读取覆盖前快照。"
              : "无文件目录。合并后保留两份作品和回收站，沿用所选库设置，另一库的作品作为独立副本追加。空间不足时请勿清除存储。"}
          </Text>
          <Text class="dark:text-[#faf7ef]">
            主文件 · {summary(conflict()!.main)}
          </Text>
          <Text class="dark:text-[#faf7ef]">
            副本 · {summary(conflict()!.backup)}
          </Text>
          {!p.app.session.hasFiles ? (
            <View>
              <RescueCopy
                label="展开主稿 JSON"
                raw={() => conflict()?.main ?? ""}
              />
              <RescueCopy
                label="展开副稿 JSON"
                raw={() => conflict()?.backup ?? ""}
              />
            </View>
          ) : null}
          {!resolving() ? (
            <View class="flex-row gap-3">
              <Action
                label={
                  p.app.session.hasFiles ? "存档并使用主文件" : "合并并使用主稿"
                }
                run={() => resolve("main")}
              />
              <Action
                label={
                  p.app.session.hasFiles ? "存档并使用副本" : "合并并使用副稿"
                }
                run={() => resolve("backup")}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
