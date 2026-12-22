import { cleanup, Clipboard, Scroll, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { feedback, Action } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { recordTime } from "../core/records";
import { CenterCard, CenterTheme, centerSerif } from "./CenterParts";
import { Rehearsal } from "./Offline";
import { WeixinInbox, WeixinLogin } from "./Weixin";

type Props = { app: ApplicationState; width: () => number; models: () => void };

function Binding(p: Props) {
  const m = p.app.weixin,
    c = CenterTheme(),
    confirm = signal(false);
  cleanup(() => {
    // The settings dialog unmounts while the cloud request is being reviewed.
    if (m.busy() !== "起草中" || !p.app.remote.pending()) m.leave();
  });
  const active = () => !!m.qr() || !!m.busy();
  const note = () => ({
    ...centerSerif,
    color: c().muted,
    fontSize: 12,
    lineHeight: 18,
  });
  return (
    <CenterCard title="" testID="weixin-binding" minHeight={90}>
      <View
        class={
          p.width() < 360 ? "gap-3 items-start" : "flex-row items-center gap-3"
        }
      >
        <View class={p.width() < 360 ? "gap-2" : "flex-1 gap-2"}>
          <View class="flex-row items-center gap-2.5 min-h-[22px]">
            <Glyph name="weixin" size={17} color={c().fill} />
            <Text
              class="font-bold text-base leading-[22px]"
              style={{ ...centerSerif, color: c().ink }}
            >
              微信绑定
            </Text>
            <Text style={note()}>
              {m.connected() ? "已连接" : active() ? "连接中" : "未连接"}
            </Text>
          </View>
          <Text style={note()}>
            {m.connected()
              ? "绑定于 " +
                recordTime(m.boundAt()) +
                "。仅在本次运行中连接，需手动收取和确认回复。"
              : m.available
                ? "请先在微信「我 → 设置 → 插件」里开启「微信 ClawBot」，再扫码绑定。"
                : "微信助手只在桌面客户端可用。"}
          </Text>
        </View>
        {m.available && !m.connected() && !active() ? (
          <Button
            testID="weixin-start"
            accessibilityLabel="扫码绑定"
            class={
              "h-9 flex-row gap-1.5 items-center px-3 rounded-md hover:opacity-80" +
              feedback
            }
            style={{ backgroundColor: c().fill }}
            onPress={() => {
              confirm.set(false);
              void m.start();
            }}
          >
            <Glyph name="qrcode" size={14} color="#ffffff" />
            <Text class="text-[13px] text-white font-bold" style={centerSerif}>
              开始绑定
            </Text>
          </Button>
        ) : null}
      </View>
      {m.status() || m.busy() ? (
        <Text class="mt-2" style={note()}>
          {m.busy() ? m.busy() + "…" : m.status()}
        </Text>
      ) : null}
      {m.connected() ? (
        <View class="mt-3 flex-row flex-wrap gap-2">
          <Action
            label="收取消息"
            tone="primary"
            disabled={!!m.busy() || confirm()}
            run={m.receive}
          />
          <Action
            label={confirm() ? "确认断开连接" : "断开连接"}
            tone="danger"
            run={() => {
              if (!confirm()) confirm.set(true);
              else {
                m.disconnect();
                confirm.set(false);
              }
            }}
          />
          {confirm() ? (
            <Action label="保持连接" run={() => confirm.set(false)} />
          ) : null}
        </View>
      ) : active() ? (
        <View class="mt-3">
          <WeixinLogin app={p.app} settings />
        </View>
      ) : null}
    </CenterCard>
  );
}

function Conversation(p: Props) {
  const c = CenterTheme(),
    m = p.app.weixin,
    confirm = signal(false),
    notice = signal("");
  function line(row: ReturnType<typeof m.deliveries>[number]) {
    return [
      recordTime(row.at),
      row.direction,
      row.route,
      row.chars + " 字",
    ].join(" · ");
  }
  async function copyLog() {
    const entries = m.deliveries();
    if (!entries.length) return;
    let text = "复制失败，请重试";
    try {
      const result = await Clipboard.writeText(entries.map(line).join("\n"));
      if (result !== "failed")
        text = result === "written" ? "已复制记录摘要" : "已请求复制";
    } catch {}
    if (entries === m.deliveries()) notice.set(text);
  }
  const note = () => ({
    ...centerSerif,
    color: c().muted,
    fontSize: 12,
    lineHeight: 18,
  });
  return (
    <CenterCard title="对话记录" icon="message" testID="weixin-conversation">
      <View class="gap-3 mt-3">
        <Text style={note()}>
          仅保留本次连接最近 50 条收发摘要，不含消息正文。断开连接后清除。
        </Text>
        <View class="flex-row flex-wrap items-center gap-2">
          <Text style={note()}>
            {m.deliveries().length
              ? m.deliveries().length + " 条"
              : "还没有记录"}
          </Text>
          <Action
            compact
            label="复制为文本"
            disabled={!m.deliveries().length}
            run={copyLog}
          />
          <Action
            compact
            tone="danger"
            label={confirm() ? "确认清空摘要" : "清空记录摘要"}
            disabled={!m.deliveries().length || !!m.busy()}
            run={() => {
              if (!confirm()) return confirm.set(true);
              m.clearLog();
              confirm.set(false);
              notice.set("摘要已清空，私聊消息仍可查看");
            }}
          />
          {confirm() ? (
            <Action
              compact
              label="取消清空摘要"
              run={() => confirm.set(false)}
            />
          ) : null}
        </View>
        {notice() ? <Text style={note()}>{notice()}</Text> : null}
        {m.deliveries().length ? (
          <Scroll class="max-h-[150px]">
            <View class="gap-1.5">
              {m.deliveries().map((row) => (
                <Text style={note()}>{line(row)}</Text>
              ))}
            </View>
          </Scroll>
        ) : null}
        <WeixinInbox app={p.app} settings />
      </View>
    </CenterCard>
  );
}

function AnswerModel(p: Props) {
  const c = CenterTheme(),
    narrow = () => p.width() < 620;
  function modelLabel() {
    const { profiles, slots } = p.app.models;
    const code = slots.resolve("weixin");
    if (!code) return "未配置，请先到「模型管理」添加文本模型";
    return (
      (slots.saved("weixin") ? "" : "跟随写作助手 · ") +
      (profiles.find(code)?.name || code) +
      (profiles.enabled(code) ? "" : "（已禁用）")
    );
  }
  return (
    <CenterCard title="回答模型" icon="bot" testID="weixin-model">
      <View
        class={
          "mt-3.5 p-3 px-3.5 rounded-lg border gap-3 " +
          (narrow() ? "items-start" : "flex-row items-center")
        }
        style={{ borderColor: c().border }}
      >
        <Text class="text-xs" style={{ ...centerSerif, color: c().muted }}>
          回答使用的模型
        </Text>
        <Text
          class={"font-bold text-[13px] " + (narrow() ? "" : "flex-1")}
          style={{ ...centerSerif, color: c().ink }}
        >
          {modelLabel()}
        </Text>
        <Button
          class={
            "px-3 h-9 rounded-md border items-center justify-center hover:opacity-80" +
            feedback
          }
          testID="weixin-models"
          style={{ backgroundColor: c().control, borderColor: c().edge }}
          onPress={p.models}
        >
          <Text
            class="font-bold text-[13px]"
            style={{ ...centerSerif, color: c().accent }}
          >
            修改默认模型
          </Text>
        </Button>
      </View>
    </CenterCard>
  );
}

const helpText = [
  "在微信里打开 ClawBot 联系人，向它发送命令。",
  "· 在电脑上点「收取消息」，只读取绑定账号的私聊",
  "· 选择一条消息，输入回复或编辑命令生成的草稿",
  "· 点「预览回复」核对发送内容，再点「确认发送回复」",
  "· 普通消息可用回答模型起草，只提交选中消息，仍需手动确认发送",
  "· 关闭应用或断开连接会清除本次连接的凭据和对话",
  "· 无需绑定也可在下方离线预演命令",
  "",
  "常用命令",
  "/作品 查看作品列表，/作品 2 切换到第 2 本",
  "/状态 查看当前作品和章节数",
  "/新对话 开始新的对话",
  "/停止 检查是否有正在执行的任务",
  "/确认、/取消 处理待确认操作",
  "/帮助 显示可用命令",
].join("\n");

export function CenterWeixin(p: Props) {
  const c = CenterTheme();
  return (
    <View class="gap-6">
      <Binding {...p} />
      <AnswerModel {...p} />
      {p.app.weixin.connected() ? <Conversation {...p} /> : null}
      <CenterCard
        title="在微信里怎么用"
        icon="commentDots"
        testID="weixin-help"
      >
        <Text
          class="mt-3 py-3 px-3.5 rounded-lg border text-[13px] leading-[22px]"
          style={{
            ...centerSerif,
            color: c().ink,
            borderColor: c().border,
            backgroundColor: c().control + "44",
          }}
        >
          {helpText}
        </Text>
      </CenterCard>
      <CenterCard
        title="微信机器人 · 离线预演"
        icon="message"
        testID="weixin-rehearsal"
      >
        <View class="mt-3">
          <Rehearsal app={p.app} settings />
        </View>
      </CenterCard>
    </View>
  );
}
