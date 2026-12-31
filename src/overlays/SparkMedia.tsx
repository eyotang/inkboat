import { cleanup, Image, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Action, dark, ink, surface } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import type { ApplicationState } from "../state/application";
import { independentTag, type Card } from "../core/cards";

const hint = "text-xs text-[#655e56] dark:text-[#cec6bb]";
type Props = { app: ApplicationState };

export function SparkTools(p: Props) {
  const s = p.app.sparks,
    m = s.media,
    mic = m.recording;
  const tools = signal(false);
  cleanup(m.stop);
  cleanup(() => { mic.leave(); });
  const blocked = () => !!m.pending() && !m.pending()?.recorded;
  const unavailable = () => blocked() || m.working() || p.app.closing.busy();
  const label = () => m.pending()?.recorded ? "重录" : "麦克风录音";
  const over = signal(false);
  return (
    <View
      testID="sparkDrop"
      class="gap-2 rounded-lg border p-2"
      style={{
        borderColor: over() ? "#b76d46" : "#99867555",
        borderStyle: "dashed",
      }}
      onFileDragEnter={() => over.set(true)}
      onFileDragLeave={() => over.set(false)}
      onFileDrop={(e) => {
        over.set(false);
        void m.drop(e, s.draft);
      }}
    >
      <Text class={hint}>
        {over()
          ? "松开添加到本书草稿"
          : "拖到此处添加一张图片、一段语音或一个 .inknote 包。也可点选文件。"}
      </Text>
      <View class="flex-row flex-wrap gap-2">
        <Action
          compact
          label="添加图片"
          disabled={m.working()}
          run={() => void m.pick("图片", s.draft)}
        />
        <Action
          compact
          label="添加语音"
          disabled={m.working()}
          run={() => void m.pick("语音", s.draft)}
        />
        {mic.available && mic.phase() === "idle" ? (
          <Button
            testID="sparkMic"
            accessibilityLabel={label()}
            class={surface({ disabled: unavailable() }) + " flex-row items-center gap-1.5 px-2 py-1.5 min-h-8"}
            disabled={unavailable()}
            onPress={mic.begin}
          >
            <Glyph name="microphoneLines" size={14} color={dark() ? "#f7b3a5" : "#7a3028"} />
            <Text class={ink({ disabled: unavailable() })}>{label()}</Text>
          </Button>
        ) : null}
        <Action
          compact
          label="跨端分享"
          disabled={m.working()}
          selected={tools()}
          run={() => tools.set(!tools())}
        />
      </View>
      {mic.available ? (
        mic.phase() !== "idle" ? <Recorder app={p.app} /> : (
          <Text class={hint}>
            {blocked() ? "如需录音，请先保存灵感或移除已有附件" :
              m.pending()?.recorded ? "重录成功后将替换草稿录音，取消会保留原录音" :
              "本地录音最长约 2 分 11 秒，保存灵感后才写入本书"}
          </Text>
        )
      ) : null}
      {tools() ? (
        <View class="gap-2">
          <Text class={hint}>
            手机用浏览器打开离线采集页，录音、选图或记文字。用系统分享传递
            .inknote
            文件，导入后请核对再保存。仅传单条明文，包含原附件及其元数据。
          </Text>
          <View class="flex-row flex-wrap gap-2">
            <Action
              compact
              label="导入灵感包"
              disabled={m.working()}
              run={() => void m.pick("灵感包", s.draft)}
            />
            <Action
              compact
              label="导出手机采集页"
              disabled={m.working()}
              run={() => void m.pocket()}
            />
          </View>
        </View>
      ) : null}
      {m.draftTag() ? (
        <View class="flex-row flex-wrap items-center gap-2">
          <Text class={hint}>独立标签 · {m.draftTag()}</Text>
          <Action
            compact
            label="移除独立标签"
            disabled={m.working()}
            run={() => m.draftTag.set("")}
          />
        </View>
      ) : null}
      {m.pending() ? (
        <View class="gap-2">
          {m.pending()?.type === "图片" ? (
            <Image
              src={m.preview()}
              style={{ height: 124, objectFit: "contain" }}
            />
          ) : null}
          <View class="flex-row flex-wrap items-center gap-2">
            <Text class={hint}>
              {m.pending()?.type} ·{" "}
              {Math.ceil((m.pending()?.bytes.length ?? 0) / 1024)} KiB
            </Text>
            {m.playingFor() ? (
              <Text class={hint}>
                {m.silentRoute() ? "当前无音频输出" : m.started() ? "正在播放" : "正在启动语音…"}
              </Text>
            ) : null}
            {m.pending()?.type === "语音" ? (
              <Action
                compact
                label={m.playingFor() ? "停止" : "试听"}
                disabled={m.working()}
                run={() => void m.play()}
              />
            ) : null}
            <Action
              compact
              label="移除附件"
              disabled={m.working()}
              run={m.removeAttachment}
            />
          </View>
        </View>
      ) : null}
      {m.working() && mic.phase() === "idle" ? <Text class={hint}>正在处理…</Text> : null}
    </View>
  );
}

