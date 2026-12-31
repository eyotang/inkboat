import {
  initialPreset,
  mergePresets,
  serializeBank,
  storedBank,
  type Preset,
  type SpeechBank,
} from "../core/speechPresets";
import { cleanup, signal } from "nsh";
import {
  audioControls,
  audioDefaults,
  defaultSpeech,
  speechProviders,
  speechError,
  validSecrets,
  type SpeechSecrets,
  type SpeechReviewState,
  type SpeechAudio,
  type SpeechProvider,
  type SpeechProfile,
  type Synthesize,
} from "../core/speech";
import type { Desktop } from "../persistence/ports";
export function createCloudSpeech(
  disk: Desktop,
  synthesize: Synthesize | undefined,
  interrupt: () => void,
) {
  const enabled = signal(false),
    pending = signal<SpeechReviewState | null>(null);
  const profile = signal(defaultSpeech("tencent")),
    settings = signal({ ...audioDefaults });
  const cache = new Map<string, SpeechAudio>(),
    keys = new Map<string, SpeechSecrets>();
  const count = signal(0),
    bytes = signal(0),
    remembered = signal(false),
    loading = signal(false),
    notice = signal("");
  let changed = false,
    write = Promise.resolve();
  const saved = signal<Preset[]>([]);
  const drafts = new Map<string, Preset>();
  const choice = new Map<SpeechProvider, string>();
  const activeId = signal<string>("speech-tencent"),
    name = signal<string>(speechProviders.tencent.label);
  // Never include credentials in saved profiles or cached audio identifiers.
  const entered = signal<SpeechSecrets>({});
  const authenticated = () =>
    (remembered() && keys.has(activeId())) ||
    validSecrets(profile().provider, entered());
  const current = (): Preset => ({
    id: activeId(),
    name: name(),
    profile: profile(),
  });
  function apply(entry: Preset) {
    profile.set(entry.profile);
    activeId.set(entry.id);
    name.set(entry.name);
    choice.set(entry.profile.provider, entry.id);
    entered.set({});
    notice.set("");
  }
  const storageKey = "listening.voices.v1";
  const available = () => !!(disk.playSpeech && synthesize);
  const ready = disk.storage
    .getItem(storageKey)
    .then((raw) => {
      if (!raw || changed) return;
      const value = JSON.parse(raw);
      settings.set(audioControls(raw));
      install(storedBank(value));
    })
    .catch(() => notice.set("语音设置读取失败，已用默认值"));
  // Choosing a preset only loads a draft. Save commits the selection.
  const committedId = signal("");
  function activeLabel() {
    const selected = saved().find((item) => item.id === committedId());
    if (!selected) return "填写后保存，即可用于听书。";
    const draft = saved().find((item) => item.id === activeId());
    const dirty =
      !draft ||
      draft.name !== name() ||
      Object.entries(profile()).some(
        ([k, v]) => draft.profile[k as keyof SpeechProfile] !== v,
      );
    return "当前使用：" + selected.name + (dirty ? " · 有未保存的修改" : "");
  }
  function snapshot(): SpeechBank {
    const profiles = saved();
    const selected = profiles.find((p) => p.id === committedId());
    return {
      profiles,
      activeId: selected?.id ?? "",
      enabled: enabled() && !!selected,
    };
  }
  function install(bank: SpeechBank) {
    const selected = bank.profiles.find((item) => item.id === bank.activeId);
    committedId.set(selected?.id ?? "");
    saved.set(bank.profiles);
    choice.clear();
    for (const item of bank.profiles)
      if (!choice.has(item.profile.provider))
        choice.set(item.profile.provider, item.id);
    apply(selected ?? bank.profiles[0] ?? initialPreset());
    enabled.set(bank.enabled && !!selected);
  }
  function restore(
    bank: SpeechBank,
    replace: boolean,
    audio?: typeof audioDefaults,
  ) {
    interrupt();
    stop();
    keys.clear();
    drafts.clear();
    clearCache();
    remembered.set(false);
    const profiles = mergePresets(replace ? [] : saved(), bank.profiles);
    install({ ...bank, profiles });
    if (audio) settings.set(audioControls(JSON.stringify(audio)));
    return persist();
  }
  function persist() {
    changed = true;
    const raw = JSON.stringify({
      ...settings(),
      provider: profile().provider,
      ...serializeBank(snapshot()),
    });
    const result = write.then(() => disk.storage.setItem(storageKey, raw));
    write = result.catch(() => notice.set("未能保存语音设置"));
    return result;
  }
  function clearCache() {
    cache.clear();
    count.set(0);
    bytes.set(0);
  }
  function configure(change: Partial<typeof audioDefaults>) {
    settings.set(audioControls(JSON.stringify({ ...settings(), ...change })));
    if (!settings().cache) clearCache();
    return persist();
  }
  function enable(value: boolean) {
    if (enabled() === value) return;
    interrupt();
    enabled.set(value);
    notice.set("");
    if (saved().length) persist();
  }
  function swap(preset: Preset) {
    changed = true;
    interrupt();
    drafts.set(activeId(), current());
    apply(preset);
  }
  function choose(provider: SpeechProvider) {
    if (provider === profile().provider) return;
    const id = choice.get(provider) ?? "speech-" + provider;
    swap(
      drafts.get(id) ??
        saved().find((r) => r.id === id) ?? {
          id,
          name: speechProviders[provider].label,
          profile: defaultSpeech(provider),
        },
    );
  }
  function selectPreset(id: string) {
    const preset = drafts.get(id) ?? saved().find((r) => r.id === id);
    if (preset && id !== activeId()) swap(preset);
  }
  function addPreset() {
    const provider = profile().provider;
    let number = 2;
    const label = speechProviders[provider].label;
    const names = new Set(
      [...saved(), ...drafts.values(), current()].map((item) => item.name),
    );
    while (names.has(label + " " + number)) number++;
    swap({
      id: "speech-" + crypto.randomUUID(),
      name: label + " " + number,
      profile: defaultSpeech(provider),
    });
  }
  function rename(value: string) {
    changed = true;
    name.set(value.slice(0, 80));
    notice.set("");
  }
  function change(
    values: Partial<
      Pick<
        SpeechProfile,
        "model" | "voice" | "format" | "timeoutSeconds" | "region"
      >
    >,
  ) {
    changed = true;
    interrupt();
    profile.set({ ...profile(), ...values });
    notice.set("");
  }
  function setRegion(singapore: boolean) {
    if (profile().provider !== "aliyun" || !!profile().region === singapore)
      return;
    keys.delete(activeId());
    entered.set({});
    clearCache();
    change({ region: singapore ? "singapore" : undefined });
  }
  function save() {
    const issue = speechError(profile());
    if (issue) {
      notice.set(issue);
      return;
    }
    const label = name().trim();
    if (!label) {
      notice.set("请填写配置名称");
      return;
    }
    if (saved().some((item) => item.id !== activeId() && item.name === label)) {
      notice.set("请使用不同的配置名称");
      return;
    }
    name.set(label);
    const next = current();
    next.updatedAt = Math.max(
      Date.now(),
      (saved().find((r) => r.id === next.id)?.updatedAt ?? 0) + 1,
    );
    committedId.set(next.id);
    saved.set([...saved().filter((item) => item.id !== next.id), next]);
    drafts.delete(next.id);
    choice.set(profile().provider, next.id);
    persist();
    notice.set("已保存语音配置，密钥不会写入设备");
  }
  function forget() {
    interrupt();
    keys.clear();
    entered.set({});
    remembered.set(false);
    clearCache();
    notice.set("已忘记本次语音密钥并清空缓存");
  }
  let active: AbortController | undefined;
  const capacity = 32 * 1024 * 1024;
  function store(key: string, audio: SpeechAudio) {
    if (cache.has(key) || !settings().cache || audio.bytes.length > capacity)
      return;
    let size = bytes();
    for (const [id, value] of cache) {
      if (size + audio.bytes.length <= capacity) break;
      size -= value.bytes.length;
      cache.delete(id);
    }
    cache.set(key, audio);
    count.set(cache.size);
    bytes.set(size + audio.bytes.length);
  }
  function stop() {
    active?.abort();
    active = undefined;
    loading.set(false);
    pending()?.cancel();
  }
  // Only the reviewed sentences may be synthesized, once and in order.
  // Cache hits are captured before review and never resubmitted on eviction.
  async function prepare(lines: string[], sample = false) {
    const p = { ...profile() };
    if (
      !synthesize ||
      !disk.playSpeech ||
      !enabled() ||
      speechError(p) ||
      !lines.length ||
      active
    )
      throw Error();
    const run = new AbortController();
    active = run;
    const profileId = activeId();
    const id = profileId + "\n" + JSON.stringify(p) + "\n";
    const planned = lines.map((text) => ({
      text,
      clip: sample ? undefined : cache.get(id + text),
    }));
    const missing = planned.filter((row) => !row.clip).map((row) => row.text);
    const auth = missing.length
      ? await new Promise<SpeechSecrets | undefined>((resolve) => {
          const review: SpeechReviewState = {
            profile: p,
            lines: missing,
            sample,
            saved: keys.has(profileId),
            entered: entered(),
            cancel() {
              if (pending() !== review) return;
              pending.set(null);
              resolve(undefined);
            },
            send(values, remember) {
              if (pending() !== review || active !== run || !enabled()) return;
              const provided = Object.values(values).some(Boolean)
                ? values
                : keys.get(profileId);
              if (!provided || !validSecrets(p.provider, provided)) return;
              if (remember) keys.set(profileId, provided);
              else keys.delete(profileId);
              entered.set({});
              remembered.set(keys.size > 0);
              pending.set(null);
              resolve(provided);
            },
          };
          pending.set(review);
        })
      : {};
    if (!auth || active !== run) return;
    let cursor = 0;
    return async (text: string) => {
      const next = planned[cursor++];
      if (active !== run || !next || next.text !== text) throw Error();
      let audio = next.clip;
      if (!audio) {
        loading.set(true);
        try {
          audio = await synthesize(p, text, auth, run.signal);
          if (active !== run || run.signal.aborted) throw Error();
        } finally {
          if (active === run) loading.set(false);
        }
      }
      const player = disk.playSpeech!(
        audio,
        settings().speed,
        settings().volume,
      );
      if (player.released) {
        const warn = () => disk.audioWarning?.("朗读播放器释放未确认，请保存草稿后重启砚舟");
        void player.done.then(() => { if (!player.released?.()) warn(); }, warn);
      }
      if (!sample) {
        const key = id + text;
        if (!next.clip) store(key, audio);
        // A decoder failure must not leave an unplayable entry on retry.
        function invalidate() {
          if (active !== run || cache.get(key) !== audio) return;
          cache.delete(key);
          count.set(cache.size);
          bytes.set(bytes() - audio!.bytes.length);
        }
        void player.done.then((ok) => {
          if (!ok) invalidate();
        }, invalidate);
      }
      return player;
    };
  }
  cleanup(() => {
    stop();
    keys.clear();
    cache.clear();
  });
  return {
    enabled,
    pending,
    profile,
    name,
    rename,
    saved,
    selectPreset,
    addPreset,
    activeId,
    activeLabel,
    authenticated,
    entered,
    ready,
    snapshot,
    restore,
    drain: () => write,
    settings,
    notice,
    remembered,
    loading,
    count,
    bytes,
    clearCache,
    configure,
    enable,
    choose,
    change,
    setRegion,
    save,
    forget,
    available,
    prepare,
    stop,
  };
}
