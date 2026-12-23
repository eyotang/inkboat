import { TopDialog } from "../ui/TopPrompt";
import { View, Text, cleanup, signal, untracked } from "nsh";
import { Button } from "nsh/base";
import { showBytes } from "../core/space";
import { CenterCard, CenterTheme, centerSerif } from "./CenterParts";
import { StorageSpace } from "./StorageSpace";
import type { ApplicationState } from "../state/application";
import { feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";

export function CenterCache(p: {
  app: ApplicationState;
  onBackups: () => void;
}) {
  const m = p.app.cache,
    c = CenterTheme(),
    details = signal(false),
    confirm = signal<ReturnType<typeof m.prepareTemporary>>(null);
  untracked(() => {
    m.cancel();
    void m.refresh();
  });
  cleanup(m.cancel);
  const action = (
    label: string,
    run: () => void,
    trash = false,
    primary = false,
    disabled = false,
  ) => (
    <Button
      testID={label === "取消" ? "settings-cache-cancel" : undefined}
      accessibilityLabel={label}
      disabled={disabled}
      class={
        "rounded-md border px-5 h-[38px] flex-row items-center gap-2 hover:opacity-80" +
        feedback
      }
      style={{
        borderColor: primary ? c().fill : c().edge,
        backgroundColor: primary ? c().fill : c().control + "66",
        opacity: disabled ? 0.5 : 1,
      }}
      onPress={run}
    >
      {trash ? <Glyph name="trash" color={c().muted} size={14} /> : null}
      <Text
        class="text-sm"
        style={{ ...centerSerif, color: primary ? "#ffffff" : c().ink }}
      >
        {label}
      </Text>
    </Button>
  );
  return (
    <View class="gap-6">
      <CenterCard title="" minHeight={113}>
        <View class="flex-row flex-wrap gap-[18px] items-center">
          <View
            class="items-center justify-center rounded-full w-[62px] h-[62px]"
            style={{ backgroundColor: c().accent + "1b" }}
          >
            <Glyph name="database" color={c().accent} size={22} />
          </View>
          <View class="flex-1 min-w-[160px] items-start gap-1.5">
            <Text
              class="text-[13px]"
              style={{ ...centerSerif, color: c().muted }}
            >
              本地缓存占用
            </Text>
            <Button
              accessibilityLabel="查看存储明细"
              testID="settings-cache-details"
              onPress={() => {
                m.cancel();
                details.set(!details());
              }}
              class={"flex-row items-center gap-1.5" + feedback}
            >
              <Text
                class="text-xl font-bold"
                style={{ ...centerSerif, color: c().ink }}
              >
                {m.measuring()
                  ? "统计中…"
                  : m.keys()
                    ? showBytes(m.keys()!.bytes)
                    : "暂无数据"}
              </Text>
              <Glyph
                name={details() ? "down" : "right"}
                color={c().muted}
                size={11}
              />
            </Button>
            <Text class="text-xs" style={{ ...centerSerif, color: c().muted }}>
              本地键值存储估算，清理仅移除临时缓存，保留作品与偏好
            </Text>
          </View>
          {action(
            "清理缓存",
            () => confirm.set(m.prepareTemporary()),
            true,
            false,
            m.busy() || m.measuring() || !m.keys(),
          )}
        </View>
        {m.status() && !details() ? (
          <Text
            role="status"
            class="mt-2 text-[13px]"
            style={{ color: c().accent }}
          >
            {m.status()}
          </Text>
        ) : null}
      </CenterCard>
      {details() ? (
        <StorageSpace cache={m} onBackups={p.onBackups} detailsOnly />
      ) : null}
      <CenterCard title="作品备份" icon="boxArchive" minHeight={143}>
        <View class="mt-3 gap-3 items-start">
          <Text
            class="text-[13px] leading-5"
            style={{ ...centerSerif, color: c().muted }}
          >
            作品的备份目录、自动备份频率与手动备份统一在「保存与备份」页管理。
          </Text>
          {action("前往保存与备份", p.onBackups)}
        </View>
      </CenterCard>
      {confirm() ? (
        <TopDialog
          open
          accessibilityLabel="清理缓存"
          class="p-4 gap-4 rounded-lg w-[92%] max-w-[420px]"
          style={{ backgroundColor: c().surface }}
          backdropClass="bg-[#00000080]"
          onOpenChange={(e) => {
            if (!e.open) confirm.set(null);
          }}
        >
          <Text
            class="text-lg font-bold"
            style={{ ...centerSerif, color: c().ink }}
          >
            清理缓存
          </Text>
          <Text
            class="text-sm leading-6"
            style={{ ...centerSerif, color: c().ink }}
          >
            清理 {confirm()?.count ?? 0}{" "}
            项临时缓存？作品、备份和偏好设置都会保留。
          </Text>
          <View class="flex-row gap-3 justify-end">
            {action("取消", () => confirm.set(null))}
            {action(
              "清理",
              () => {
                const pending = confirm();
                confirm.set(null);
                m.cancel();
                void pending?.clear();
              },
              false,
              true,
            )}
          </View>
        </TopDialog>
      ) : null}
    </View>
  );
}
