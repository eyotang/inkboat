import { validateProfile, type BookProfile } from "./bookProfile.ts";
import { identify } from "./bookIds.ts";

// The reference implementation 2.1.3 pi-entities.json, in the same order as the review form.
const labels = {
  title: "书名",
  intro: "简介",
  category: "分类",
  tags: "标签",
  platform: "目标平台",
  perspective: "叙事视角",
  voice: "叙述口吻",
  audience: "目标读者",
};
type Field = keyof typeof labels;
type Fields = Record<Exclude<Field, "tags">, string> & { tags: string[] };
export type CreationDraft = {
  entity: "book";
  fields: Fields;
  revision?: number;
  declined?: boolean;
  appliedBookId?: number;
};

const keys = Object.keys(labels) as Field[];
const maxText = 150000,
  maxTags = 200,
  maxTagBytes = 2000;
export const creationFields = {
  entity: { type: "string", enum: ["book"] },
  fields: {
    type: "object",
    description:
      "新作品只需填写书名。未确定的资料留空，标签用文字数组，叙述口吻用一句话。",
    properties: Object.fromEntries(
      keys.map((key) => [
        key,
        key === "tags"
          ? {
              type: "array",
              description: labels[key],
              items: { type: "string", maxLength: maxTagBytes },
              maxItems: maxTags,
            }
          : {
              type: "string",
              description: labels[key],
              maxLength: maxText,
              ...(key === "title" ? { minLength: 1 } : {}),
            },
      ]),
    ),
    required: ["title"],
    additionalProperties: false,
  },
  targetId: {
    type: ["string", "null"],
    enum: ["", null],
    description: "新作品省略此项",
  },
  reason: { type: "string", maxLength: maxText },
};

function object(x: unknown): x is Record<string, unknown> {
  return (
    x !== null &&
    typeof x === "object" &&
    !Array.isArray(x) &&
    (Object.getPrototypeOf(x) === Object.prototype ||
      Object.getPrototypeOf(x) === null)
  );
}
function text(x: unknown): x is string {
  return typeof x === "string" && x.length <= maxText && !x.includes("\0");
}

function checkedFields(raw: unknown): Fields {
  if (!object(raw)) throw Error("新书候选的 fields 须为单个对象");
  const fields: Fields = {
    title: "",
    intro: "",
    category: "",
    tags: [],
    platform: "",
    perspective: "",
    voice: "",
    audience: "",
  };
  for (const [key, value] of Object.entries(raw)) {
    if (!Object.hasOwn(labels, key)) throw Error("新书候选含不支持的字段");
    if (key === "tags") {
      if (!Array.isArray(value) || value.length > maxTags)
        throw Error("标签须为最多 200 项的文字列表");
      const encoder = new TextEncoder();
      for (const tag of value) {
        if (
          !text(tag) ||
          tag.length > maxTagBytes ||
          encoder.encode(tag).length > maxTagBytes
        )
          throw Error("每个标签须为不超过 2000 字节的文字");
        fields.tags.push(tag);
      }
    } else {
      if (!text(value)) throw Error(labels[key as Field] + "须为文字");
      fields[key as Exclude<Field, "tags">] = value;
    }
  }
  if (!fields.title.trim() || /[\r\n]/.test(fields.title))
    throw Error("请填写单行书名");
  fields.title = fields.title.trim();
  return fields;
}

export function parseCreationDraft(args: unknown): CreationDraft {
  if (
    !object(args) ||
    typeof args.entity !== "string" ||
    args.entity.toLowerCase() !== "book" ||
    !object(args.fields)
  )
    throw Error("仅支持提交新作品候选");
  if (
    Object.keys(args).some((key) => !Object.hasOwn(creationFields, key)) ||
    (Object.hasOwn(args, "reason") && !text(args.reason))
  )
    throw Error("新书候选参数无效");
  if (args.targetId != null && args.targetId !== "")
    throw Error("新作品只支持创建，不能修改已有作品");
  // Accept the original extension's legacy spelling without ever persisting
  // two competing titles or accepting model-supplied adoption metadata.
  const fields = { ...args.fields };
  if (Object.hasOwn(fields, "name")) {
    if (Object.hasOwn(fields, "title") && fields.title !== fields.name)
      throw Error("name 与 title 内容冲突");
    fields.title = fields.name;
    delete fields.name;
  }
  if (Object.hasOwn(fields, "styleSkillId")) {
    if (fields.styleSkillId !== "")
      throw Error("新作品暂不支持按编号绑定默认文风技能");
    delete fields.styleSkillId;
  }
  return { entity: "book", fields: checkedFields(fields) };
}

// Persisted proposals have all eight canonical fields. Never silently fill
// missing data or accept a tool's optional aliases when opening a library.
export function validCreationDraft(x: unknown): x is CreationDraft {
  if (
    !object(x) ||
    x.entity !== "book" ||
    Object.keys(x).some(
      (key) =>
        !["entity", "fields", "revision", "declined", "appliedBookId"].includes(
          key,
        ),
    ) ||
    (x.revision !== undefined &&
      (!Number.isSafeInteger(x.revision) || Number(x.revision) < 1)) ||
    (x.declined !== undefined && typeof x.declined !== "boolean") ||
    (x.appliedBookId !== undefined &&
      (x.declined ||
        !Number.isSafeInteger(x.appliedBookId) ||
        Number(x.appliedBookId) < 1))
  )
    return false;
  const fields = x.fields;
  if (!object(fields) || !keys.every((key) => Object.hasOwn(fields, key)))
    return false;
  try {
    return checkedFields(fields).title === fields.title;
  } catch {
    return false;
  }
}

export function creationSummary({ fields }: CreationDraft) {
  return `创建《${fields.title}》，同时建立「第一卷」和空白「第1章」。`;
}
export function creationPreview({ fields }: CreationDraft) {
  return keys.map((key) => ({
    label: labels[key],
    value: key === "tags" ? fields.tags.join("、") : fields[key],
  }));
}
export function creationText(draft: CreationDraft) {
  return [
    creationSummary(draft),
    ...creationPreview(draft)
      .filter((r) => r.value)
      .map((row) => row.label + " · " + row.value),
  ].join("\n");
}

type LibraryShape = Parameters<typeof identify>[0];
type NewBook = LibraryShape["books"][number] & {
  name: string;
  profile?: BookProfile;
  volumeNames: string[];
};
function group(value: string): BookProfile["audience"] {
  switch (value.trim().toLowerCase()) {
    case "男频":
    case "male":
      return "male";
    case "女频":
    case "female":
      return "female";
    default:
      return "pub";
  }
}

// The caller owns the edit transaction and supplies the ordinary blank book
// factory (including chapter 1), so validation has no dependency on library.ts.
export function applyCreationDraft<T extends NewBook>(
  library: Omit<LibraryShape, "books"> & { books: T[] },
  draft: CreationDraft,
  makeBook: (n: number) => T,
  now: number,
): T {
  if (
    !validCreationDraft(draft) ||
    draft.declined ||
    draft.appliedBookId !== undefined
  )
    throw Error("新书候选无效或已处理");
  const { title, tags, audience, ...details } = draft.fields;
  const profile = {
    ...details,
    tags: [...tags],
    audience: group(audience),
    audienceText: audience,
    created: now,
    updated: now,
  };
  validateProfile(profile);
  const created = makeBook(library.books.length + 1);
  created.name = title;
  created.profile = profile;
  created.volumeNames = ["第一卷"];
  library.index = library.books.push(created) - 1;
  identify(library);
  draft.appliedBookId = created.localBookId;
  return created;
}
