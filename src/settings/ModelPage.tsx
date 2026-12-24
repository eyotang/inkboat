import { codeOnly } from "../core/modelProfiles";
import { refreshConnection } from "../state/modelManager";
import { Providers } from "./Providers";
import { isRemote, destination } from "../core/providers";
import { signal, computed, Text, View, cleanup } from "nsh";
import { Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action, feedback } from "../ui/Action";
import { Field } from "../ui/Field";
import {
  canonicalModel,
  compatiblePrefix,
  modelCode,
  modelProbe,
  validModel,
  type ModelProfile,
} from "../core/modelProfiles";
import { ModelTable } from "./ModelTable";
import {
  ModelComposer,
  TestStatus,
  card,
  hint,
  label,
  title,
} from "./ModelComposer";

type Props = { app: ApplicationState };
const choices = ["全部状态", "启用", "禁用"] as const;
type Filter = (typeof choices)[number];
export function ModelPage(p: Props) {
  const app = p.app,
    m = app.models,
    profiles = m.profiles,
    current = app.assistant.model;
  const editor = signal<{ code: string; original?: ModelProfile } | null>(null);
  const width = signal(750),
    wide = () => width() >= 720;
  const keyword = signal(""),
    status = signal<Filter>("全部状态");
  const slot = signal(""),
    protocol = signal(current().trim().startsWith(compatiblePrefix));
  const v1 = () =>
    current().trim()
      ? current().trim().startsWith(compatiblePrefix)
      : protocol();
  function switchAPI(compatible: boolean) {
    protocol.set(compatible);
    current.set(isRemote(current()) ? "" : modelCode(current(), compatible));
    m.message.set("");
  }
  function select(code: string) {
    if (!profiles.enabled(code)) return;
    current.set(code);
    protocol.set(code.startsWith(compatiblePrefix));
    m.message.set("");
  }
  function compose(code: string, original?: ModelProfile) {
    profiles.cancel();
    profiles.result.set("");
    profiles.message.set("");
    editor.set({ code, original });
  }
  function close() {
    editor.set(null);
    profiles.cancel();
    profiles.result.set("");
  }
  cleanup(profiles.cancel);
  const filtered = computed(() => {
    const q = keyword().trim().toLowerCase();
    return profiles
      .list()
      .filter(
        (row) =>
          !isRemote(row.code) &&
          (status() === "全部状态" || row.enabled === (status() === "启用")) &&
          (row.name + " " + row.code).toLowerCase().includes(q),
      );
  });
  const scenes = [
    ["工作流建书", "新建方案，已暂存的方案沿用原配置", m.scenes.plan],
    ["写作对话", "妙笔对话和 Agent 工具调用", m.scenes.chat],
    ["逐章正文", "逐章生成和连写计划", m.scenes.writer],
    ["竞品拆书", "章节卡和拆书报告", m.scenes.analysis],
    ["作品简介", "建书时生成与润色简介", m.scenes.intro],
  ] as const;
  const codes = computed(() =>
    [
      ...new Set([
        canonicalModel(current()),
        ...profiles.options().map((row) => row.code),
        ...m.rows(),
        m.remembered(),
        ...scenes.map(([, , scene]) => scene.saved()),
      ]),
    ].filter((c) => c && profiles.enabled(c)),
  );
  const name = (code: string) => codeOnly(code);
  const inUse = (code: string) =>
    Object.values(m.scenes).some((item) => item.saved() === code);
  const slotButton = (
    key: string,
    description: string,
    code: string,
    selected: string,
  ) => {
    const value = code || "跟随当前模型";
    return (
      <Button
        class={
          "gap-1.5 p-3 rounded-lg border hover:bg-[#998e7816]" +
          (slot() === key
            ? " border-[#9f472f] bg-[#9f472f0d]"
            : " border-[#998e7844]") +
          feedback
        }
        style={{
          width: Math.floor(
            (width() - 38 - (wide() ? 24 : 10)) / (wide() ? 3 : 2),
          ),
        }}
        testID={"slot-" + key}
        selected={slot() === key}
        onPress={() =>
          key === "图像生成"
            ? app.imageModels.open()
            : slot.set(slot() === key ? "" : key)
        }
      >
        <Text class={"font-bold " + label}>{key}</Text>
        <Text class={"line-clamp-2 " + hint}>{description}</Text>
        <View class="flex-row items-center gap-2 rounded-md py-2 px-2 bg-[#998e781c]">
          <Text class={"flex-1 line-clamp-1 " + label}>
            {!profiles.enabled(selected) ? "已禁用 · " : ""}
            {name(value)}
          </Text>
          <Text class={label}>⌄</Text>
        </View>
      </Button>
    );
  };
  const choose = (code: string) => {
    if (slot() === "写作助手") {
      if (code) select(code);
      void m.remember(!code);
    } else {
      const target = scenes.find(([key]) => key === slot());
      if (target) void target[2].save(!code, code);
    }
    slot.set("");
  };
  const chooseDisabled = () =>
    m.busy() || scenes.some(([, , scene]) => scene.busy());
  return (
    <View class="gap-4" onLayout={(e) => width.set(e.bounds.size.width)}>
      {editor() ? (
        <ModelComposer
          app={app}
          code={editor()!.code}
          protocol={v1()}
          original={editor()!.original}
          wide={wide()}
          close={close}
        />
      ) : (
        <View class="gap-4">
          <View class={card}>
            <View class="flex-row items-center gap-2">
              <Text class={"flex-1 " + title}>默认模型</Text>
              <Action
                label="刷新"
                compact
                disabled={m.busy()}
                run={() => refreshConnection(p.app, v1())}
              />
            </View>
            <Text class={hint}>
              设置仅保存在本机。未单独指定的场景使用当前模型，已禁用的模型不会发起请求。
            </Text>
            <View class="flex-row flex-wrap gap-2.5">
              {slotButton(
                "写作助手",
                "续写、润色、取名等日常功能",
                m.remembered() || current().trim() || "未选择",
                m.remembered() || current().trim(),
              )}
              {scenes
                .slice(0, 2)
                .map(([key, desc, scene]) =>
                  slotButton(key, desc, scene.saved(), scene.resolve()),
                )}
              <View
                class="flex-row items-center gap-2"
                style={{ width: "100%" }}
              >
                <Text class={"font-bold " + label}>进阶</Text>
                <Text class={hint}>未单独设置时跟随当前模型</Text>
              </View>
              {slotButton(
                "图像生成",
                "画师与作品封面",
                codeOnly(app.imageModels.resolve()) ||
                  "未设置",
                "",
              )}
              {scenes
                .slice(2)
                .map(([key, desc, scene]) =>
                  slotButton(key, desc, scene.saved(), scene.resolve()),
                )}
            </View>
            {slot() ? (
              <View class="gap-2 p-3 rounded-md bg-[#998e7816]">
                <Text class={label}>为{slot()}选择模型</Text>
                <View class="flex-row flex-wrap gap-2">
                  <Action
                    label={
                      slot() === "写作助手" ? "取消默认" : "恢复跟随当前模型"
                    }
                    disabled={chooseDisabled()}
                    compact
                    run={() => choose("")}
                  />
                  {codes().map((code) => (
                    <Action
                      testID={"scene-option-" + code}
                      label={name(code)}
                      compact
                      disabled={chooseDisabled()}
                      run={() => choose(code)}
                    />
                  ))}
                  {!codes().length ? (
                    <Action label="添加一个" compact run={() => compose("")} />
                  ) : null}
                </View>
              </View>
            ) : null}
            {scenes
              .filter(([, , scene]) => scene.message())
              .map(([key, , scene]) => (
                <Text class={hint}>
                  {key} · {scene.saved() || "跟随当前模型"} {scene.message()}
                </Text>
              ))}
            <View class="flex-row items-center flex-wrap gap-2 border-t border-[#998e7840] pt-3">
              <Text class={label}>当前接口</Text>
              <Action
                compact
                label="Ollama"
                selected={!v1() && !isRemote(current())}
                run={() => switchAPI(false)}
              />
              <Action
                compact
                label="OpenAI 兼容"
                selected={v1()}
                run={() => switchAPI(true)}
              />
              <Text class={hint}>{destination(current())}</Text>
            </View>
            <Providers app={app} select={select} />
            <View class="flex-row gap-2 items-center">
              <Field
                testID="localModel"
                grow
                value={current()}
                placeholder="本地模型名"
                change={(v) => {
                  const prefixed = v.trimStart().startsWith(compatiblePrefix);
                  protocol.set(prefixed || v1());
                  current.set(
                    v && protocol() && !prefixed ? compatiblePrefix + v : v,
                  );
                }}
              />
              <Action
                compact
                label="记住此模型"
                disabled={m.busy()}
                run={() => m.remember(false)}
              />
              <Action
                compact
                label="清除默认模型"
                disabled={m.busy()}
                run={() => m.remember(true)}
              />
            </View>
            {current() && !validModel(current()) ? (
              <Text class={label}>请填写有效的本机模型代码。</Text>
            ) : current() && profiles.find(current())?.enabled === false ? (
              <Text class={label}>当前模型已禁用，请启用或切换模型。</Text>
            ) : null}
            <View class="flex-row flex-wrap gap-2">
              <Action
                compact
                label="读取本机模型"
                disabled={m.busy()}
                run={() => refreshConnection(p.app)}
              />
              <Action
                compact
                label="读取本机兼容模型"
                disabled={m.busy()}
                run={() => refreshConnection(p.app, true)}
              />
            </View>
            {m.message() ? <Text class={label}>{m.message()}</Text> : null}
            {m.rows().length ? (
              <View class="flex-row flex-wrap gap-2">
                {m.rows().map((code) => (
                  <Action
                    compact
                    selected={current() === code}
                    disabled={!profiles.enabled(code)}
                    label={code}
                    run={() => select(code)}
                  />
                ))}
              </View>
            ) : null}
          </View>
          <View class={card}>
            <View class="flex-row items-center gap-2">
              <Text class={"flex-1 " + title}>我的模型</Text>
              <Text class={hint}>{filtered().length} 个模型</Text>
              <Action
                label="添加模型"
                tone="primary"
                disabled={profiles.locked() || profiles.loading()}
                run={() =>
                  compose(
                    profiles.find(current()) || isRemote(current())
                      ? ""
                      : current(),
                  )
                }
              />
            </View>
            <View class="flex-row flex-wrap gap-2 items-center">
              <Field
                grow
                testID="modelSearch"
                value={keyword()}
                change={(v) => keyword.set(v)}
                placeholder="搜索名称或代码"
              />
              {keyword() ? (
                <Action label="清空搜索" compact run={() => keyword.set("")} />
              ) : null}
              {choices.map((state) => (
                <Action
                  compact
                  label={state}
                  selected={status() === state}
                  run={() => status.set(state)}
                />
              ))}
            </View>
            {profiles.message() ? (
              <Text class={label}>{profiles.message()}</Text>
            ) : null}
            <TestStatus app={app} />
            {profiles.loading() ? (
              <Text class={label}>模型加载中…</Text>
            ) : !filtered().length ? (
              <View class="gap-2 items-center py-4">
                <Text class={"text-center " + hint}>
                  {profiles.list().length
                    ? "没有符合筛选条件的模型"
                    : "还没有模型。可从本机列表选用，也可手动添加模型。"}
                </Text>
                {!profiles.list().length && !profiles.locked() ? (
                  <Action
                    label="添加第一个模型"
                    tone="primary"
                    run={() => compose(isRemote(current()) ? "" : current())}
                  />
                ) : null}
              </View>
            ) : (
              <View class="gap-2">
                <Text class={hint}>
                  仅本机文字生成。测试发送固定短句「{modelProbe}」
                </Text>
                <ModelTable
                  app={app}
                  rows={filtered()}
                  wide={width() >= 830}
                  inUse={inUse}
                  select={select}
                  edit={(row) => compose(row.code, row)}
                />
              </View>
            )}
          </View>
          <View class={card}>
            <Text class={title}>行内续写</Text>
            <Text class={hint}>
              开启后在最后一段正文末尾停笔会自动向本机模型发送光标前最多 260 个字符。Tab
              采纳，Esc 放弃。切章或离开作品即关闭。
            </Text>
            <Action
              label={
                app.copilot.enabled()
                  ? "关闭本章行内续写"
                  : "仅本章开启行内续写"
              }
              disabled={
                !app.copilot.enabled() &&
                (!profiles.enabled(current()) || isRemote(current()))
              }
              run={app.copilot.toggle}
            />
            {app.copilot.modelMessage() ? (
              <Text class={label}>{app.copilot.modelMessage()}</Text>
            ) : null}
          </View>
        </View>
      )}
    </View>
  );
}
