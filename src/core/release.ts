// scripts/package-macos.sh checks this against CFBundleShortVersionString.
export const bundledVersion = "1.0.14";
export const projectUrl = "https://github.com/eyotang/inkboat";
export const releaseUrl = "https://api.github.com/repos/eyotang/inkboat/releases/latest";
function version(text: string) {
  const match =
    /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(
      text,
    );
  if (!match || match[4]?.split(".").some((v) => /^0\d+$/.test(v)))
    throw Error();
  return match;
}
export function readRelease(raw: string, base: string) {
  if (raw.length > 65536) throw Error();
  const input = JSON.parse(raw);
  if (typeof input?.version !== "string" || input.version.length > 100)
    throw Error();
  const target = version(input.version),
    local = version(base);
  let delta = 0;
  for (let n = 1; n <= 3 && !delta; n++)
    delta =
      target[n].length - local[n].length ||
      (target[n] === local[n] ? 0 : target[n] < local[n] ? -1 : 1);
  if (!delta && target[4]) delta = -1;
  const notes = input.body ?? input.notes ?? input.rawJson?.notes ?? "";
  const date = input.date ?? input.pub_date ?? input.rawJson?.pub_date ?? "";
  if (typeof notes !== "string" || typeof date !== "string") throw Error();
  return {
    version: input.version as string,
    delta,
    notes: notes as string,
    date: date as string,
  };
}
export function compareRelease(raw: string) {
  try {
    const { version, delta, notes, date } = readRelease(raw, bundledVersion);
    return [
      delta > 0
        ? "清单版本较新"
        : delta < 0
          ? "清单版本较旧"
          : "与本机版本相同",
      version,
      date,
      notes,
    ]
      .filter(Boolean)
      .join("\n");
  } catch {
    return "清单无效，请粘贴含 version 的 JSON（最多 65536 字符）";
  }
}
