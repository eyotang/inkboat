import { Scroll, Text, View, cleanup, effect, signal, windowSize } from "nsh";
import { Input, Select } from "nsh/base";
import { ledgerFields, type LedgerField } from "../core/storyLedger";
import { factTextLimit } from "../core/storyFacts";
import { destination } from "../core/providers";
import { bookLabel } from "../core/identity";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";
import { createProseSamples } from "../state/proseSamples";

type State = ApplicationState["storyLedger"];
const ink = "text-[#352e26] dark:text-[#f2eee7]";
const heading = "text-base font-bold " + ink;
const caption = "text-xs text-[#73685e] dark:text-[#d4cabe]";
const field =
  "px-3 py-2 rounded-lg border border-[#977b5555] bg-[#fffefa] dark:bg-[#292622] dark:text-white text-sm ";
const box =
  "gap-3 border border-[#977b553f] p-4 rounded-xl bg-[#fffdf9] dark:bg-[#2a2825]";
const actions = "flex-row flex-wrap gap-2 items-center";
const fields = Object.keys(ledgerFields) as LedgerField[];
const chapterLabel = (no: number, title: string) =>
  title.replace(/\s/g, "").startsWith("第" + no + "章")
    ? title
    : "第 " + no + " 章 · " + title;

function Menu(p: {
  title: string;
  value: string;
  items: { value: string; title: string }[];
  change: (s: string) => void;
  disabled?: boolean;
}) {
  return (
    <Select
      accessibilityLabel={p.title}
      value={p.value}
      items={p.items}
      disabled={p.disabled}
      onChange={(e) => {
        if (e.value != null) p.change(e.value);
      }}
      cover={false}
      align="start"
      placement="bottom"
      popupClass={
        "p-1 rounded-lg shadow-lg border border-[#90725455] bg-[#fffefa] dark:bg-[#352f29]"
      }
      popupStyle={{ minWidth: 200, maxHeight: 235 }}
      itemClass="flex-row h-9 items-center px-3 rounded text-sm text-[#332c26] dark:text-white focus:bg-[#f3e6de] dark:focus:bg-[#594531] selected:font-bold"
      trigger={
        <View class={"flex-row items-center gap-2 " + field}>
          <Text class={"flex-1 line-clamp-1 " + ink}>
            {p.items.find((i) => i.value === p.value)?.title ?? p.title}
          </Text>
          <Text class={caption}>⌄</Text>
        </View>
      }
    />
  );
}

function Plan(p: { m: State }) {
  const m = p.m,
    plan = m.preview()!;
  const at = signal(0);
  const show = signal(false);
  const n = plan.rows.length;
  return (
    <View class={box}>
      <Text class={heading}>全书补记 · 核对整理范围</Text>
      <Text class={ink}>
        共 {n} 章，约 {plan.characters} 字，预计 {n} 次模型请求，约{" "}
        {Math.ceil(plan.characters / 1.7) + 1200 * n}{" "}
        个词元。按实际用量计费，可随时暂停。
      </Text>
      <Text class={caption}>
        {destination(plan.model)} · {plan.model}
        {plan.settings.temperature === undefined
          ? ""
          : " · 温度 " + plan.settings.temperature}
      </Text>
      <Text class={caption}>
        {plan.settings.template
          ? "逐章发送章号、章名和该章正文，单章最多取前 " +
            factTextLimit +
            " 个字符。"
          : "逐章发送章号、章名和该章全文。"}
        结果会保存在本机，核对后才纳入故事状态。
      </Text>
      <Menu
        title="核对章节"
        value={String(at())}
        change={(s) => at.set(Number(s))}
        items={plan.rows.map((r, i) => ({
          value: String(i),
          title:
            "第 " +
            r.no +
            " 章 · " +
            r.chapter.volume +
            " · " +
            r.chapter.title +
            " · " +
            r.words +
            " 字",
        }))}
      />
      <View class={actions}>
        <Action
          compact
          label={show() ? "收起请求" : "核对本章请求"}
          run={() => show.set(!show())}
        />
        <Action
          compact
          tone="primary"
          label="开始整理"
          run={() => void m.start()}
        />
        <Action compact label="取消整理" run={() => m.preview.set(null)} />
      </View>
      {show() ? (
        <Text class={"text-sm " + ink}>{plan.prompt(plan.rows[at()])}</Text>
      ) : null}
    </View>
  );
}

