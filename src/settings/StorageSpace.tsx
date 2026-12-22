import { Canvas, Text, View, cleanup, untracked } from "nsh";
import type { ApplicationState } from "../state/application";
import { rankLabel, showBytes, type RankFile } from "../core/space";
import { Action, dark } from "../ui/Action";

type Props = {
  cache: ApplicationState["cache"];
  onBackups?: () => void;
  detailsOnly?: boolean;
};
const pane = "rounded-xl border border-[#998e783b] p-4 gap-3 bg-[#9a876609]";
const ink = "text-sm text-[#594f44] dark:text-[#d5ccc1]";
const small = "text-xs text-[#75695a] dark:text-[#d0c4b7]";
const heading = "text-base font-bold text-[#322920] dark:text-[#efe8db]";

function Detail(p: { file: RankFile }) {
  return (
    <View class="gap-1 border-t border-[#a79c8a45] pt-2">
      <View class="flex-row items-center gap-2 flex-wrap">
        <Text class={ink}>{rankLabel(p.file.name)}</Text>
        <Text class={heading}>{showBytes(p.file.size)}</Text>
      </View>
      <Text class={small}>
        {p.file.name} · {new Date(p.file.time).toLocaleString()}
      </Text>
    </View>
  );
}

export function StorageSpace(p: Props) {
  const c = p.cache;
  const removable = () =>
    c.summary()?.groups.find((group) => group.name === "榜单缓存");
  const amount = () =>
    c.summary() && removable() ? showBytes(removable()!.bytes) : "—";
  if (p.onBackups) untracked(() => void c.refresh());
  cleanup(c.cancel);
  return (
    <View class="gap-4">
      <View class={pane}>
        {p.onBackups ? (
          <View class="flex-row flex-wrap gap-3 items-center">
            <Canvas
              style={{ width: 60, height: 60 }}
              draw={(cx) => {
                const portion =
                  (removable()?.bytes ?? 0) / (c.summary()?.bytes || 1);
                cx.strokeStyle = dark() ? "#b292763d" : "#9d81502c";
                cx.lineWidth = 5;
                cx.beginPath();
                cx.arc(30, 30, 26, 0, 2 * Math.PI);
                cx.stroke();
                cx.strokeStyle = dark() ? "#ffc3a2" : "#963f2d";
                if (portion > 0) {
                  cx.beginPath();
                  cx.arc(
                    30,
                    30,
                    26,
                    -Math.PI / 2,
                    (2 * portion - 0.5) * Math.PI,
                  );
                  cx.stroke();
                }
                cx.lineWidth = 1.7;
                cx.beginPath();
                cx.ellipse(30, 23, 9, 3, 0, 0, 2 * Math.PI);
                cx.stroke();
                for (const y of [23, 30]) {
                  cx.beginPath();
                  cx.moveTo(21, y);
                  cx.lineTo(21, y + 7);
                  cx.bezierCurveTo(21, y + 11, 39, y + 11, 39, y + 7);
                  cx.lineTo(39, y);
                  cx.stroke();
                }
              }}
            />
            <View class="flex-1 gap-1 min-w-[112px]">
              <Text class={ink}>本地缓存占用</Text>
              <Text class="text-2xl font-bold text-[#392f21] dark:text-[#fff7ee]">
                {c.measuring() ? "统计中…" : amount()}
              </Text>
            </View>
            <Action
              compact
              label="刷新统计"
              disabled={c.measuring() || c.busy()}
              run={() => {
                c.cancel();
                void c.refresh();
              }}
            />
          </View>
        ) : null}
        <Text class={ink}>
          只清理本机榜单样本和名次历史。作品、备份、导出文件与设置均保留。
        </Text>
        {c.status() ? <Text class={ink}>{c.status()}</Text> : null}
        {c.confirm() ? (
          <View class="gap-2">
            <Text class={heading}>将清理以下文件</Text>
            {c.entries().map((file) => (
              <Detail file={file} />
            ))}
            <View class="flex-row flex-wrap gap-2">
              <Action
                tone="destructive"
                label="确认清理榜单缓存"
                run={c.clear}
              />
              <Action label="取消清理" run={c.cancel} />
            </View>
          </View>
        ) : (
          <View class="flex-row flex-wrap gap-2">
            <Action label="查看榜单缓存" disabled={c.busy()} run={c.scan} />
          </View>
        )}
        {c.freed() !== null ? (
          <Text class={ink}>已释放 {showBytes(c.freed()!)}</Text>
        ) : null}
        {c.retained().length ? (
          <View class="gap-2">
            <Text class={heading}>未清理的文件</Text>
            {c.retained().map((file) => (
              <Detail file={file} />
            ))}
          </View>
        ) : null}
      </View>
      {p.onBackups ? (
        <View class="gap-4">
          <View class={pane}>
            <View class="flex-row gap-2 items-center flex-wrap">
              <Text class={heading}>应用数据目录</Text>
              <View class="flex-1" />
              {c.summary() ? (
                <Text class={heading}>
                  {c.summary()!.files} 个文件 · {showBytes(c.summary()!.bytes)}
                </Text>
              ) : null}
            </View>
            {c.notice() ? <Text class={ink}>{c.notice()}</Text> : null}
            {c.summary()?.groups.map((group) => (
              <View class="gap-1.5">
                <View class="flex-row items-center gap-2 flex-wrap">
                  <Text class={ink}>{group.name}</Text>
                  <View class="flex-1" />
                  <Text class={small}>{group.count} 份</Text>
                  <Text class={ink}>{showBytes(group.bytes)}</Text>
                </View>
                <View class="h-1.5 rounded-full bg-[#a68f6a24] overflow-hidden">
                  <View
                    class={
                      group.name === "榜单缓存"
                        ? "h-1.5 rounded-full bg-[#b35436]"
                        : "h-1.5 rounded-full bg-[#937750] dark:bg-[#c8b289]"
                    }
                    style={{
                      width: ((100 * group.bytes) / (c.summary()!.bytes || 1) +
                        "%") as `${number}%`,
                    }}
                  />
                </View>
              </View>
            ))}
            {c.summary()?.skipped ? (
              <Text class={small}>
                有 {c.summary()!.skipped} 项为链接、特殊文件或无法读取，未计入。
              </Text>
            ) : null}
            {c.keys() ? (
              <Text class={small}>
                本地键值存储 · {c.keys()!.count} 项 · 估算{" "}
                {showBytes(c.keys()!.bytes)}，单独列示
              </Text>
            ) : null}
          </View>
          {!p.detailsOnly ? (
            <View class={pane}>
              <Text class={heading}>作品备份</Text>
              <Text class={ink}>
                在「保存与备份」管理备份目录、自动备份频率与手动备份。
              </Text>
              <View class="items-start">
                <Action label="前往保存与备份" run={() => p.onBackups?.()} />
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
