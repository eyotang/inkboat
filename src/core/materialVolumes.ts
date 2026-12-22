import type { MaterialData } from "./materialContract.ts";
import { volumeOrder, type Library } from "./library.ts";

type Owner = Library["books"][number] & { materials?: MaterialData };
export function volumeSummary(owner: Owner, title: string): string {
  const local = owner.materials?.volumes?.find((v) => v.title === title);
  if (local) return local.summary;
  const plan = owner.prosePlan?.volumes.find((v) => v.title === title);
  if (plan) return plan.summary;
  const source = owner as Owner & {
    legacy?: {
      volumes?: { payload: string; wasRemoved?: boolean; source?: string }[];
    };
  };
  for (const v of source.legacy?.volumes ?? []) {
    const original = JSON.parse(v.payload);
    const alias = owner.volumeAliases?.find(
      (a) => a.source === (v.wasRemoved ? v.source : original.title),
    );
    if (
      (alias ? alias.title : original.title) === title &&
      typeof original.summary === "string"
    )
      return original.summary;
  }
  return "";
}
export function setVolumeSummary(owner: Owner, title: string, summary: string) {
  if (
    !volumeOrder(owner).includes(title) ||
    typeof summary !== "string" ||
    summary.length > 150000
  )
    throw Error("分卷不存在或卷纲超过 150000 字符");
  const list = ((owner.materials ??= {}).volumes ??= []);
  const existing = list.find((v) => v.title === title);
  if (existing) existing.summary = summary;
  else list.push({ title, summary });
  if (owner.prosePlan) {
    const plans = owner.prosePlan.volumes;
    const plan = plans.find((v) => v.title === title);
    if (plan) plan.summary = summary;
    else plans.push({ title, summary });
  }
}
export function materialVolumes(owner: Owner) {
  return volumeOrder(owner).map((title, i) => ({
    bookId: String(owner.localBookId),
    volumeId: String(i + 1),
    标题: title,
    summary: volumeSummary(owner, title),
  }));
}
