import { proposedSkill } from "./agentSkills.ts";
import {
  parseSkillFiles,
  skillAttachmentLimit,
  type SkillFile,
} from "./skills.ts";
import { styleProfile } from "./styleExamples.ts";
export const skillFileLimit = 800000;
// Only read plain front matter fields. Unknown metadata and executable
// companions are never evaluated, registered as tools or sent as code.
export function skillMarkdown(source: string) {
  if (source.length > skillFileLimit || /[\u0000\ufffd]/.test(source))
    throw Error("技能文件过大或编码异常");
  const lines = source
    .replace(/^\ufeff/, "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  const end = lines.findIndex((line, i) => i > 0 && /^---\s*$/.test(line));
  if (lines[0].trimEnd() !== "---" || end < 2 || end > 256)
    throw Error("请使用带 name 和 description 的 SKILL.md");
  const fields = new Map<string, string>();
  let inMetadata = false;
  for (let i = 1; i < end; i++) {
    const line = lines[i];
    if (/^\s*(?:#|$)/.test(line)) continue;
    const match = /^( *)([\w-]+):\s*(.*)$/.exec(line);
    if (!match) continue;
    const [, indent, key, raw] = match;
    if (!indent) inMetadata = key === "metadata";
    if (
      indent
        ? key !== "display-name" || !inMetadata
        : key !== "name" && key !== "description"
    )
      continue;
    if (fields.has(key)) throw Error("技能元数据重复");
    let value = raw.trim();
    if (/^[|>][-+]?$/.test(value)) {
      const body = [];
      while (i + 1 < end && /^(\s|$)/.test(lines[i + 1]))
        body.push(lines[++i].trim());
      value = body.join(value[0] === ">" ? " " : "\n").trim();
    } else if (value.startsWith('"')) {
      try {
        value = JSON.parse(value);
      } catch {
        throw Error("技能头部引号不匹配");
      }
    } else if (value.startsWith("'")) {
      if (!value.endsWith("'")) throw Error("技能头部引号不匹配");
      value = value.slice(1, -1).replaceAll("''", "'");
    } else if (/^[*!&[{}]/.test(value)) throw Error("技能头部只支持文本");
    fields.set(key, value);
  }
  const name = fields.get("name");
  if (!name || /[\s/\\]/.test(name)) throw Error("技能名无效");
  return proposedSkill(
    fields.get("display-name") || name,
    fields.get("description"),
    lines.slice(end + 1).join("\n"),
  );
}

export function skillInFolder<T extends { relativePath: string }>(rows: T[]) {
  const choices = rows.filter(
    (x) =>
      /^(?:[^/\\]+\/)?SKILL\.md$/i.test(x.relativePath) &&
      !/^\.{1,2}\//.test(x.relativePath),
  );
  const primary = choices.filter((x) => !x.relativePath.includes("/"));
  const list = primary.length ? primary : choices;
  if (list.length !== 1) throw Error("请选择只含一个主 SKILL.md 的技能文件夹");
  return list[0];
}

type Entry = {
  relativePath: string;
  size: number;
  file: { text(): Promise<string> } | null;
};
// Import only the two known data files next to the chosen SKILL.md. Do not
// follow paths from the Markdown or look in another skill in the folder.
export async function readStyleCompanions(rows: Entry[]): Promise<SkillFile[]> {
  const primary = skillInFolder(rows);
  const prefix = primary.relativePath.slice(
    0,
    primary.relativePath.lastIndexOf("/") + 1,
  );
  const files: SkillFile[] = [];
  for (const path of [
    "references/examples.json",
    "references/structure.json",
  ]) {
    const key = (prefix + path).normalize("NFC").toLowerCase();
    const matches = rows.filter(
      (entry) => entry.relativePath.normalize("NFC").toLowerCase() === key,
    );
    if (matches.length > 1)
      throw Error("发现同名文风文件，请只保留一份 " + path);
    if (!matches.length) break;
    const { file, size } = matches[0];
    if (!file || size > skillAttachmentLimit)
      throw Error(path + " 无法读取或超过 2 MB");
    const content = await file.text();
    if (content.includes("\ufffd")) throw Error(path + " 编码异常");
    files.push({ path, content });
  }
  if (!files.length) return [];
  const parsed = parseSkillFiles(files);
  styleProfile(parsed);
  return parsed;
}

// Optional folder import. Paths are only identifiers from the chosen folder,
// never instructions to follow an on-disk path from Markdown.
export async function readSkillPackage(rows: Entry[]): Promise<SkillFile[]> {
  const main = skillInFolder(rows);
  const prefix = main.relativePath.slice(
    0,
    main.relativePath.lastIndexOf("/") + 1,
  );
  const files: SkillFile[] = [];
  let remaining = 20 * 1024 * 1024;
  for (const row of rows) {
    if (!row.relativePath.startsWith(prefix)) continue;
    const path = row.relativePath.slice(prefix.length);
    if (
      !/^(?:references|assets)\/.+\.(?:md|txt|json|csv|yaml|yml)$/.test(path) &&
      !/^scripts\/[^/]+\.(?:js|mjs|cjs)$/.test(path)
    )
      continue;
    if (
      !row.file ||
      !Number.isSafeInteger(row.size) ||
      row.size < 0 ||
      row.size > Math.min(remaining, skillAttachmentLimit)
    )
      throw Error("请检查技能文件和大小限制");
    // Validate each name and duplicates before reading the attachment.
    parseSkillFiles([
      ...files.map(({ path }) => ({ path, content: "" })),
      { path, content: "" },
    ]);
    if (path.includes("\\")) throw Error("技能文件路径异常");
    const content = await row.file.text();
    const size = new TextEncoder().encode(content).length;
    if (
      content.includes("\ufffd") ||
      size > Math.min(remaining, skillAttachmentLimit)
    )
      throw Error("技能文件编码或大小异常");
    remaining -= size;
    files.push({ path, content });
  }
  const parsed = parseSkillFiles(files);
  if (parsed.some((f) => f.path === "references/examples.json"))
    styleProfile(parsed);
  return parsed;
}
