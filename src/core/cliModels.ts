export const cliNames = {
  codexcli: "Codex CLI",
  claudecli: "Claude Code",
  cursorcli: "Cursor CLI",
} as const;
export type CliId = keyof typeof cliNames;
export type CliBridge = {
  open(provider: string, model: string, prompt: string): Promise<number>;
  read(id: number): Promise<string>;
  stop(id: number): void;
};
export type CliGroup = {
  provider: CliId;
  status: "ready" | "missing" | "unavailable";
  models: string[];
};
export type CliRun = (prompt: string, signal?: AbortSignal) => Promise<string>;

export function cliTarget(code?: string) {
  const match =
    /^\[远程:(codexcli|claudecli|cursorcli)\] ([A-Za-z0-9][A-Za-z0-9_.:/-]{0,119})$/.exec(
      code?.trim() ?? "",
    );
  if (!match || /cloud|:\/\//i.test(match[2])) return;
  const id = match[1] as CliId;
  return {
    provider: { id, name: cliNames[id] },
    url: cliNames[id] + " · 使用本机登录账号",
    model: match[2],
  };
}
export const cliCode = (provider: CliId, model: string) =>
  "[远程:" + provider + "] " + model;

export function cliGroups(data: unknown): CliGroup[] {
  if (!Array.isArray(data)) throw Error("无法读取 CLI 列表");
  return (Object.keys(cliNames) as CliId[]).map((provider) => {
    const item = data.find((x) => x?.provider === provider);
    if (!item || !["ready", "missing", "unavailable"].includes(item.status))
      throw Error("无法读取 CLI 状态");
    const models = new Set<string>();
    if (item.status !== "missing" && Array.isArray(item.models))
      for (const id of item.models.slice(0, 512))
        if (
          typeof id === "string" &&
          cliTarget(cliCode(provider, id))?.model === id
        )
          models.add(id);
    return { provider, status: item.status, models: [...models] };
  });
}

export async function cliRequest(
  bridge: CliBridge,
  signal: AbortSignal,
  code = "",
  prompt = "",
) {
  const target = cliTarget(code);
  if (code && !target) throw Error("无效的 CLI 模型");
  signal.throwIfAborted();
  const id = await bridge.open(
    target?.provider.id ?? "",
    target?.model ?? "",
    prompt,
  );
  const cancel = () => bridge.stop(id);
  signal.addEventListener("abort", cancel, { once: true });
  try {
    signal.throwIfAborted();
    const result = JSON.parse(await bridge.read(id));
    signal.throwIfAborted();
    if (!target) return result;
    if (result.provider === target.provider.id && result.status === "timeout")
      throw Error(target.provider.name + " 等待超过 5 分钟，请检查连接后重试");
    if (
      result.provider !== target.provider.id ||
      result.status !== "ok" ||
      typeof result.text !== "string" ||
      !result.text.trim()
    )
      throw Error("CLI 调用失败，请检查登录状态和模型权限");
    return result.text;
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
  }
}
