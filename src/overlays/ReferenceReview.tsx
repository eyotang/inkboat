import { Text, View, signal } from "nsh";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";
import { sourceBook, groupOf } from "../core/provenance";
export function ReferenceReview(p: { app: ApplicationState }) {
  const { provenance: m, data } = p.app.session;
  const expanded = signal(false);
  const books = () =>
    [...data().books, ...data().trash.map((x) => x.book)].filter(
      (x) => m.pending(x).length,
    );
  return (
    <View class="gap-2">
      {m.allPending() ? (
        <View class="gap-2">
          <Text class="dark:text-white">
            有旧卡来源待核对。保留原资料，暂停带入模型、单书 JSON 及涉及该书的
            ZIP 导出。
          </Text>
          <Action
            label={expanded() ? "收起来源明细" : "查看旧卡来源"}
            run={() => expanded.set(!expanded())}
          />
          {expanded() ? (
            <View class="gap-2">
              {books().map((owner) => (
                <View class="gap-1">
                  <Text class="dark:text-white">
                    {owner.name} #{owner.localBookId} · 原书号{" "}
                    {sourceBook(owner) || "不明"} · {m.issue(owner)}
                  </Text>
                  <Text class="dark:text-white">
                    原包摘要 {owner.archive?.source || "缺失"}
                  </Text>
                  {m.pending(owner).map((card) => (
                    <Text class="dark:text-white">
                      {card.kind} #{card.referenceId} · {card.title} · 本地分组{" "}
                      {groupOf(card) || "未分组"}
                    </Text>
                  ))}
                </View>
              ))}
              <Text class="dark:text-white">
                请先留存本机全库备份。若缺原文件，选择原始易作
                ZIP，校验通过后取消恢复，再点核对旧卡来源。若原包本身归属异常，请勿覆盖旧库。可在隔离库中修正来源后追加为新书，对照原卡保留改稿。
              </Text>
            </View>
          ) : null}
          <Action label="核对旧卡来源" run={m.retry} />
        </View>
      ) : null}
      {m.message() ? <Text class="dark:text-white">{m.message()}</Text> : null}
    </View>
  );
}