function Review(p: { m: State }) {
  const m = p.m,
    source = m.review()!.source;
  const show = signal(false);
  const hints: Partial<Record<LedgerField, string>> = {
    summary: "概括本章实际发生的情节",
    people: "姓名｜所在地、境界、随身物品",
    knows: "姓名｜已得知的事实",
    unaware: "姓名｜明确尚未知晓的事实",
    closes: "沿用埋下伏笔时的标题",
    quote: "每行一处本章原文",
  };
  return (
    <View class={box}>
      <Text class={heading}>
        核对{chapterLabel(source.no, source.chapter.title)}
      </Text>
      <Text class={caption}>
        每行一条。人物近况和知情范围按姓名记录。未写明的人物不推定知情。
      </Text>
      <View class={actions}>
        <Action
          compact
          label={show() ? "收起本章正文" : "对照本章正文"}
          run={() => show.set(!show())}
        />
        {source.proposed ? (
          <Text class={caption}>待核对 · {source.proposed.model}</Text>
        ) : null}
      </View>
      {show() ? <Text class={ink}>{source.chapter.body}</Text> : null}
      {fields.map((k) => (
        <View class="gap-1">
          <Text class={"text-sm font-bold " + ink}>{ledgerFields[k]}</Text>
          <Input
            multiline
            testID={"story-" + k}
            class={field + " h-20"}
            placeholder={hints[k] ?? "每行一条，可留空"}
            maxLength={3000}
            value={m.draft()[k]}
            onChange={(e) => m.update(k, e.value)}
          />
        </View>
      ))}
      <Text class={caption}>只更新故事状态，章节正文保持不变。</Text>
      {m.message() ? (
        <Text class="text-[#a43520] dark:text-[#ffaf90]">{m.message()}</Text>
      ) : null}
      <View class={actions}>
        <Action
          compact
          label="确认本章记录"
          tone="primary"
          run={() => m.finish(true)}
        />
        <Action
          compact
          label="取消核对"
          run={() => {
            m.review.set(null);
            m.message.set("");
          }}
        />
        {source.chapter.proposedPage ? (
          <Action
            compact
            label="放弃本章补记"
            tone="danger"
            run={() => m.finish(false)}
          />
        ) : null}
      </View>
    </View>
  );
}

