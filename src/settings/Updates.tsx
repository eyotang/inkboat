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
type UpdateState = NonNullable<ApplicationState["updates"]>;
function Installer(p: { updates: UpdateState; website: () => Promise<void> }) {
  const m = p.updates;
  const idle = () => m.phase() === "idle";
  const item = m.release;
  return (
    <View class={card} testID="desktop-updater">
      <View class="flex-row flex-wrap items-center justify-between gap-3">
        <Text class={heading}>砚舟 {bundledVersion}</Text>
        <View class="flex-row gap-1 flex-wrap">
          {(["auto", "notify", "off"] as const).map((mode) => (
            <Action
              compact
              selected={m.mode() === mode}
              label={
                { auto: "后台下载", notify: "仅提醒", off: "手动检查" }[mode]
              }
              run={() => m.setMode(mode)}
            />
          ))}
        </View>
      </View>
      <Text class={label}>
        {m.mode() === "auto"
          ? "每天检查一次，后台下载后在侧栏标记。由你决定何时安装并重启。"
          : m.mode() === "notify"
            ? "每天检查一次，有新版本时在侧栏标记，由你决定是否下载。"
            : "已关闭后台检查和下载。你可以随时手动检查版本。"}
      </Text>
      {item() ? (
        <View class="gap-2">
          <Text class={heading}>
            {item()!.delta > 0
              ? "可更新到 " +
                item()!.version +
                " · " +
                Math.ceil((item()!.size || 0) / 1048576) +
                " MB"
              : "当前已是最新版本"}
          </Text>
          {item()!.notes ? <Text class={label}>{item()!.notes}</Text> : null}
        </View>
      ) : null}
      {m.phase() === "downloading" ? (
        <View class="gap-2">
          <Text class={label}>
            {m.percent() === 100
              ? "正在验证更新包…"
              : "正在下载 " + m.percent() + "%"}
          </Text>
          <View class="h-1.5 rounded-full bg-[#97826430] overflow-hidden">
            <View
              class="h-full bg-[#824434] dark:bg-[#e79873]"
              style={{ width: (m.percent() + "%") as `${number}%` }}
            />
          </View>
        </View>
      ) : null}
      {m.phase() === "ready" ? (
        <Text class={label}>
          签名和文件校验通过。安装将退出砚舟，完成后重新打开。
          {item()?.platform === "ubuntu" ? "系统将请求管理员授权。" : ""}
        </Text>
      ) : null}
      {m.phase() === "installing" ? (
        <Text class={label}>正在保存作品、备份书库和准备安装…</Text>
      ) : null}
      <View class="flex-row flex-wrap gap-2">
        {idle() ? (
          <>
            {(item()?.delta ?? 0) > 0 ? (
              <Action tone="primary" label="下载更新" run={m.download} />
            ) : null}
            <Action label="检查砚舟版本" run={m.check} />
            <Action label="查看砚舟发布页" run={p.website} />
          </>
        ) : m.phase() === "installing" ? null : (
          <>
            {m.phase() === "ready" ? (
              <Action tone="primary" label="安装并重启" run={m.install} />
            ) : null}
            <Action
              label={
                m.phase() === "checking"
                  ? "取消检查"
                  : m.phase() === "ready"
                    ? "放弃安装"
                    : "取消下载"
              }
              run={m.stop}
            />
          </>
        )}
      </View>
    </View>
  );
}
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
    p.app.toast.show(
      "updateNotice",
      "请手动访问 " + projectUrl + "/releases",
      "warning",
    );
  }
  return (
    <View class="gap-4 pb-4">
      {p.app.updates ? (
        <Installer updates={p.app.updates} website={website} />
      ) : (
        <View class={card}>
          <Text class={heading}>客户端更新</Text>
          <Text class={label}>砚舟 {bundledVersion}</Text>
          <Text class={label}>
            从公共更新清单查询版本说明，不会自动下载或安装。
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
      )}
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
