import { interfaceFont } from "../ui/typography";
import { mentionLabel } from "../core/agentMentions";
import { Text, View } from "nsh";
import { menuTrigger } from "../core/agentMenu";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";

type Props = {
  app: ApplicationState;
  caret?: number;
  armed?: number;
  place?: (at: number) => void;
};
export function AgentMenu(p: Props) {
  const m = p.app.studio;
  const ctx = m.context;
  const menu = () => {
    const command = menuTrigger(m.question(), p.caret);
    if (
      command &&
      ctx.mentions
        .tokens(m.question())
        .some((t) => command.start >= t.start && command.start < t.end)
    )
      return null;
    return command;
  };
  const query = () => menu()?.query.toLowerCase() ?? "";
  const sources = () => ctx.mentions.candidates(query());
  function add(row: ReturnType<typeof sources>[number]) {
    const token = menu();
    if (!token) return;
    const text = m.question();
    const tail = text.slice(token.end).replace(/^\s/, "");
    const next = text.slice(0, token.start) + "@" + row.title + " " + tail;
    ctx.mentions.add(row);
    m.question.set(next);
    ctx.mentions.sync(next);
    p.place?.(next.length - tail.length);
    m.cancel();
  }
  const references = () =>
    ctx
      .cards()
      .filter(
        (card) =>
          card.kind !== "提示词" &&
          !ctx.resources().includes(card) &&
          [
            ctx.labels().get(card),
            card.kind,
            ...(card.character?.aliases ?? []),
          ].some((t) => t?.toLowerCase().includes(query())),
      )
      .slice(0, 12);
  function apply(pick: () => void) {
    const current = menu();
    if (!current) return;
    pick();
    m.question.set(current.clean);
    ctx.mentions.sync(current.clean);
    m.cancel();
  }
  return (
    <>
      {menu() ? (
        <View class="flex-row flex-wrap gap-2">
          {menu()?.kind === "skill" ? (
            ctx.skills
              .matches("/" + query())
              .slice(0, 12)
              .map((item) => (
                <Action
                  compact
                  label={"使用 /" + item.name}
                  run={() => apply(() => ctx.skills.choose(item))}
                />
              ))
          ) : references().length || sources().length ? (
            <>
              {references().map((card) => (
                <Action
                  compact
                  label={"引用 @" + ctx.labels().get(card)}
                  run={() => apply(() => ctx.choose(card))}
                />
              ))}
              {sources().map((row) => (
                <Action
                  compact
                  label={"引用 " + mentionLabel(row)}
                  run={() => add(row)}
                />
              ))}
            </>
          ) : (
            <Text class="text-xs text-[#76685a] dark:text-[#d2c6b9]">
              没有匹配的本书资料
            </Text>
          )}
        </View>
      ) : null}
    </>
  );
}

export function AgentSelections(p: Props) {
  const m = p.app.studio;
  const ctx = m.context;
  const tokens = () => ctx.mentions.tokens(m.question());
  const cards = () =>
    ctx.choices().filter((row) => ctx.resources().includes(row));
  return (
    <>
      {ctx.skills.active() || cards().length || tokens().length ? (
        <View class="flex-row flex-wrap gap-2">
          {ctx.skills.active() ? (
            <Action
              compact
              label={"本轮技能 · " + ctx.skills.active()!.name + " ×"}
              run={() => ctx.skills.choose(null)}
            />
          ) : null}
          {tokens().map(({ reference, start }) => (
            <Action
              compact
              selected
              label={
                (p.armed === start ? "已选中 · " : "") +
                mentionLabel(reference) +
                " ×"
              }
              run={() =>
                m.question.set(ctx.mentions.remove(m.question(), reference))
              }
            />
          ))}
          {cards().map((card) => (
            <Action
              compact
              label={"已引用 · " + ctx.labels().get(card) + " ×"}
              run={() => ctx.choose(card)}
            />
          ))}
        </View>
      ) : null}
    </>
  );
}

export function MentionMarks(p: Props) {
  const m = p.app.studio;
  function parts() {
    const text = m.question();
    const rows = m.context.mentions
      .tokens(text)
      .sort((a, b) => a.start - b.start);
    const spans: { text: string; token?: number }[] = [];
    let at = 0;
    for (const r of rows) {
      if (r.start < at) continue;
      if (r.start > at) spans.push({ text: text.slice(at, r.start) });
      spans.push({ text: text.slice(r.start, r.end), token: r.start });
      at = r.end;
    }
    if (at < text.length) spans.push({ text: text.slice(at) });
    return spans;
  }
  return (
    <Text
      accessible={false}
      class="absolute top-0 left-0 right-0 text-base"
      style={{
        fontFamily: interfaceFont,
        pointerEvents: "none",
        lineHeight: 25,
        color: "#00000000",
      }}
    >
      {parts().map((part) => (
        <Text
          style={
            part.token === undefined
              ? {}
              : part.token === p.armed
                ? { backgroundColor: "#7a3028", color: "#ffffff" }
                : { backgroundColor: "#af513933" }
          }
        >
          {part.text}
        </Text>
      ))}
    </Text>
  );
}
