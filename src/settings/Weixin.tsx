import { cleanup, signal, View, Text } from "nsh";
import { Input } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
import { Field } from "../ui/Field";
import { LoginCode } from "./LoginCode";

const card =
  "p-4 gap-3 rounded-xl border border-[#998e783b] bg-[#fbfaf6] dark:bg-[#282722]";
const title = "text-base font-bold text-[#322920] dark:text-[#efe8db]";
const ink = "text-sm text-[#5e5347] dark:text-[#e7ded0]";

export function Weixin(p: { app: ApplicationState }) {
  const m = p.app.weixin;
  const confirm = signal(false);
  cleanup(() => {
    // The settings dialog unmounts while the cloud request is being reviewed.
    if (m.busy() !== "起草中" || !p.app.remote.pending()) m.leave();
  });
  const disconnect = () => {
    if (!confirm()) return confirm.set(true);
    m.disconnect();
    confirm.set(false);
  };
  return (
    <View class={card}>
      <View class="flex-row items-center gap-3">
        <Text class={"flex-1 " + title}>微信绑定</Text>
        <Text class={ink}>{m.connected() ? "已连接" : "未连接"}</Text>
      </View>
      <Text class={ink}>
        先在微信「我 → 设置 → 插件」开启微信
        ClawBot。本次运行结束或断开后清除本地凭据。收取和回复都需要手动操作。
      </Text>
      {m.busy() ? <Text class={ink}>{m.busy()}…</Text> : null}
      {m.status() ? <Text class={ink}>{m.status()}</Text> : null}
      {m.connected() ? (
        <View class="gap-3">
          <View class="flex-row gap-2 flex-wrap">
            <Action
              label="收取消息"
              tone="primary"
              disabled={!!m.busy()}
              run={m.receive}
            />
            <Action
              label={confirm() ? "确认断开连接" : "断开连接"}
              tone="danger"
              run={disconnect}
            />
            {confirm() ? (
              <Action label="保持连接" run={() => confirm.set(false)} />
            ) : null}
          </View>
          <WeixinInbox app={p.app} />
        </View>
      ) : m.qr() || m.busy() ? (
        <WeixinLogin app={p.app} />
      ) : (
        <Action
          label="扫码绑定"
          disabled={!m.available}
          tone="primary"
          run={m.start}
        />
      )}
    </View>
  );
}

export function WeixinInbox(p: { app: ApplicationState; settings?: boolean }) {
  const m = p.app.weixin;
  return (
    <View class="gap-3">
      <Text class={title}>{p.settings ? "私聊消息" : "对话记录"}</Text>
      <Text class={ink}>
        仅显示绑定人最近 50
        条私聊文字或语音转写。点选后可手动回复，命令只生成回复草稿。
      </Text>
      <Field
        testID="wechatQuery"
        value={m.query()}
        placeholder="搜索消息"
        change={(v) => m.query.set(v)}
      />
      {m.filtered().map((item) => (
        <Action
          row
          selected={m.selected() === item}
          disabled={!!m.busy()}
          label={
            (m.sent().includes(item.id) ? "已回复 · " : "") +
            item.text.slice(0, 80)
          }
          run={() => m.choose(item)}
        />
      ))}
      {m.selected() ? (
        <View class="gap-2">
          <Text class={ink}>正在回复 · {m.selected()!.text}</Text>
          <Input
            testID="wechatReply"
            multiline
            class={"h-24 bg-[#92765810] rounded-md p-3 " + ink}
            value={m.draft()}
            placeholder="输入回复内容"
            onChange={(e) => m.change(e.value)}
          />
          {m.busy() === "起草中" ? (
            <Action compact label="取消起草" run={m.cancel} />
          ) : m.canCompose() && m.model() ? (
            <View class="gap-1">
              <Text class={ink}>
                只向 {m.model()} 提交本条消息，起草后由你确认发送。
              </Text>
              <Action
                compact
                label="AI 起草回复"
                disabled={!!m.busy()}
                run={m.compose}
              />
            </View>
          ) : null}
          {m.preview() ? (
            <View class="gap-2">
              <Text class={title}>发送给本次扫码绑定的微信账号</Text>
              <Text class={ink}>{m.preview()!.draft}</Text>
              <Action label="确认发送回复" tone="primary" run={m.reply} />
              <Action label="取消回复" run={() => m.preview.set(null)} />
            </View>
          ) : (
            <Action label="预览回复" disabled={!!m.busy()} run={m.review} />
          )}
        </View>
      ) : null}
    </View>
  );
}
export function WeixinLogin(p: { app: ApplicationState; settings?: boolean }) {
  const m = p.app.weixin;
  const code = signal("");
  const cancel = () => {
    code.set("");
    m.cancel();
  };
  const verify = () => {
    if (!code().trim() || m.busy()) return;
    void m.poll(code());
    code.set("");
  };
  return (
    <View class="gap-2">
      {m.qr() ? <LoginCode content={m.qr()} /> : null}
      {m.verify() ? (
        <View class="gap-2">
          <Input
            testID="wxCode"
            masked
            autoComplete="off"
            class={"h-10 bg-[#92765810] p-2 rounded-md " + ink}
            value={code()}
            placeholder="输入微信里显示的验证码"
            onChange={(e) => code.set(e.value.slice(0, 12))}
            onSubmit={verify}
          />
          <Action
            label="继续绑定"
            disabled={!code().trim() || !!m.busy()}
            run={verify}
          />
        </View>
      ) : null}
      {p.settings && m.qr() ? (
        <Action
          label="刷新二维码"
          run={() => {
            cancel();
            void m.start();
          }}
        />
      ) : null}
      <Action label="取消扫码" run={cancel} />
    </View>
  );
}
