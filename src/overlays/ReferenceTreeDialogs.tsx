import { TopDialog } from "../ui/TopPrompt";
import { Scroll, Text, View, windowSize } from "nsh";
import { Input, Button } from "nsh/base";
import type { ReferenceTreeState } from "../state/referenceTree";
import type { ApplicationState } from "../state/application";
import { rootTitle, virtual } from "../core/referenceTree";
import { destination, isRemote } from "../core/providers";
import { Action, feedback } from "../ui/Action";

type Props = { m: ReferenceTreeState; app: ApplicationState };
const ink = "text-sm text-[#382f24] dark:text-[#fbf7ed]";
const panel = "rounded-lg bg-[#fbfaf6] dark:bg-[#282722] shadow-lg";
const surface = "m-auto " + panel;
export function ReferenceTreeDialog(p: Props) {
  const m = p.m;
  const cmd = () => m.command()!;
  const target = () => cmd().target;
  const branch = () => typeof target() === "string";
  const outline = m.kind === "大纲";
  const name = () => (branch() ? (outline ? "分类" : "分组") : m.kind);
  const action = () => cmd().action;
  const menu = () => action() === "menu";
  const frame = () => {
    const width = Math.min(menu() ? 178 : 360, windowSize().width - 28);
    const point = cmd().point;
    if (!menu() || !point) return { width };
    return {
      width,
      marginLeft: Math.max(
        4,
        Math.min(point.x, windowSize().width - width - 6),
      ),
      marginTop: Math.max(4, Math.min(point.y, windowSize().height - 174)),
    };
  };
  const option = (title: string, cb: () => void, danger = false) => (
    <Button
      class={"rounded h-9 px-3 justify-center hover:bg-[#9385751c]" + feedback}
      onPress={cb}
    >
      <Text class={danger ? "text-sm text-[#ac392a] dark:text-[#ffa38c]" : ink}>
        {title}
      </Text>
    </Button>
  );
  return (
    <TopDialog
      prompt={!menu()}
      open
      animation="fade"
      class={
        (menu() && cmd().point ? panel : surface) +
        (menu() ? " p-1" : " p-4 gap-3")
      }
      backdropClass={menu() ? "bg-transparent" : "bg-[#00000044]"}
      onOpenChange={(e) => {
        if (!e.open) m.close();
      }}
      style={frame()}
    >
      {menu() ? (
        <View>
          {target() !== virtual
            ? option("重命名", () => m.open(target(), "rename"))
            : null}
          {branch() ? (
            <View>
              {option("新建" + m.kind, () => m.add(target() as string))}
              {outline && target() !== virtual
                ? option("新建子文件夹", () => m.newFolder(target() as string))
                : null}
            </View>
          ) : (
            <View>
              {outline
                ? option("绑定章节", () => m.open(target(), "bind"))
                : null}
              {option("移动到", () => m.open(target(), "move"))}
            </View>
          )}
          {target() !== virtual ? (
            <View class="border-t border-[#93857530]">
              {option("删除" + name(), () => m.open(target(), "delete"), true)}
            </View>
          ) : null}
        </View>
      ) : action() === "move" ? (
        <View class="gap-3">
          <Text class={"font-bold " + ink}>移动到</Text>
          <Scroll
            style={{ maxHeight: Math.min(windowSize().height - 180, 330) }}
          >
            <View>
              {option(rootTitle(m.kind), () => m.reorder(target(), virtual))}
              {m
                .rows()
                .filter((f) => f.id !== virtual)
                .map((f) =>
                  option("　".repeat(Math.min(4, f.depth)) + f.title, () =>
                    m.reorder(target(), f.id),
                  ),
                )}
            </View>
          </Scroll>
          <Action compact label="取消" run={m.close} />
        </View>
      ) : (
        <View class="gap-3">
          <Text class={"font-bold " + ink}>
            {action() === "delete"
              ? "删除确认"
              : action() === "bind"
                ? "绑定章节"
                : "重命名"}
          </Text>
          {action() === "rename" ? (
            <Input
              autoFocus
              testID="ref-rename"
              class={"px-2 rounded border border-[#9b8e7455] h-9 " + ink}
              value={m.title()}
              onChange={(e) => m.title.set(e.value)}
              onSubmit={m.confirm}
            />
          ) : (
            <Text class={ink}>
              {action() === "bind"
                ? "将「" +
                  m.title() +
                  "」的内容作为「" +
                  cmd().chapter.title +
                  "」的章节摘要？" +
                  (cmd().chapter.prosePlan?.summary ? "原有摘要会被替换。" : "")
                : "确定删除" +
                  name() +
                  "「" +
                  m.title() +
                  "」吗？" +
                  (branch()
                    ? outline
                      ? "子文件夹会一并删除，组内大纲移至废稿。"
                      : "组内设定将移至未分组。"
                    : "可在参考卡废稿中恢复。")}
            </Text>
          )}
          {m.notice() ? <Text class={ink}>{m.notice()}</Text> : null}
          <View class="flex-row gap-2 justify-end">
            <Action compact label="取消" run={m.close} />
            <Action
              compact
              testID="ref-confirm"
              label={
                action() === "delete"
                  ? "确认删除"
                  : action() === "bind"
                    ? "确认绑定"
                    : "保存"
              }
              tone={action() === "delete" ? "destructive" : "primary"}
              run={m.confirm}
            />
          </View>
        </View>
      )}
    </TopDialog>
  );
}
export function ReferenceTreeReview(p: Props & { floating: boolean }) {
  const { app, m, floating } = p;
  const ai = m.ai;
  const remote = () => isRemote(ai.preview()?.code);
  return (
    <TopDialog
      open={!app.remote.pending()}
      class={surface + " p-4 gap-3"}
      backdropClass="bg-[#00000044]"
      onOpenChange={(e) => {
        if (!e.open && !app.remote.pending()) ai.reset();
      }}
      style={{
        width: Math.min(windowSize().width - 30, 480),
        height: Math.min(windowSize().height - 32, 460),
      }}
    >
      <Text class={"font-bold " + ink}>
        {ai.result() ? "预览结果" : "核对发送内容"}
      </Text>
      {!ai.result() ? (
        <Text class={ink}>
          {destination(ai.preview()?.code)} · {ai.preview()?.code}
        </Text>
      ) : null}
      <Scroll class="flex-1">
        <Text class={ink}>{ai.result() || ai.preview()?.text}</Text>
      </Scroll>
      {ai.append() ? (
        <Text class={ink + " text-xs"}>
          将保留现有图文和表格，把结果追加到末尾。
        </Text>
      ) : null}
      {m.notice() ? <Text class={ink}>{m.notice()}</Text> : null}
      {remote() && floating && !ai.result() ? (
        <Text class={ink}>云端请求将在主窗口确认。</Text>
      ) : null}
      <View class="flex-row justify-end gap-2">
        <Action
          compact
          label={ai.busy() ? "取消生成" : "取消"}
          run={ai.reset}
        />
        <Action
          compact
          testID="ref-generate"
          tone="primary"
          disabled={ai.busy()}
          label={
            ai.result()
              ? ai.append()
                ? "追加到末尾"
                : "采用"
              : ai.busy()
                ? "生成中…"
                : remote()
                  ? "核对云端请求"
                  : "确认生成"
          }
          run={() => (ai.result() ? ai.apply() : void ai.generate())}
        />
      </View>
    </TopDialog>
  );
}
