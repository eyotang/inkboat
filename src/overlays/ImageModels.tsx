import { View, Text, Scroll, signal, cleanup, windowSize } from "nsh";
import { Dialog } from "nsh/base";
import { Action } from "../ui/Action";
import { Field } from "../ui/Field";
import {
  imageTarget,
  sdCode,
  imageProviders,
  type ImageProfile,
} from "../core/imageModels";
import { remoteCode, DeclinedRequest, type Provider } from "../core/providers";
import type { ApplicationState } from "../state/application";

const title = "font-bold text-[16px] text-[#342c26] dark:text-[#fff9ef]";
const ink = "text-sm text-[#453930] dark:text-[#f0e7dc]";
const note = "text-xs text-[#776f64] dark:text-[#c1b6a8]";
const card =
  "gap-3 p-4 rounded-xl bg-[#fffefa] dark:bg-[#322e2a] border border-[#ae9d862b]";

export function ImageModels(p: { app: ApplicationState }) {
  const m = p.app.imageModels;
  const code = signal(""),
    name = signal(""),
    provider = signal<Provider | null>(null);
  const editing = signal<ImageProfile | null>(null),
    confirm = signal<ImageProfile | null>(null);
  const enabled = signal(true),
    form = signal(false);
  const results = signal<string[]>([]),
    checking = signal(false),
    status = signal("");
  let controller: AbortController | undefined;
  const id = (model: string) =>
    provider() ? remoteCode(provider()!, model) : "[v1] " + model.trim();
  const valid = () => !!imageTarget(id(code()));
  const wide = () => windowSize().width >= 740;
  function clear() {
    controller?.abort();
    controller = undefined;
    results.set([]);
    checking.set(false);
    status.set("");
    if (!m.locked()) m.message.set("");
  }
  cleanup(clear);
  function compose(row?: ImageProfile) {
    clear();
    confirm.set(null);
    const target = row ? imageTarget(row.code) : undefined;
    editing.set(row ?? null);
    name.set(row?.name ?? "");
    enabled.set(row?.enabled ?? true);
    provider.set(target?.provider ?? null);
    code.set(target?.model ?? "");
    form.set(true);
  }
  const close = () => {
    if (m.saving() || p.app.remote.pending()) return;
    clear();
    if (confirm()) confirm.set(null);
    else if (form()) form.set(false);
    else m.close();
  };
  async function save() {
    if (!valid() || checking()) return;
    const saved = await m.update(
      {
        name: name().trim() || code().trim(),
        code: id(code()),
        enabled: enabled(),
      },
      editing() ?? undefined,
    );
    if (saved) form.set(false);
  }
  async function load() {
    if (!m.retrieve || checking()) return;
    clear();
    checking.set(true);
    const current = (controller = new AbortController());
    try {
      const list = await m.retrieve(
        id(code().trim() || "models"),
        current.signal,
      );
      if (current !== controller) return;
      results.set(list);
      status.set(
        "已连接，读取到 " +
          list.length +
          " 个模型。请核实所选模型支持图像生成。",
      );
    } catch (e) {
      if (current === controller)
        status.set(
          e instanceof DeclinedRequest
            ? e.message
            : "读取失败，请核对模型接口和授权",
        );
    } finally {
      if (controller === current) {
        controller = undefined;
        checking.set(false);
      }
    }
  }
  const row = (item: ImageProfile) => (
    <View class={card}>
      <View class="flex-row gap-2 items-center">
        <Text class={"flex-1 line-clamp-1 " + title}>{item.name}</Text>
        <Text class={note}>
          {item.code === sdCode
            ? "本机"
            : (imageTarget(item.code)?.provider?.name ?? "本机兼容")}
        </Text>
        <Action
          testID={"image-default-" + item.code}
          compact
          label={m.selected() === item.code ? "已设为默认" : "设为默认"}
          selected={m.selected() === item.code}
          disabled={m.busy() || !item.enabled}
          run={() => void m.choose(m.selected() === item.code ? "" : item.code)}
        />
      </View>
      <Text class={note}>
        {item.code === sdCode ? "" : imageTarget(item.code)?.model + "   ·   "}
        {imageTarget(item.code)?.url}
      </Text>
      <View class="flex-row gap-2 items-center flex-wrap">
        <Action
          compact
          disabled={m.busy()}
          testID={"image-toggle-" + item.code}
          label={item.enabled ? "禁用" : "启用"}
          run={() => void m.update({ ...item, enabled: !item.enabled }, item)}
        />
        {item.code !== sdCode ? (
          <>
            <Action
              compact
              disabled={m.busy()}
              testID={"image-edit-" + item.code}
              label="编辑"
              run={() => compose(item)}
            />
            {confirm() === item ? (
              <>
                <Text class={ink}>仅删除配置，保留图库</Text>
                <Action compact label="取消" run={() => confirm.set(null)} />
                <Action
                  compact
                  disabled={m.busy()}
                  tone="destructive"
                  label="确认删除"
                  run={() =>
                    void m.update(null, item).then(() => confirm.set(null))
                  }
                />
              </>
            ) : (
              <Action
                compact
                disabled={m.busy()}
                tone="danger"
                testID={"image-delete-" + item.code}
                label="删除"
                run={() => confirm.set(item)}
              />
            )}
          </>
        ) : null}
      </View>
    </View>
  );
  return (
    <Dialog
      open={!p.app.remote.pending()}
      accessibilityLabel="图片模型管理"
      onOpenChange={(e) => {
        if (!e.open) close();
      }}
      closeOnBackdropPress={false}
      backdropClass="bg-[#20191466]"
      animation="fade"
      class="m-auto rounded-xl border border-[#95877355] bg-[#f5f2eb] dark:bg-[#28231f] shadow-lg"
      style={{
        width: Math.min(860, windowSize().width - 32),
        maxHeight: windowSize().height - 46,
        height: Math.min(form() ? 650 : 468, windowSize().height - 46),
      }}
    >
      <View class="flex-1" testID="image-models">
        <View class="flex-row items-center gap-3 px-5 py-4 border-b border-[#98806030]">
          <View class="w-1 h-4 rounded bg-[#77392c]" />
          <Text class={"flex-1 " + title}>
            {form()
              ? editing()
                ? "编辑图片模型"
                : "添加图片模型"
              : "图片模型"}
          </Text>
          {!form() ? (
            <Action
              testID="image-add"
              compact
              tone="primary"
              label="添加模型"
              run={() => compose()}
              disabled={m.busy()}
            />
          ) : null}
        </View>
        <Scroll class="flex-1">
          {form() ? (
            <View class="gap-4 p-5">
              <Text class={title}>供应商</Text>
              <View class="flex-row gap-2 flex-wrap">
                <Action
                  compact
                  label="本地部署"
                  selected={!provider()}
                  run={() => {
                    clear();
                    provider.set(null);
                  }}
                />
                {imageProviders.map((v) => (
                  <Action
                    compact
                    testID={"image-provider-" + v.id}
                    label={v.name}
                    selected={provider() === v}
                    run={() => {
                      clear();
                      provider.set(v);
                    }}
                  />
                ))}
              </View>
              <Text class={ink}>{imageTarget(id("models"))?.url}</Text>
              <Text class={note}>
                {provider()
                  ? "请求前核对发送内容。可在模型配置中保存 API Key。"
                  : "请先启动本机的 OpenAI 兼容服务。接口须支持图像生成。"}
              </Text>
              <View class={wide() ? "flex-row gap-3" : "gap-3"}>
                <View class={wide() ? "flex-1 gap-2" : "gap-2"}>
                  <Text class={ink}>模型名称</Text>
                  <Field
                    testID="image-name"
                    value={name()}
                    change={(v) => name.set(v)}
                    placeholder="留空时使用模型代码"
                  />
                </View>
                <View class={wide() ? "flex-1 gap-2" : "gap-2"}>
                  <Text class={ink}>模型代码</Text>
                  <Field
                    testID="image-code"
                    value={code()}
                    change={(v) => code.set(v)}
                    placeholder="输入服务商提供的模型 ID"
                  />
                </View>
              </View>
              <View class={card}>
                <View class="flex-row items-center gap-3">
                  <Text class={"flex-1 " + note}>
                    仅检查模型列表，不生成图片，不验证生图效果
                  </Text>
                  <Action
                    compact
                    label={checking() ? "取消检查" : "拉取模型"}
                    testID="image-list"
                    disabled={!m.retrieve || (!!code().trim() && !valid())}
                    run={() => {
                      if (checking()) clear();
                      else void load();
                    }}
                  />
                </View>
                {status() ? <Text class={ink}>{status()}</Text> : null}
                {results().length ? (
                  <View class="flex-row flex-wrap gap-2">
                    {results()
                      .filter((s) =>
                        s.toLowerCase().includes(code().trim().toLowerCase()),
                      )
                      .slice(0, 40)
                      .map((s) => (
                        <Action
                          compact
                          label={s}
                          selected={s === code()}
                          run={() => code.set(s)}
                        />
                      ))}
                  </View>
                ) : null}
              </View>
            </View>
          ) : (
            <View class="p-5 gap-3">
              <Text class={ink}>图像生成 · 角色立绘、创世神与封面制作</Text>
              <Text class={note}>
                仅在本机保存配置。画师里可以临时切换模型，历史图库按作品保存。
              </Text>
              {m.list().map(row)}
              {m.options().filter((item) => !m.list().includes(item)).map((item) => (
                <Action
                  compact
                  testID={"image-default-" + item.code}
                  label={item.name}
                  selected={m.selected() === item.code}
                  disabled={m.busy()}
                  run={() => void m.choose(item.code)}
                />
              ))}
              {m.selected() ? (
                <Action
                  compact
                  label="清除默认选择"
                  disabled={m.busy()}
                  run={() => void m.choose("")}
                />
              ) : null}
              {p.app.remote.remembered().length ? (
                <Action
                  compact
                  label="忘记所有模型密钥"
                  run={p.app.remote.clear}
                />
              ) : null}
            </View>
          )}
        </Scroll>
        <View class="flex-row items-center gap-3 border-t border-[#98806030] px-5 py-3">
          {form() ? (
            <Action
              label={enabled() ? "启用" : "禁用"}
              compact
              selected={enabled()}
              run={() => enabled.set(!enabled())}
            />
          ) : null}
          <Text class={"flex-1 " + note}>
            {m.message() ||
              (form() && code() && !valid() ? "请输入有效的模型代码" : "")}
          </Text>
          <Action
            label={form() ? "返回" : "关闭"}
            testID="image-close"
            disabled={m.saving()}
            run={close}
          />
          {form() ? (
            <Action
              label="保存模型"
              testID="image-save"
              tone="primary"
              disabled={m.busy() || checking() || !valid()}
              run={() => void save()}
            />
          ) : null}
        </View>
      </View>
    </Dialog>
  );
}
