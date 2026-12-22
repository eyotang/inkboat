import { View, Text, Scroll, signal, windowSize } from "nsh";
import { Button } from "nsh/base";
import {
  CenterTheme,
  centerSerif as serif,
  type CenterProps,
} from "../settings/CenterParts";
import { countWords } from "../core/wordCount";
function time(ms: number) {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return ms
    ? d.getFullYear() +
        "-" +
        pad(d.getMonth() + 1) +
        "-" +
        pad(d.getDate()) +
        " " +
        pad(d.getHours()) +
        ":" +
        pad(d.getMinutes())
    : "未知";
}
export function FolderPreview(p: {
  state: CenterProps["app"]["exchange"]["folderRestore"];
  busy: () => boolean;
}) {
  const s = p.state,
    c = CenterTheme(),
    show = signal(false);
  const detail = (text: string, alert = false) => (
    <Text
      class="text-xs leading-5"
      style={{ ...serif, color: alert ? c().accent : c().muted }}
    >
      {text}
    </Text>
  );
  const locked = () => p.busy() || s.confirm();
  return (
    <View class="gap-2">
      <View class="flex-row items-center justify-between">
        {detail(
          s.preview()!.directory +
            " · 识别到 " +
            s.preview()!.books.length +
            " 本作品，已选 " +
            s.selected().length +
            " 本",
        )}
        <Button
          disabled={locked() || !s.available().length}
          testID="folder-all"
          onPress={() => s.toggle()}
        >
          {detail(
            s.selected().length === s.available().length ? "取消全选" : "全选",
            true,
          )}
        </Button>
      </View>
      {detail("每章采用最新可读备份。旧备份可能包含已删除的章节，请核对目录。")}
      <Scroll
        style={{
          height: Math.max(110, Math.min(410, windowSize().height - 350)),
        }}
      >
        {!s.preview()!.books.length
          ? detail(
              "未找到可恢复的自动备份，请确认目录内保留了作品、分卷和章节文件夹。",
              true,
            )
          : null}
        {s.preview()!.books.map((b, i) => (
          <View class="gap-1 py-3 border-b" style={{ borderColor: c().border }}>
            <View class="flex-row items-center justify-between">
              <Button
                class="flex-1 flex-row items-center gap-2"
                testID={"folder-book-" + i}
                disabled={locked() || s.done().includes(b.id)}
                onPress={() => s.toggle(b.id)}
              >
                <View
                  class="rounded border w-4 h-4 items-center justify-center"
                  style={{
                    borderColor: c().edge,
                    backgroundColor: s.selected().includes(b.id)
                      ? c().fill
                      : c().control,
                  }}
                >
                  <Text class="text-xs text-white">
                    {s.selected().includes(b.id) ? "✓" : ""}
                  </Text>
                </View>
                <Text
                  class="text-sm font-bold flex-1"
                  style={{ ...serif, color: c().ink }}
                >
                  {b.title + (s.done().includes(b.id) ? "（已恢复）" : "")}
                </Text>
              </Button>
              {b.chapters.length ? (
                <Button
                  testID={"folder-chapters-" + i}
                  onPress={() =>
                    s.expanded.set(s.expanded() === b.id ? "" : b.id)
                  }
                >
                  {detail(
                    s.expanded() === b.id ? "收起章节" : "查看章节",
                    true,
                  )}
                </Button>
              ) : null}
            </View>
            {detail(
              b.chapters.length +
                " 章 · " +
                b.words +
                " 字 · 最近备份 " +
                time(b.time),
            )}
            {detail(
              "参考资料：" + (b.summary || (b.reference ? "空快照" : "无备份")),
            )}
            {s
              .errors()
              .filter((e) => e.id === b.id)
              .map((e) => detail("未恢复：" + e.message, true))}
            {s.expanded() === b.id ? (
              <View class="pl-6 py-1">
                {b.chapters.map((ch) =>
                  detail(
                    ch.volume +
                      " / " +
                      ch.title +
                      " · " +
                      countWords(ch.textContent) +
                      " 字",
                  ),
                )}
              </View>
            ) : null}
          </View>
        ))}
        {s.preview()!.warnings.length ? (
          <Button
            testID="folder-warnings"
            class="py-2"
            onPress={() => show.set(!show())}
          >
            {detail(
              (show() ? "收起" : "") +
                "扫描提示（" +
                s.preview()!.warnings.length +
                "）",
              true,
            )}
          </Button>
        ) : null}
        {show() ? s.preview()!.warnings.map((w) => detail(w)) : null}
      </Scroll>
      {detail(
        s.confirm()
          ? "将新建 " +
              s.selected().length +
              " 本带「（恢复）」后缀的作品。原稿和备份文件均保留。"
          : s.done().length
            ? "已恢复 " +
              s.done().length +
              " 本作品，查看作品将关闭设置并放弃未保存的设置。"
            : "仅恢复正文、排版和参考资料，不包含设置和码字统计。",
        s.confirm(),
      )}
    </View>
  );
}
