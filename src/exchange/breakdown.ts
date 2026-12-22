import { pack, unpack } from "./archive.ts";
import {
  studyFile,
  readStudyTable,
  projectRows,
  encodeStudies,
} from "./studyArchive.ts";
import type { book } from "../core/library.ts";
export { studyHash } from "./studyArchive.ts";
export function readProjects(
  bytes: Uint8Array,
  warn?: (message: string) => void,
) {
  const raw = unpack(bytes).files[studyFile];
  if (!raw) throw Error("未找到砚舟拆书项目");
  return readStudyTable(raw, warn);
}
export function projectZip(b: ReturnType<typeof book>) {
  const files = { [studyFile]: encodeStudies(projectRows(b)) };
  return pack({
    files,
    meta: {},
    lib: { groups: [], books: [], volumes: [], chapters: [] },
    w: { chapters: [], versions: [], settings: [] },
    settings: {},
    fonts: [],
  });
}
