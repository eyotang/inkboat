import { View, Text, signal, cleanup, openUrl } from "nsh";
import { Input } from "nsh/base";
import type { ApplicationState } from "../state/application";
import {
  bundledVersion,
  projectUrl,
  readRelease,
  compareRelease,
} from "../core/release";
import { Action } from "../ui/Action";

const card =
  "p-4 gap-3 rounded-xl border border-[#998e783b] bg-[#fbfaf6] dark:bg-[#282722]";
const heading = "text-base font-bold text-[#322920] dark:text-[#efe8db]";
const label = "text-sm text-[#5e5347] dark:text-[#e7ded0]";
export function Updates(p: { app: ApplicationState }) {
  const raw = signal(""),
    result = signal("");
  const notice = signal(""),
    checking = signal(false);
  const release = signal<ReturnType<typeof readRelease> | null>(null);
  let active: AbortController | undefined;
  function cancel() {
    active?.abort();
    active = undefined;
    checking.set(false);
    notice.set("");
  }
  cleanup(cancel);
  async function check() {
    const load = p.app.upstreamRelease;
    if (!load || active) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    active = controller;
    checking.set(true);
    release.set(null);
    notice.set("正在检查更新");
    try {
      const text = await load(controller.signal);
      if (controller !== active) return;
      controller.signal.throwIfAborted();
      const item = readRelease(text, bundledVersion);
      release.set(item);
      notice.set(
        item.delta > 0
          ? "发现砚舟新版本 " + item.version
          : item.delta === 0
            ? "砚舟已是最新"
            : "线上版本早于本机版本",
      );
    } catch {
      if (controller === active) notice.set("检查更新失败，请稍后重试");
    } finally {
      clearTimeout(timer);
      if (controller === active) {
        active = undefined;
        checking.set(false);
      }
    }
  }
  async function website() {
    try {
      if ((await openUrl(projectUrl + "/releases")).opened) return;
    } catch {}
    notice.set("请手动访问 " + projectUrl + "/releases");
  }
  return (
    <View class="gap-4 pb-4">
      <View class={card}>
        <Text class={heading}>客户端更新</Text>
        <Text class={label}>砚舟 {bundledVersion}</Text>
        <Text class={label}>
          手动查询砚舟在 GitHub 发布的版本说明，不会自动下载或安装。
        </Text>
        <View class="flex-row gap-2 flex-wrap">
          {checking() ? (
            <Action label="取消检查" run={cancel} />
          ) : (
            <Action
              label="检查砚舟版本"
              tone="primary"
              run={check}
              disabled={!p.app.upstreamRelease}
            />
          )}
          {release() ? <Action label="查看砚舟发布页" run={website} /> : null}
        </View>
        {notice() ? <Text class={heading}>{notice()}</Text> : null}
        {release() ? (
          <View class="gap-2">
            <Text class={label}>
              {bundledVersion} → {release()!.version}　{release()!.date}
            </Text>
            <Text class={heading}>更新内容</Text>
            <Text class={label}>
              {release()!.notes || "本次更新暂无详细说明。"}
            </Text>
          </View>
        ) : null}
      </View>
      <View class={card}>
        <Text class={heading}>当前版本 {bundledVersion} · 离线检查更新</Text>
        <Text class={label}>
          粘贴本地版本清单，只比较版本号。未核验来源或签名，不下载、不安装。
        </Text>
        <Input
          testID="releaseJson"
          multiline
          class={"h-24 rounded-lg p-3 bg-[#97826410] " + label}
          placeholder={JSON.stringify({ version: bundledVersion })}
          value={raw()}
          onChange={(e) => {
            raw.set(e.value);
            result.set("");
          }}
        />
        <Action
          label="比较版本"
          run={() => result.set(compareRelease(raw()))}
        />
        <Text class={label}>{result()}</Text>
      </View>
    </View>
  );
}
