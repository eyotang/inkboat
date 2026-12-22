import { audiences, type BookProfile } from "./bookProfile.ts";

type Owner = {
  profile?: BookProfile;
  legacy?: { book?: { payload?: string }; stringTagsRead?: true };
};

export function readBookTags(value: unknown): string[] {
  if (Array.isArray(value))
    return value.filter((tag): tag is string => typeof tag === "string");
  return typeof value === "string"
    ? value.split(/[,，\s]+/).filter(Boolean)
    : [];
}

function metadata(owner: Owner): Record<string, unknown> | undefined {
  const payload = owner.legacy?.book?.payload;
  if (typeof payload !== "string") return;
  try {
    const value = JSON.parse(payload);
    if (value && typeof value === "object" && !Array.isArray(value))
      return value;
  } catch {
    // An unreadable original must not keep a local manuscript from opening.
  }
}

// Early NSH imports kept text-form tags in the source but projected an empty
// array. Mark this one-time migration so clearing tags stays an explicit edit.
export function restoreWritingTags(owner: Owner) {
  const { legacy, profile } = owner;
  if (!legacy || legacy.stringTagsRead || !profile) return;
  const tags = metadata(owner)?.tags;
  if (typeof tags !== "string") return;
  if (!profile.tags.length) profile.tags = readBookTags(tags);
  legacy.stringTagsRead = true;
}

export function writingTags(owner: Owner): string[] {
  const p = owner.profile;
  const tags = p?.tags.filter((tag) => tag.trim()) ?? [];
  if (tags.length) return tags;
  const raw = metadata(owner);
  const derived: string[] = [];
  if (p?.category.trim()) derived.push(p.category);
  // Imports supply form defaults even when the source only contained a title
  // and status. Avoid attributing an invented perspective or audience to it.
  if (
    p?.perspective &&
    (!raw || raw.perspective || p.perspective !== "第三人称")
  ) {
    const v = p.perspective;
    derived.push(v === "first" ? "第一人称" : v === "third" ? "第三人称" : v);
  }
  if (p && (!raw || raw.audience || p.audienceText || p.audience !== "male"))
    derived.push(p.audienceText || audiences[p.audience]);
  if (typeof raw?.status === "number")
    derived.push(raw.status === 1 ? "已完结" : "连载中");
  return derived.length ? derived : ["未分类"];
}