function Summary(p: { m: State }) {
  const m = p.m,
    view = m.view;
  const count = signal(24);
  return (
    <View class="gap-3">
      {view().corrections.length ? (
        <View class={box}>
          <Text class={heading}>已生效的作者更正</Text>
          {view().corrections.map((c) => (
            <View class="gap-1">
              <Text class={caption}>
                {c.no ? "第 " + c.no + " 章之后" : "开篇"}
                {c.fromChat ? " · 对话中确认的更正" : ""}
              </Text>
              <Text class={ink}>{c.text}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {view().people.length ? (
        <View class={box}>
          <Text class={heading}>人物近况</Text>
          {view().people.map((person) => (
            <View class="gap-1">
              <Text class={"font-bold " + ink}>{person.name}</Text>
              {person.state ? <Text class={ink}>{person.state}</Text> : null}
              {person.knowledge.map((k) => (
                <Text class={caption}>
                  第 {k.no} 章 · {k.knows ? "已知" : "尚未知晓"} · {k.fact}
                </Text>
              ))}
            </View>
          ))}
        </View>
      ) : null}
      {view().openThreads.length ? (
        <View class={box}>
          <Text class={heading}>未收伏笔</Text>
          {view().openThreads.map((t) => (
            <Text class={ink}>
              第 {t.no} 章 · {t.title}
            </Text>
          ))}
        </View>
      ) : null}
      {view()
        .entries.slice(-count())
        .reverse()
        .map((e) => (
          <View class={box}>
            <Text class={heading}>{chapterLabel(e.no, e.title)}</Text>
            <Text class={ink}>{e.summary}</Text>
            {e.facts ? <Text class={"text-sm " + ink}>{e.facts}</Text> : null}
          </View>
        ))}
      {view().entries.length > count() ? (
        <Action label="更早的章节" run={() => count.set(count() + 24)} />
      ) : null}
    </View>
  );
}

function Samples(p: { app: ApplicationState; close: () => void }) {
  const { app } = p,
    studio = app.studio,
    m = app.storyLedger,
    catalog = studio.context.catalog;
  const owner = app.session.b;
  const samples = createProseSamples(
    app.session,
    () =>
      catalog
        .rows()
        .filter(catalog.allowed)
        .map((r) => r.current),
    m.through,
    studio.question,
  );
  const choice = () => owner().sampleChoice ?? "";
  const current = samples.chapter;
  const disabled = () => !m.available() || m.dirty();
  function carry() {
    const text = samples.verify();
    if (!text || disabled() || studio.busy()) return;
    const next = [studio.question(), text].filter(Boolean).join("\n");
    if (next.length > 60000)
      return samples.message.set("本轮文字过长，请缩短提问或更换范文。");
    studio.cancel();
    studio.question.set(next);
    p.close();
  }
  return (
    <View class="gap-2">
      <Text class={caption}>写作范文</Text>
      <Menu
        title="选择写作范文"
        value={choice()}
        change={samples.choose}
        disabled={disabled()}
        items={[
          { value: "", title: "首章写前选择" },
          { value: "direct", title: "不选外部范文" },
          ...samples.options().map(({ value, title }) => ({ value, title })),
          ...(choice() &&
          choice() !== "direct" &&
          !samples.options().some((o) => o.value === choice())
            ? [{ value: choice(), title: "所选范文已失效" }]
            : []),
        ]}
      />
      <View class={actions}>
        <Action
          compact
          label={
            owner().learnEdits
              ? "允许这本书使用我的手改作为范例 · 开"
              : "允许这本书使用我的手改作为范例 · 关"
          }
          selected={!!owner().learnEdits}
          disabled={disabled()}
          run={samples.learn}
        />
      </View>
      <Text class={caption}>
        仅记录开启后采用并手改的模型段落。关闭会清除本书手改例，正文保留。
      </Text>
      <View class={actions}>
        <Action
          compact
          label={samples.show() ? "收起范例" : "管理范例"}
          disabled={disabled()}
          run={() => {
            samples.reset();
            samples.show.set(!samples.show());
          }}
        />
        <Action
          compact
          label="预览本次范例"
          disabled={disabled()}
          run={samples.inspect}
        />
      </View>
      {samples.show() ? (
        <View class="gap-2">
          <Text class={caption}>
            可选用其他作品中亲自确认的范文、手改后的片段，以及同类公开推荐文风。带入前可预览。
          </Text>
          {current() && !owner().studySource ? (
            <View class="gap-2">
              <Text class={"font-bold " + ink}>
                {current()?.title} · 本章范文
              </Text>
              {current()?.authorPassage ? (
                <Text class={ink}>{current()?.authorPassage?.text}</Text>
              ) : null}
              {samples.passage() ? (
                <View class="gap-2">
                  <Text class={caption}>
                    请保留一段你本人创作的原文，最多 1200
                    字，确认后可供其他作品选用。
                  </Text>
                  <Input
                    multiline
                    class={field + " h-32"}
                    value={samples.text()}
                    onChange={(e) => samples.text.set(e.value)}
                    testID="authorPassage"
                  />
                  <View class={actions}>
                    <Action
                      compact
                      label="确认选为范文"
                      tone="primary"
                      run={samples.save}
                    />
                    <Action compact label="取消选取" run={samples.reset} />
                  </View>
                </View>
              ) : (
                <View class={actions}>
                  <Action
                    compact
                    label={
                      current()?.authorPassage ? "重新选取范文" : "选取本章范文"
                    }
                    run={samples.start}
                  />
                  {current()?.authorPassage ? (
                    <Action
                      compact
                      label="移除本章范文"
                      tone="danger"
                      run={() => samples.removing.set("passage")}
                    />
                  ) : null}
                </View>
              )}
            </View>
          ) : null}
          <Text class={heading}>本书手改例 · {samples.list().length}</Text>
          {samples.list().map((r) => (
            <View class={box}>
              <Text class={caption}>{chapterLabel(r.no, r.c.title)}</Text>
              <Text class={ink}>修改前 · {r.pair.before}</Text>
              <Text class={ink}>修改后 · {r.pair.after}</Text>
              <Action
                compact
                label="删除这条改例"
                tone="danger"
                run={() => samples.removing.set(r.pair)}
              />
            </View>
          ))}
        </View>
      ) : null}
      {samples.removing() ? (
        <View class={actions}>
          <Text class={caption}>
            {samples.removing() === "all"
              ? "清除本书所有手改例并停止记录？"
              : "仅移除此范例，保留章节正文。"}
          </Text>
          <Action
            compact
            tone="destructive"
            label={samples.removing() === "all" ? "关闭并清除" : "确认移除范例"}
            run={samples.remove}
          />
          <Action compact label="取消移除" run={samples.reset} />
        </View>
      ) : null}
      {samples.preview() ? (
        <View class="gap-2">
          <Text class={caption}>
            本书仅取所选章节及之前的片段，按提问相关度选取至多三条改例。带入后可继续编辑。
          </Text>
          <Text class={"text-sm " + ink}>{samples.preview()}</Text>
          <View class={actions}>
            <Action
              compact
              label="带入这些范例"
              run={carry}
              disabled={disabled() || studio.busy()}
            />
            <Action compact label="取消预览范例" run={samples.reset} />
          </View>
        </View>
      ) : null}
      {samples.message() ? <Text class={ink}>{samples.message()}</Text> : null}
    </View>
  );
}

export function StoryLedgerPane(p: {
  app: ApplicationState;
  close: () => void;
}) {
  const { app } = p,
    m = app.storyLedger,
    session = app.session;
  let book = session.b();
  m.open();
  effect(() => {
    if (book !== session.b()) {
      book = session.b();
      m.open();
    }
  });
  cleanup(m.close);
  const current = m.selected,
    locked = () => !m.available() || m.dirty() || !!m.review();
  const waiting = () => m.index().filter((r) => r.proposed);
  const styles = () => session.b().skills.filter((s) => s.enabled);
  function carry() {
    const studio = app.studio;
    if (locked() || studio.busy()) return;
    const text = [
      studio.question(),
      "以下是作者已核对的故事状态，请按人物知情范围使用。",
      m.context(),
    ]
      .filter(Boolean)
      .join("\n");
    if (text.length > 60000)
      return m.message.set("故事状态过长，请选择更早的章节。");
    studio.cancel();
    const style = styles().find((s) => s.name === session.b().storyStyle);
    if (style) studio.context.skills.choose(style);
    studio.question.set(text);
    p.close();
  }
  return (
    <Scroll class="flex-1">
      <View class={windowSize().width < 820 ? "p-4 gap-3" : "px-8 py-6 gap-4"}>
        <Text class={heading}>
          故事状态 · {bookLabel(session.data(), session.b())}
        </Text>
        {m.review() ? (
          <Review m={m} />
        ) : (
          <View class="gap-3">
            <View class={box}>
              <Text class={caption}>本书默认文风 · 带入对话时使用</Text>
              <Menu
                title="本书默认文风"
                value={session.b().storyStyle ?? ""}
                change={m.style}
                disabled={!m.available()}
                items={[
                  { value: "", title: "跟随本书正文" },
                  ...styles().map((s) => ({ value: s.name, title: s.name })),
                ]}
              />
              <Samples app={app} close={p.close} />
              <Text class={ink}>
                {!m.index().length
                  ? "尚无正式章节正文"
                  : m.pending()
                    ? "待整理章节 " + m.pending()
                    : waiting().length
                      ? "补记待核对"
                      : "现有正文均已整理"}
              </Text>
              {m.index().some((r) => r.stale) ? (
                <Text class={caption}>
                  正文或目录已变，涉及的章节需要重新核对。
                </Text>
              ) : null}
              {m.busy() ? (
                <View class={actions}>
                  <Text class={ink}>{m.progress()}</Text>
                  <Action compact label="暂停整理" run={m.pause} />
                </View>
              ) : !m.preview() ? (
                <View class={actions}>
                  <Action
                    compact
                    label={m.paused() ? "继续整理" : "全书补记"}
                    run={m.prepare}
                    disabled={locked()}
                  />
                  {waiting().length ? (
                    <Action
                      compact
                      label={"核对补记 · " + waiting().length}
                      run={() => {
                        m.select(waiting()[0].no);
                        m.begin();
                      }}
                      disabled={locked()}
                    />
                  ) : null}
                </View>
              ) : null}
              {m.message() ? <Text class={ink}>{m.message()}</Text> : null}
            </View>
            {m.preview() ? <Plan m={m} /> : null}
            <View class={box}>
              <Text class={heading}>作者更正</Text>
              <Text class={caption}>
                从哪一章之后生效 · 下方仅展示截至此处的状态
              </Text>
              <Menu
                title="选择生效章节"
                value={String(m.through())}
                change={(s) => m.select(Number(s))}
                disabled={locked()}
                items={[
                  { value: "0", title: "开篇" },
                  ...m.index().map((r) => ({
                    value: String(r.no),
                    title:
                      chapterLabel(r.no, r.chapter.title) +
                      (r.proposed ? " · 待核对" : r.stale ? " · 需重核" : ""),
                  })),
                ]}
              />
              <Input
                multiline
                class={field + " h-24"}
                placeholder="写下作者更正，例如某人尚未读到密信"
                maxLength={4000}
                testID="storyCorrection"
                value={m.note()}
                readonly={!m.available()}
                onChange={(e) => m.note.set(e.value)}
              />
              <View class={actions}>
                <Action
                  compact
                  label="保存更正"
                  tone="primary"
                  disabled={!m.available() || !m.dirty()}
                  run={m.saveCorrection}
                />
                {m.dirty() ? (
                  <Action compact label="撤销更正编辑" run={m.loadNote} />
                ) : null}
                {current() ? (
                  <Action
                    compact
                    label={
                      current()?.proposed
                        ? "核对本章补记"
                        : current()?.stale
                          ? "重新核对本章"
                          : current()?.current
                            ? "编辑本章记录"
                            : "手动补记本章"
                    }
                    disabled={locked()}
                    run={m.begin}
                  />
                ) : null}
              </View>
              <View class={actions}>
                <Action
                  compact
                  label="带入对话"
                  run={carry}
                  disabled={locked() || app.studio.busy()}
                />
                <Text class={caption}>仅填入输入框，发送前可修改。</Text>
              </View>
            </View>
            <Summary m={m} />
          </View>
        )}
      </View>
    </Scroll>
  );
}
