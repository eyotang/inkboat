import { Clipboard, openUrl, cleanup, Text, View, windowSize } from "nsh";
import { catalogWidth } from "../core/catalogWidth";
import { citation, workLink, type BookRecord } from "../core/bookSearch";
import { bookLabel } from "../core/identity";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
import { BookQuery } from "./BookQuery";

const panel =
  "rounded-xl gap-2 p-3 border border-[#9a876a55] bg-[#fffefa] dark:bg-[#203434]";
const title = "text-base font-bold text-[#302921] dark:text-[#f0e9e0]";
const note = "text-sm text-[#675c50] dark:text-[#cec6bb]";
const actions = "flex-row flex-wrap gap-2";
type Props = { app: ApplicationState };

function Entry(p: Props & { row: BookRecord; online?: boolean }) {
  const m = p.app.bookSearch,
    r = p.row,
    link = workLink(r);
  async function copy() {
    try {
      const state = await Clipboard.writeText(citation(r));
      m.notice.set(
        state === "failed"
          ? "复制失败"
          : state === "written"
            ? "已复制书目"
            : "已请求复制书目",
      );
    } catch {
      m.notice.set("复制失败");
    }
  }
  async function visit() {
    try {
      if (link && (await openUrl(link)).opened) return;
    } catch {}
    m.notice.set("无法打开来源页，可复制书目查看链接");
  }
  return (
    <View class={panel}>
      <Text class={title}>{r.title}</Text>
      <Text class={note}>
        {[r.author || "作者未详", r.year].filter(Boolean).join(" · ")}
      </Text>
      <Text class={note}>{r.source}</Text>
      <Text class={note}>{r.rights}</Text>
      <View class={actions}>
        {p.online ? (
          <Action
            compact
            label={m.collected(r) ? "已收藏" : "收藏书目"}
            disabled={!m.writable() || m.collected(r)}
            run={() => m.save([r])}
          />
        ) : null}
        <Action compact label="复制书目" run={copy} />
        {!p.app.session.untouched() ? (
          <Action
            compact
            label="加入本书参考"
            disabled={!m.writable()}
            run={() => m.reference(r)}
          />
        ) : null}
        {link ? <Action compact label="打开来源页" run={visit} /> : null}
        {!p.online ? (
          <Action
            compact
            label={m.removing() === r ? "确认移除" : "移除"}
            tone={m.removing() === r ? "destructive" : "danger"}
            disabled={!m.writable()}
            run={() => m.remove(r)}
          />
        ) : null}
        {m.removing() === r ? (
          <Action compact label="保留" run={() => m.removing.set(null)} />
        ) : null}
      </View>
    </View>
  );
}

