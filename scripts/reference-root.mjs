import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";

const source = process.env.INKBOAT_REFERENCE_ROOT;
if (!source) throw Error("请设置 INKBOAT_REFERENCE_ROOT 指向兼容性测试源码目录");
export const referenceRoot = resolve(source);
export const referenceUrl = pathToFileURL(join(referenceRoot, "/"));
