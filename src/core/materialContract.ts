import { definitions } from "./materialDefinitions.ts";
import { creationFields, parseCreationDraft } from "./creationDraft.ts";

export type MaterialKind = keyof typeof definitions;
export type MaterialValue = string | number | string[] | null;
export type MaterialFields = Record<string, MaterialValue>;
export type MaterialDraft = {
  entity: MaterialKind;
  title: string;
  fields: MaterialFields;
  targetId?: string;
  revision?: number;
  origin?: "outline";
  bookId: number;
  basis: { collection: string; id: string; version: string }[];
  declined?: boolean;
  appliedEntityId?: string;
};
export type MaterialData = {
  volumes?: { title: string; summary: string }[];
  folders?: {
    id: number;
    title: string;
    content: string;
    parentId: string | null;
  }[];
  groups?: {
    id: number;
    title: string;
    entity: "character" | "world_setting";
  }[];
};
export type MaterialField = {
  label: string;
  type: string;
  default: MaterialValue;
  required?: boolean;
  reference?: string;
  nullable?: boolean;
  min?: number;
  max?: number;
  enum?: (number | string)[];
  options?: string[];
  format?: string;
};
export const specs: Record<
  MaterialKind,
  { label: string; collection: string; fields: Record<string, MaterialField> }
> = definitions;
export const materialKinds = Object.keys(definitions) as MaterialKind[];
const entities = materialKinds.map((k) => k + "=" + specs[k].label);
const allFields = Object.values(specs).flatMap((s) => Object.entries(s.fields));
const fieldMap = Object.fromEntries(
  [...new Set(allFields.map(([key]) => key))].map((key) => {
    const matches = allFields.filter(([k]) => k === key).map(([, f]) => f);
    const types = [
      ...new Set(
        matches.flatMap((f) => [
          ...(f.type === "strings"
            ? ["array"]
            : f.type === "number"
              ? ["integer", "string"]
              : ["string"]),
          ...(f.nullable ? ["null"] : []),
        ]),
      ),
    ];
    return [
      key,
      {
        type: types.length === 1 ? types[0] : types,
        description: [
          ...new Set(
            matches.map(
              (f) => f.label + (f.enum ? "（" + f.enum.join("、") + "）" : ""),
            ),
          ),
        ].join("、"),
        ...(types.includes("array")
          ? { items: { type: "string" }, maxItems: 200 }
          : {}),
      },
    ];
  }),
);
export const materialFields = {
  ...creationFields,
  draftId: {
    type: "string",
    pattern: "^draft-[1-9][0-9]*-[0-9]+-(book|material)$",
    maxLength: 90,
    description:
      "修订未采用候选时填写当前对话的候选编号。与 draftRevision 一起使用，保持原类型和目标。",
  },
  draftRevision: {
    type: "integer",
    minimum: 1,
    description: "本轮读取的当前候选修订号，初版为 1",
  },
  entity: {
    type: "string",
    enum: ["book", ...materialKinds],
    description: ["book=新作品", ...entities].join("，"),
  },
  targetId: {
    type: ["string", "null"],
    description: "修改时须使用本轮已读资料 id 或分卷 volumeId。创建时省略。",
  },
  fields: {
    type: "object",
    minProperties: 1,
    additionalProperties: false,
    description:
      "按 entity 提交字段。新建作品以 title 为书名。修改正式资料时只传变更项。修订候选会整体替换，须同时提交要保留的候选字段。" +
      materialKinds
        .map((k) => k + " 使用 " + Object.keys(specs[k].fields).join("、"))
        .join("。"),
    properties: { ...creationFields.fields.properties, ...fieldMap },
  },
};
export const referenceFields = {
  entity: {
    type: "string",
    enum: materialKinds,
    description: "只读指定类型的资料",
  },
  offset: {
    type: "integer",
    minimum: 0,
    description: "从上一页返回的 offset 继续",
  },
};
function object(x: unknown): x is Record<string, unknown> {
  return (
    !!x &&
    typeof x === "object" &&
    !Array.isArray(x) &&
    (Object.getPrototypeOf(x) === Object.prototype ||
      Object.getPrototypeOf(x) === null)
  );
}
const text = (x: unknown): x is string =>
  typeof x === "string" && x.length <= 150000 && !x.includes("\0");
const id = (v: unknown): v is string =>
  typeof v === "string" &&
  v.trim() === v &&
  !!v &&
  v.length <= 200 &&
  !/[\r\n\0]/.test(v);
