// The reference lane claims the oldest four outstanding chapters together.
// Finish that group before retrying its failures, in original chapter order.
export const indexRounds = 3;
export const groupSize = 4;
export type Result = "s" | "f" | "e"; // saved, format, service
type Slot = { index: number; count: number };

export function firstGroup(size: number) {
  const jobs: Slot[] = [];
  const retry: Slot[] = [];
  const state = { jobs, retry, next: 0, group: "", formatOnly: 0 };
  fill(state, size);
  return state;
}
type Group = ReturnType<typeof firstGroup>;
function fill(state: { jobs: Slot[]; next: number }, size: number) {
  while (state.jobs.length < groupSize && state.next < size)
    state.jobs.push({ index: state.next++, count: 0 });
}
export function assessGroup(group: string, previous: number) {
  const none = !group.includes("s");
  const service = group.includes("e");
  const streak = none && !service ? previous + 1 : 0;
  let pause = "";
  if (none && service)
    pause = "本批索引均未成功，已暂停。请检查模型服务后重新预览缺少的章节";
  else if (streak >= 2)
    pause = "连续两批章节卡格式错误，已暂停。请检查 Agent 索引模型后重新预览";
  return { pause, formatOnly: pause ? 0 : streak };
}

export function finishSlot(
  state: Group,
  size: number,
  result: Result,
  endGroup = false,
) {
  const slot = state.jobs.shift();
  if (!slot) throw Error("章节索引进度不符");
  const exhausted = result !== "s" && slot.count + 1 >= indexRounds;
  if (result !== "s" && !exhausted)
    state.retry.push({ index: slot.index, count: slot.count + 1 });
  state.group += result;
  let pause = "";
  if (!state.jobs.length || endGroup) {
    const decision = assessGroup(state.group, state.formatOnly);
    pause = decision.pause;
    state.formatOnly = decision.formatOnly;
    state.group = "";
    // A second book can occupy only the last one or two slots. Retry
    // failures before that book's chapters which were not claimed yet.
    state.jobs.unshift(...state.retry.splice(0));
    fill(state, size);
  }
  return { exhausted, pause };
}

type ClaimOwner = {
  queue?: { version: 1 | 2; cursor: number; positions: number[]; work: Group };
};
// Rows arrive in confirmation order, including those that still have to read
// their checkpoint. Never let a faster disk read jump an older reservation.
export function claimGroup<T extends ClaimOwner>(ordered: readonly T[]) {
  const slots: T[] = [];
  let previous = "";
  for (const row of ordered) {
    const q = row.queue;
    if (!q) return;
    if (q.cursor >= q.positions.length) continue;
    if (q.version === 1) {
      if (!slots.length) slots.push(row);
      break;
    }
    if (!slots.length) previous = q.work.group;
    const count = Math.min(
      q.work.jobs.length,
      groupSize - previous.length - slots.length,
    );
    for (let i = 0; i < count; i++) slots.push(row);
    if (slots.length + previous.length === groupSize) break;
  }
  return { slots, previous };
}