export function BookSearch(p: Props) {
  const m = p.app.bookSearch,
    s = p.app.session;
  p.app.toast.bind("bookSearch", m.notice);
  cleanup(m.close);
  const wide = () => catalogWidth(windowSize().width, p.app.contentWidth()) >= 640;
  return (
    <View class="p-2 gap-3">
      <View class={panel}>
        <Text class={title}>查找书目</Text>
        <Text class={note}>
          输入书名或作者即可筛选全库书目。查询 Open Library 需另行确认，仅提供书目信息。
        </Text>
        <View class={!wide() ? "gap-2" : "flex-row items-center gap-2"}>
          <BookQuery app={p.app} minWidth={0}
            grow={wide()}
            id="catalogTitle" frame="titleFrame" clear="清空书名" autoFocus
            label="书名"
            value={m.title()}
            change={(v) => m.change("title", v)}
          />
          <BookQuery app={p.app} minWidth={0}
            grow={wide()}
            id="catalogAuthor" frame="authorFrame" clear="清空作者"
            label="作者"
            value={m.author()}
            change={(v) => m.change("author", v)}
          />
          <View class="flex-row flex-wrap items-center gap-2">
            <Action
              label="查询开放书目"
              tone="primary"
              disabled={
                m.busy() ||
                !!m.review() ||
                !(m.author().trim() || m.title().trim())
              }
              run={() => m.prepare()}
            />
            <Action label="清空条件" disabled={!m.title() && !m.author()} run={m.close} />
          </View>
        </View>
        <View class={actions}>
          <Action
            label="导入本地书目"
            run={m.pick}
            disabled={m.busy() || !m.writable()}
          />
        </View>
        {m.busy() ? (
          <View class={actions}>
            <Text class={note}>正在读取书目…</Text>
            <Action label="取消读取" run={m.cancel} />
          </View>
        ) : null}
        {m.review() ? (
          <View class="gap-2">
            <Text class={note}>
              本次将向 Open Library
              发送以下检索条件和页码。对方可见网络地址。不会发送书稿、收藏或模型密钥。
            </Text>
            <Text class={title}>
              {[
                m.review()!.q.title && "书名 · " + m.review()!.q.title,
                m.review()!.q.author && "作者 · " + m.review()!.q.author,
                "第 " + m.review()!.page + " 页",
              ]
                .filter(Boolean)
                .join("\n")}
            </Text>
            <View class={actions}>
              <Action label="确认联网查询" tone="primary" run={m.search} />
              <Action label="仅查本地" run={m.localOnly} />
            </View>
          </View>
        ) : null}
        {m.pending().length ? (
          <View class="gap-2">
            <Text class={title}>将加入全库书目 · {m.pending().length} 条</Text>
            {m
              .pending()
              .slice(0, 3)
              .map((row) => (
                <Text class={note}>{citation(row)}</Text>
              ))}
            <Text class={note}>
              请确认有权使用这些书目。最多预览前三条，已收录的记录会跳过。
            </Text>
            <View class={actions}>
              <Action
                label="确认导入书目"
                tone="primary"
                disabled={!m.writable()}
                run={() => m.save(m.pending())}
              />
              <Action label="取消导入" run={m.cancel} />
            </View>
          </View>
        ) : null}
        {m.error() ? (
          <Text class="text-sm text-[#992e1f] dark:text-[#ffbaa7]">
            {m.error()}
          </Text>
        ) : null}
        {!s.untouched() ? (
          <Text class={note}>
            「加入本书参考」将写入《{bookLabel(s.data(), s.b())}》
          </Text>
        ) : null}
      </View>
      {m.result() ? (
        <View class="gap-2">
          <Text class={title}>
            Open Library · {m.result()!.total} 条 · 第 {m.result()!.page} 页
          </Text>
          <View class={actions}>
            {m.result()!.page > 1 ? (
              <Action
                label="上一页书目"
                disabled={m.busy()}
                run={() => m.prepare(m.result()!.page - 1)}
              />
            ) : null}
            {m.result()!.page < 50 &&
            m.result()!.page * 12 < m.result()!.total ? (
              <Action
                label="下一页书目"
                disabled={m.busy()}
                run={() => m.prepare(m.result()!.page + 1)}
              />
            ) : null}
          </View>
          {!m.result()!.rows.length ? (
            <Text class={note}>开放书目无匹配，请精简书名或作者再试。</Text>
          ) : null}
          {m.result()!.rows.map((row) => (
            <Entry app={p.app} row={row} online />
          ))}
        </View>
      ) : null}
      <Text class={title}>本地书目 · {m.local().length} 条</Text>
      {m.local().length ? (
        m
          .local()
          .slice(0, m.localLimit())
          .map((row) => <Entry app={p.app} row={row} />)
      ) : (
        <Text class={note}>
          本地无匹配。可导入获授权的书目 JSON，或清空筛选条件。
        </Text>
      )}
      {m.localLimit() < m.local().length ? (
        <Action
          label="显示更多书目"
          run={() => m.localLimit.set(m.localLimit() + 12)}
        />
      ) : null}
    </View>
  );
}