function Recorder(p: Props) {
  const mic = p.app.sparks.media.recording;
  return (
    <View testID="sparkRecording" class="gap-2 rounded-lg p-2 bg-[#7a302812] dark:bg-[#ffe2da12]">
      {mic.problem() ? (
        <Text class={hint} role="status">{mic.problem()}</Text>
      ) : mic.phase() === "stopping" || mic.phase() === "releasing" ? (
        <Text class={hint} role="status">
          {mic.phase() === "stopping" ? "正在处理录音，请稍候…" : "正在释放麦克风，请稍候…"}
        </Text>
      ) : mic.phase() === "waiting" ? (
        <Text class={hint} role="status">正在等待麦克风权限和输入…</Text>
      ) : (
        <View class="gap-1">
          <Text role="timer" testID="sparkTimer" class="text-sm font-bold text-[#7a3028] dark:text-[#ffc6b6]">
            {"正在录音 " + mic.time() + " / 02:11"}
          </Text>
          <View testID="sparkWave" class="h-8 max-w-[360px] items-center flex-row gap-0.5" accessible={false}>
            {mic.bars().map((value, i) => (
              <View testID={"sparkBar-" + i} class="flex-1 rounded-full bg-[#994135] dark:bg-[#f7b3a5]"
                style={{ height: 2 + Math.round(value * 30) }} />
            ))}
          </View>
        </View>
      )}
      <View class="flex-row flex-wrap gap-2">
        {mic.phase() === "recording" ? (
          <Action compact tone="primary" testID="sparkStop" label="停止录音" run={mic.stop} />
        ) : null}
        {mic.phase() === "waiting" || mic.phase() === "recording" ? (
          <Action compact testID="sparkCancel" label="取消录音" run={mic.cancel} />
        ) : null}
        {mic.phase() === "timeout" ? (
          <Action compact label="重新检查释放状态" run={mic.retry} />
        ) : null}
        {mic.phase() === "timeout" && mic.processing() ? (
          <Action compact label="放弃本次录音" run={mic.cancel} />
        ) : null}
      </View>
    </View>
  );
}

export function SparkFile(
  p: Props & { card: Card; index: number; panel?: boolean },
) {
  const m = p.app.sparks.media,
    card = p.card;
  cleanup(() => m.detach(card));
  const src = signal(""),
    loading = signal(false);
  const active = () =>
    !card.removed &&
    (p.app.session.b().cards.includes(card) ||
      p.app.session.data().inspirations.includes(card));
  async function show() {
    if (src()) return src.set("");
    if (!active() || !card.sparkMedia) return;
    loading.set(true);
    try {
      const url = await m.image(card.sparkMedia);
      if (active()) src.set(url);
    } catch {
      p.app.toast.show(
        "sparkFile",
        "图片附件缺失，请从原设备重新导入",
        "warning",
      );
    } finally {
      loading.set(false);
    }
  }
  return (
    <View class="gap-1">
      {src() ? (
        <Image
          src={src()}
          style={{ height: 168, objectFit: "contain" }}
          onError={() => {
            src.set("");
            p.app.toast.show("sparkFile", "图片无法显示，请重试", "warning");
          }}
        />
      ) : null}
      <View class="flex-row flex-wrap gap-1">
        {card.sparkMedia?.type === "图片" ? (
          <Action
            compact
            testID={"sparkImage-" + p.index}
            label={src() ? "收起图片" : "查看图片"}
            disabled={loading()}
            run={() => void show()}
          />
        ) : null}
        {m.playingFor(card) ? (
          <Text class={hint}>{m.silentRoute() ? "当前无音频输出" : m.started() ? "正在播放" : "正在启动语音…"}</Text>
        ) : null}
        {card.sparkMedia?.type === "语音" ? (
          <Action
            compact
            label={m.playingFor(card) ? "停止播放" : "播放语音"}
            run={() => {
              if (active()) void m.play(card.sparkMedia, card);
            }}
          />
        ) : null}
      </View>
      {!p.panel ? (
        <ShareNote app={p.app} card={() => card} index={p.index} />
      ) : null}
    </View>
  );
}

