import { Scroll, View, Text, windowSize } from "nsh";
import { Button } from "nsh/base";
import {
  CenterTheme,
  CenterSwitch,
  centerSerif as serif,
  type CenterProps,
} from "../settings/CenterParts";
export function ArchivePreview(p: {
  state: CenterProps["app"]["exchange"];
  busy: () => boolean;
  replace: () => boolean;
  safety: () => boolean;
  destination: () => string;
  toggle: () => void;
  mode: (replace: boolean) => void;
  pick: () => void;
}) {
  const c = CenterTheme(),
    x = p.state;
  const option = (replace: boolean, label: string, detail: string) => (
    <Button
      class="flex-row items-start gap-3 rounded-lg border px-3 py-2.5"
      disabled={p.busy()}
      accessibilityLabel={label}
      onPress={() => p.mode(replace)}
      style={{
        borderColor: p.replace() === replace ? c().accent : c().border,
        backgroundColor: p.replace() === replace ? c().subtle : c().control,
      }}
    >
      <View
        class="rounded-full w-4 h-4 mt-0.5 border justify-center items-center"
        style={{ borderColor: p.replace() === replace ? c().accent : c().edge }}
      >
        {p.replace() === replace ? (
          <View
            class="rounded-full w-2.5 h-2.5"
            style={{ backgroundColor: c().accent }}
          />
        ) : null}
      </View>
      <View class="flex-1 gap-1">
        <Text class="text-sm font-bold" style={{ ...serif, color: c().ink }}>
          {label}
        </Text>
        <Text
          class="text-xs leading-[18px]"
          style={{ ...serif, color: c().muted }}
        >
          {detail}
        </Text>
      </View>
    </Button>
  );
  const details = () => x.staged()?.inspection;
  return (
    <View class="gap-3">
      <Text class="text-sm" style={{ ...serif, color: c().muted }}>
        选择由「一键备份」生成的 .zip 文件，核对后恢复。
      </Text>
      <View class="flex-row items-center gap-3">
        <Text
          class="flex-1 text-sm line-clamp-1"
          style={{ ...serif, color: c().ink }}
        >
          {x.staged()?.filename || "尚未选择备份文件"}
        </Text>
        <Button
          class="rounded-md border h-9 px-4 justify-center"
          style={{ borderColor: c().edge, backgroundColor: c().control }}
          disabled={p.busy()}
          onPress={p.pick}
          testID="sync-choose-archive"
        >
          <Text class="text-sm" style={{ ...serif, color: c().ink }}>
            {p.busy() ? "读取中…" : "选择文件"}
          </Text>
        </Button>
      </View>
      {details() ? (
        <Scroll
          style={{
            height: Math.max(
              95,
              Math.min(446, windowSize().height * 0.85 - 230),
            ),
          }}
        >
          <View class="gap-2.5">
            <View
              class="rounded-lg px-3 py-2.5 gap-1.5"
              style={{ backgroundColor: c().subtle }}
            >
              {details()!.map(([label, value]) => (
                <View class="flex-row gap-3">
                  <Text
                    class="w-16 text-[13px] leading-5"
                    style={{ ...serif, color: c().muted }}
                  >
                    {label}
                  </Text>
                  <Text
                    class="flex-1 text-[13px] leading-5"
                    style={{ ...serif, color: c().ink }}
                  >
                    {value}
                  </Text>
                </View>
              ))}
            </View>
            {option(
              true,
              "完整覆盖",
              "替换本机书库和导入字体列表。包内有提示词文档时替换对应文件，移出多余的技能文档。覆盖前自动保存本机书库与字体选择，以便恢复。",
            )}
            {option(
              false,
              "合并到现有数据",
              "保留本机作品，备份中的作品作为独立副本加入。使用备份中的写作与界面偏好，同一字体保留本机名称，同名提示词保留本机文件。",
            )}
            {p.replace() ? (
              p.destination() ? (
                <CenterSwitch
                  testID="sync-safety"
                  label="恢复前先将当前数据备份为 ZIP（推荐）"
                  hint={
                    p.safety()
                      ? "可能含私密设置和字体。保存到 " + p.destination()
                      : "仅保留本机快照"
                  }
                  on={p.safety()}
                  disabled={p.busy()}
                  run={p.toggle}
                />
              ) : (
                <Text class="text-xs" style={{ ...serif, color: c().muted }}>
                  当前书架为空，仅保留本机快照。
                </Text>
              )
            ) : null}
            <Text
              class="text-xs leading-[18px]"
              style={{ ...serif, color: c().muted }}
            >
              {x.previewSummary()}
            </Text>
            <View class="gap-1">
              {x.staged()?.data.books.map((b) => (
                <Text
                  class="text-xs line-clamp-1"
                  style={{ ...serif, color: c().ink }}
                >
                  {b.name + " · " + b.chapters.length + " 章"}
                </Text>
              ))}
              {x.staged()?.fontTransfer?.rows.map((f) => (
                <Text
                  class="text-xs line-clamp-1"
                  style={{ ...serif, color: c().ink }}
                >
                  {"字体 · " +
                    f.label +
                    (f.id === x.staged()?.fontTransfer?.selected
                      ? "（正文）"
                      : "")}
                </Text>
              ))}
            </View>
          </View>
        </Scroll>
      ) : x.zipMessage() ? (
        <Text class="text-sm" style={{ ...serif, color: c().accent }}>
          {x.zipMessage()}
        </Text>
      ) : null}
      {details() ? (
        <Text
          class="text-xs leading-[18px]"
          style={{ ...serif, color: c().accent }}
        >
          {p.busy() ||
          (!x.confirmReplace() && x.zipMessage() !== x.previewSummary())
            ? x.zipMessage()
            : x.confirmReplace()
              ? "确认完整覆盖？当前作品将被替换，未保存的设置会被放弃。"
              : "文档仅恢复为文本，技能脚本不会运行。恢复后未保存的设置会被放弃。"}
        </Text>
      ) : null}
    </View>
  );
}
