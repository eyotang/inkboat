import {
  defaultSpeech,
  providerIds,
  speechError,
  speechProviders,
  type SpeechProfile,
} from "./speech.ts";

export type Preset = {
  id: string;
  name: string;
  profile: SpeechProfile;
  updatedAt?: number;
};
export type SpeechBank = {
  profiles: Preset[];
  activeId: string;
  enabled: boolean;
};
export type SpeechTransfer = SpeechBank & {
  skipped?: number;
  requested?: boolean;
};
type Row = Record<string, any>;
export function preset(row: Row): Preset | undefined {
  if (
    !row ||
    !providerIds.includes(row.provider) ||
    typeof row.id !== "string" ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(row.id)
  )
    return;
  const { provider, model, voice, format, timeoutSeconds } =
    row as SpeechProfile;
  if (typeof model !== "string" || typeof voice !== "string") return;
  if (
    /^speech-(openai|aliyun|xfyun|tencent)$/.test(row.id) &&
    row.id !== "speech-" + provider
  )
    return;
  const profile: SpeechProfile = {
    ...(row.region !== undefined ? { region: row.region } : {}),
    provider,
    model: speechProviders[provider].model ? model : "",
    voice,
    format,
    timeoutSeconds,
  };
  if (speechError(profile)) return;
  const name =
    (typeof row.name === "string" && row.name.trim().slice(0, 80)) ||
    speechProviders[provider].label;
  return {
    id: row.id,
    name,
    profile,
    updatedAt:
      Number.isSafeInteger(row.updatedAt) && row.updatedAt > 0
        ? row.updatedAt
        : 0,
  };
}

export function mergePresets(local: Preset[], incoming: Preset[]) {
  const rows = local.slice(),
    ids = new Set(rows.map((r) => r.id)),
    names = new Set(rows.map((r) => r.name));
  for (const row of incoming) {
    if (ids.has(row.id)) continue;
    ids.add(row.id);
    let name = row.name,
      n = 2;
    while (names.has(name)) {
      const suffix = " (" + n++ + ")";
      name = row.name.slice(0, 80 - suffix.length) + suffix;
    }
    rows.push({ ...row, name });
    names.add(name);
  }
  return rows;
}
export function storedBank(row: Row): SpeechBank {
  // Older InkBoat installations used bare provider names and numbered suffixes.
  const idOf = (id: unknown) =>
    row?.speechVersion !== 1 &&
    typeof id === "string" &&
    /^(openai|aliyun|xfyun|tencent)(-\d+)?$/.test(id)
      ? "speech-" + id
      : id;
  const profiles = mergePresets(
    [],
    Array.isArray(row?.profiles)
      ? row.profiles.flatMap((v: Row) => {
          if (!v || !providerIds.includes(v.provider)) return [];
          const item = preset({ ...v, id: idOf(v.id ?? v.provider) });
          return item ? [item] : [];
        })
      : [],
  );
  const active = profiles.find((p) => p.id === idOf(row?.activeId));
  return {
    profiles,
    activeId:
      active?.id ??
      profiles.find((p) => p.profile.provider === row?.provider)?.id ??
      profiles[0]?.id ??
      "",
    enabled: !!active && row?.enabled === true,
  };
}
export function serializeBank(bank: SpeechBank) {
  return {
    speechVersion: 1,
    enabled: bank.enabled,
    activeId: bank.activeId,
    profiles: bank.profiles.map(({ id, name, updatedAt, profile }) => ({
      id,
      name,
      updatedAt,
      ...profile,
    })),
  };
}
export const initialPreset = (): Preset => ({
  id: "speech-tencent",
  name: speechProviders.tencent.label,
  profile: defaultSpeech("tencent"),
});