export function ShareNote(
  p: Props & { card: () => Card | null; index?: number },
) {
  const m = p.app.sparks.media;
  const width = signal(0);
  const notice = hint + " w-full";
  const review = signal<ReturnType<typeof m.review> | null>(null);
  const current = () => {
    const r = review();
    return r?.card === p.card() && r?.valid() ? r : null;
  };
  function close() {
    review()?.cancel();
    review.set(null);
  }
  cleanup(close);
  function start() {
    const prior = current();
    close();
    const card = p.card();
    if (!prior && card && card.content.trim()) review.set(m.review(card));
  }
  async function confirm(mode: "file" | "library") {
    const r = current();
    if (!r || m.working()) return;
    await r.confirm(mode);
    if (review() === r) close();
  }
  return (
    <View class="w-full gap-1" onLayout={e => width.set(Math.floor(e.bounds.size.width))}>
      <View class="flex-row flex-wrap gap-1">
        <Action
          compact
          testID={
            p.index === undefined ? "homeShareNote" : "sparkShare-" + p.index
          }
          disabled={m.working()}
          label={current() ? "取消分享" : "分享此条"}
          run={start}
        />
      </View>
      {current() && width() > 0 ? (
        <View testID="sparkReview" class="gap-2" style={{ width: width() }}>
          <Text class={notice}>{"本条正文 · " + current()!.before}</Text>
          {current()!.tag ? (
            <Text class={notice}>{"含独立标签 · " + current()!.tag + "。接收端请使用新版砚舟或重新导出手机采集页。"}</Text>
          ) : null}
          <Text testID="sparkRisk" class={notice}>
            {current()!.media ? "本条含原附件，可能含定位信息。" : "本条不含附件。"}
          </Text>
          {current()!.local ? (
            <View class="w-full gap-1">
              {current()!.title ? (
                <Text class={notice}>{"共享标题 · " + current()!.title}</Text>
              ) : null}
              <Text testID="sparkScopeNotice" class={notice}>共享副本对所有作品可见，保留本书原件。</Text>
              <Text testID="sparkUse" class={notice}>允许跨书引用文字及用于灵感生成。</Text>
            </View>
          ) : null}
          <Text testID="sparkPlain" class={notice}>导出的单条包未加密。持有文件的人可读取内容。导出不会新增全库共享。</Text>
          <View class="flex-row flex-wrap gap-3">
            <Action compact label="返回不分享" disabled={m.working()} run={close} />
            {current()!.local ? (
              <Action
                compact
                label="确认共享到全库"
                disabled={m.working()}
                run={() => void confirm("library")}
              />
            ) : null}
            <Action
              compact
              label="导出单条灵感包"
              disabled={m.working()}
              run={() => void confirm("file")}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

export function ReclaimNote(p: Props & { card: Card; index: number }) {
  const media = p.app.sparks.media;
  const pending = signal<ReturnType<typeof media.reclaim> | null>(null);
  const current = () => {
    const row = pending();
    return row?.card === p.card && row?.valid() ? row : null;
  };
  function close() {
    pending()?.cancel();
    pending.set(null);
  }
  cleanup(close);
  function start() {
    close();
    pending.set(media.reclaim(p.card));
    if (!current()) p.app.sparks.message.set("请先完成保存，再核对这条灵感");
  }
  return (
    <View class="gap-2">
      {current() ? (
        <View class="gap-2">
          <Text class={hint}>
            {(independentTag(p.card)
              ? "独立标签 · " + independentTag(p.card) + "\n"
              : "") +
              p.card.content +
              (p.card.sparkMedia ? "（含" + p.card.sparkMedia.type + "）" : "")}
          </Text>
          <Text class={hint}>
            {current()!.revoke
              ? current()!.needsTarget
                ? "无法确认有完全一致的原件。请选择作品，新增私有卡并移除这份共享副本，保留文字、标签、附件及废稿状态，不覆盖原件。"
                : "仅移除这份共享副本，保留《" + current()!.sourceLabel + "》中一致的原件及附件。"
              : "仅移动这条灵感，其他作品将无法查看。" +
              (p.card.removed ? "收回后仍在本书废稿中。" : "")}
          </Text>
          {current()!.needsTarget ? (
            <View class="gap-2">
              {current()!.choices.map(choice => (
                <Action compact label={"保留到《" + choice.label + "》"}
                  selected={current()?.destination() === choice}
                  run={() => current()?.select(choice)} />
              ))}
              <Text class={hint}>{current()?.destination()
                ? "私有副本将保留到《" + current()!.destination()!.label + "》"
                : "尚未选择作品，取消不会更改内容"}</Text>
            </View>
          ) : null}
          <View class="flex-row flex-wrap gap-2">
            <Action compact label={current()!.revoke ? "取消撤销" : "取消收回"} run={close} />
            <Action
              compact
              tone="primary"
              label={current()!.needsTarget ? "保留为私有并撤销" : current()!.revoke ? "确认撤销并移除共享副本" : "确认收回到《" + current()!.target + "》"}
              disabled={media.working() || !!(current()?.needsTarget && !current()?.destination())}
              run={() => void current()?.confirm()}
            />
          </View>
        </View>
      ) : (
        <Action
          compact
          testID={"reclaim-" + p.index}
          label={p.card.sparkShared ? "撤销共享" : "收回本书"}
          disabled={media.working()}
          run={start}
        />
      )}
    </View>
  );
}