export function validateReferenceArgs(args: unknown) {
  if (
    !object(args) ||
    Object.keys(args).some((k) => !Object.hasOwn(referenceFields, k)) ||
    (args.entity !== undefined &&
      (typeof args.entity !== "string" ||
        !Object.hasOwn(specs, args.entity))) ||
    (args.offset !== undefined &&
      (!Number.isSafeInteger(args.offset) || Number(args.offset) < 0))
  )
    throw Error("资料读取范围无效");
}
const aliases: Record<string, Record<string, number>> = {
  role: {
    protagonist: 0,
    lead: 0,
    main_character: 0,
    男主角: 0,
    女主角: 0,
    supporting: 1,
    supporting_character: 1,
    配角: 1,
    重要配角: 1,
    男配角: 1,
    女配角: 1,
    antagonist: 2,
    villain: 2,
    extra: 3,
  },
  gender: { female: 0, male: 1, other: 2 },
};
function normalize(
  field: MaterialField,
  key: string,
  value: unknown,
): MaterialValue {
  const err = () => Error(field.label + "取值无效");
  if (field.nullable && (value === null || value === "")) return null;
  if (field.type === "strings") {
    if (!Array.isArray(value) || value.length > 200) throw err();
    const encoder = new TextEncoder();
    for (const v of value)
      if (
        !text(v) ||
        v.length > 2000 ||
        encoder.encode(v).length > 2000 ||
        (field.reference && !id(v))
      )
        throw err();
    if (field.reference && new Set(value).size !== value.length) throw err();
    return [...value];
  }
  if (typeof value === "string" && field.enum && field.options) {
    const idx = field.options.indexOf(value.trim());
    if (idx >= 0) value = field.enum[idx];
  }
  if (field.type === "number") {
    if (typeof value === "string") {
      const s = value.trim().toLowerCase();
      value = /^-?\d+$/.test(s) ? Number(s) : aliases[key]?.[s];
    }
    if (
      typeof value !== "number" ||
      !Number.isSafeInteger(value) ||
      value < (field.min ?? -Infinity) ||
      value > (field.max ?? Infinity)
    )
      throw err();
  } else if (
    !text(value) ||
    (field.required && !value.trim()) ||
    (field.reference && !id(value))
  )
    throw err();
  if (field.enum && !field.enum.includes(value)) throw err();
  if ((key === "title" || key === "name") && typeof value === "string") {
    if (/[\r\n]/.test(value)) throw err();
    return value.trim();
  }
  return value;
}
function canonical(entity: MaterialKind, raw: Record<string, unknown>) {
  const values = { ...raw };
  const rename = (a: string, b: string) => {
    if (!Object.hasOwn(values, a)) return;
    if (Object.hasOwn(values, b) && values[a] !== values[b])
      throw Error(a + " 与 " + b + " 内容冲突");
    values[b] = values[a];
    delete values[a];
  };
  const append = (a: string, b: string, label: string) => {
    if (!Object.hasOwn(values, a)) return;
    if (!text(values[a]) || (Object.hasOwn(values, b) && !text(values[b])))
      throw Error(label + "须为文字");
    values[b] = [values[b], label + "：" + values[a]]
      .filter(Boolean)
      .join("\n\n");
    delete values[a];
  };
  if (entity === "character") {
    rename("title", "name");
    if (!Object.hasOwn(values, "background"))
      rename(Object.hasOwn(values, "bio") ? "bio" : "intro", "background");
    append("bio", "background", "人物简介");
    append("intro", "background", "人物简介");
    append("motivation", "background", "动机");
    append("secret", "background", "秘密");
  }
  if (entity === "world_setting") {
    rename("title", "name");
    if (!Object.hasOwn(values, "detail"))
      rename(Object.hasOwn(values, "content") ? "content" : "intro", "detail");
    append("content", "detail", "补充内容");
    append("intro", "detail", "简介");
    if (Object.hasOwn(values, "tags")) {
      const tags = normalize(
        specs.character.fields.tags,
        "tags",
        values.tags,
      ) as string[];
      values.tags = tags.join("、");
      append("tags", "detail", "标签");
    }
  }
  return values;
}
export function parseMaterial(args: unknown) {
  if (
    !object(args) ||
    typeof args.entity !== "string" ||
    !object(args.fields) ||
    Object.keys(args).some((key) => !Object.hasOwn(creationFields, key)) ||
    (Object.hasOwn(args, "reason") && !text(args.reason))
  )
    throw Error("资料候选格式无效");
  const entity = args.entity
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .toLowerCase() as MaterialKind;
  if (!Object.hasOwn(specs, entity)) throw Error("未知创作资料类型");
  const spec = specs[entity],
    values = canonical(entity, args.fields);
  const targetId =
    args.targetId == null || args.targetId === "" ? undefined : args.targetId;
  if (targetId !== undefined && !id(targetId))
    throw Error("修改资料须使用读取到的编号");
  if (
    !Object.keys(values).length ||
    Object.keys(values).some((k) => !Object.hasOwn(spec.fields, k))
  )
    throw Error(spec.label + "候选缺少字段或含不支持的字段");
  const fields: MaterialFields = {};
  for (const [key, f] of Object.entries(spec.fields)) {
    if (Object.hasOwn(values, key))
      fields[key] = normalize(f, key, values[key]);
    else if (!targetId && f.required) throw Error("请填写" + f.label);
  }
  return { entity, fields, ...(targetId ? { targetId } : {}) };
}
export function validateEntityRevision(args: unknown) {
  if (!object(args)) throw Error("候选请求无效");
  const { draftId, draftRevision, ...input } = args;
  if (
    !Object.hasOwn(args, "draftId") ||
    !Object.hasOwn(args, "draftRevision") ||
    typeof draftId !== "string" ||
    draftId.length > 90 ||
    !new RegExp(materialFields.draftId.pattern).test(draftId) ||
    typeof draftRevision !== "number" ||
    !Number.isSafeInteger(draftRevision) ||
    draftRevision < 1 ||
    draftRevision >= Number.MAX_SAFE_INTEGER
  )
    throw Error("请先读取待修改的候选编号和当前修订号");
  if (input.entity === "book") parseCreationDraft(input);
  else parseMaterial(input);
  if ((input.entity === "book") !== draftId.endsWith("-book"))
    throw Error("不能更改原候选类型");
  return { draftId, draftRevision, input };
}
export function validMaterial(d: unknown): d is MaterialDraft {
  if (
    !object(d) ||
    !object(d.fields) ||
    !text(d.title) ||
    !Number.isSafeInteger(d.bookId) ||
    Number(d.bookId) < 1 ||
    Object.keys(d).some(
      (k) =>
        ![
          "entity",
          "fields",
          "title",
          "bookId",
          "targetId",
          "revision",
          "origin",
          "declined",
          "appliedEntityId",
          "basis",
        ].includes(k),
    ) ||
    (d.revision !== undefined &&
      (!Number.isSafeInteger(d.revision) || Number(d.revision) < 1)) ||
    (d.origin !== undefined &&
      (d.origin !== "outline" || d.entity !== "outline" || !d.targetId)) ||
    (d.declined !== undefined && typeof d.declined !== "boolean") ||
    (d.appliedEntityId !== undefined &&
      (!id(d.appliedEntityId) || d.declined)) ||
    !Array.isArray(d.basis) ||
    d.basis.some(
      (b) =>
        !object(b) ||
        !id(b.collection) ||
        !id(b.id) ||
        typeof b.version !== "string" ||
        !b.version,
    )
  )
    return false;
  try {
    const { fields, entity, targetId } = parseMaterial({
      entity: d.entity,
      targetId: d.targetId,
      fields: d.fields,
    });
    const stored = d.fields;
    return (
      entity === d.entity &&
      targetId === d.targetId &&
      (!targetId ||
        d.basis.some(
          (b) => b.id === targetId && b.collection === specs[entity].collection,
        )) &&
      Object.keys(fields).length === Object.keys(stored).length &&
      Object.keys(fields).every(
        (k) => JSON.stringify(fields[k]) === JSON.stringify(stored[k]),
      )
    );
  } catch {
    return false;
  }
}
export function validateMaterials(data: MaterialData | undefined) {
  if (data === undefined) return;
  if (!object(data)) throw Error("创作资料异常");
  for (const key of ["volumes", "folders", "groups"] as const) {
    const list: unknown = data[key];
    if (list === undefined) continue;
    if (!Array.isArray(list)) throw Error("创作资料列表异常");
    const seen = new Set();
    for (const row of list) {
      if (
        !object(row) ||
        !text(row.title) ||
        (key === "volumes" && !text(row.summary)) ||
        (key !== "volumes" && !Number.isSafeInteger(row.id)) ||
        (key === "folders" &&
          (!text(row.content) ||
            !(row.parentId === null || id(row.parentId)))) ||
        (key === "groups" &&
          row.entity !== "character" &&
          row.entity !== "world_setting")
      )
        throw Error("创作资料内容异常");
      const name =
        key === "volumes"
          ? row.title
          : key === "folders"
            ? row.id
            : row.entity + "/" + row.id;
      if (seen.has(name)) throw Error("创作资料重复");
      seen.add(name);
    }
  }
}
