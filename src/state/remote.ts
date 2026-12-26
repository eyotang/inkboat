import { cliTarget } from "../core/cliModels";
import { createProviderCatalog } from "./providerCatalog";
import { savePreferences, type ModelEdit } from "./modelPreference";
import { imageListUrl, remoteImageTarget } from "../core/imageModels";
import { cleanup, signal } from "nsh";
import {
  DeclinedRequest,
  remoteTarget,
  remoteListTarget,
  validApiKey,
  type Authorization,
} from "../core/providers";

type Review = {
  cli: boolean;
  study?: string;
  waiting: () => number;
  present: () => void;
  code: string;
  body: string;
  url: string;
  provider: string;
  saved: boolean;
  temporary: boolean;
  listing: boolean;
  canRemember: boolean;
  cancel: () => void;
  send: (key: string, remember: boolean) => void;
};
export function createRemote(
  credentials?: import("../persistence/ports").StoragePort,
  warn: (message: string) => void = () => {},
) {
  const catalog = createProviderCatalog(credentials);
  const pending = signal<Review | null>(null);
  const queue: Review[] = [];
  const waiting = signal(0);
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Unmount the previous masked field and its keyboard handlers before
  // presenting another book. Never carry the typed token into the next form.
  function advance() {
    if (timer !== undefined || pending() || !queue.length) return;
    timer = setTimeout(() => {
      timer = undefined;
      const next = queue.shift();
      waiting.set(queue.length);
      next?.present();
    }, 0);
  }
  function dismiss(code?: string) {
    for (const review of [...queue])
      if (!code || review.code === code) review.cancel();
    const current = pending();
    if (current && (!code || current.code === code)) current.cancel();
  }
  const remembered = signal<string[]>([]);
  const keys = new Map<string, string>();
  const saved = new Map<string, string>();

  // A batch approval is local to this window. Never serialize a credential
  // into the task, a checkpoint, or the provider request.
  const approvals = new WeakMap<object, { code: string; source?: string; token?: string; remaining: number }>();
  function studySource(code: string) {
    remembered();
    return saved.has(code) ? code : catalog.sources().get(code);
  }
  function canApproveStudy(code: string) {
    if (cliTarget(code)) return true;
    const source = studySource(code);
    return !!source && saved.has(source);
  }
  function approveStudy(code: string, count: number) {
    if (!Number.isSafeInteger(count) || count < 1) return;
    const approval = {};
    if (cliTarget(code)) {
      approvals.set(approval, { code, remaining: count });
    } else {
      const source = studySource(code);
      const token = source && saved.get(source);
      if (!source || !token) return;
      approvals.set(approval, { code, source, token, remaining: count });
    }
    return approval;
  }
  function tokenFor(code: string) {
    const source = catalog.sources().get(code);
    return keys.get(code) ?? (source ? saved.get(source) : undefined);
  }
  function reset() {
    dismiss();
    clearTimeout(timer);
    timer = undefined;
    keys.clear();
    saved.clear();
    remembered.set([]);
  }
  cleanup(reset);
  async function restore() {
    if (!credentials?.keys) return;
    try {
      for (const code of await credentials.keys()) {
        if (!remoteTarget(code)) continue;
        const token = await credentials.getItem(code);
        if (token && remember(code, token)) saved.set(code, token);
      }
      await catalog.load();
    } catch {
      warn("读取模型密钥失败，请检查配置数据库");
    }
  }
  async function clear() {
    reset();
    try {
      await catalog.remove();
      if (!credentials?.keys) return;
      for (const code of await credentials.keys())
        if (remoteTarget(code)) await credentials.removeItem(code);
    } catch {
      warn("未能清除全部模型密钥，请重试");
    }
  }
  // Only keys explicitly saved in model settings may be reused. A temporary
  // authorization from the send dialog must never become a provider default.
  function connectionKey(code: string, allowShared: boolean) {
    const provider = remoteListTarget(code)?.provider;
    if (!provider) return;
    if (saved.has(code)) return saved.get(code);
    if (!allowShared) return;
    const candidates = new Set<string>();
    for (const [id, token] of saved)
      if (remoteTarget(id)?.provider === provider) candidates.add(token);
    return candidates.size === 1 ? [...candidates][0] : undefined;
  }
  function hasSavedProvider(code: string) {
    const provider = remoteListTarget(code)?.provider;
    return !!provider && [...saved.keys()].some((id) => remoteTarget(id)?.provider === provider);
  }
  function prepareKeys(codes: string[], token: string): ModelEdit[] {
    const provider = remoteTarget(codes[0])?.provider;
    if (!provider || !validApiKey(token) ||
        codes.some((code) => remoteTarget(code)?.provider !== provider))
      throw Error("请核对供应商与密钥");
    return codes.map((code) => ({
      store: credentials ?? null,
      key: code,
      before: saved.get(code) ?? null,
      next: token,
      busy() {},
      lock() { warn("密钥保存未确认，请重启核对"); },
      commit() {
        saved.set(code, token);
        remember(code, token);
      },
    }));
  }
  async function saveKey(code: string, value: string) {
    const token = value.trim();
    if (!remoteTarget(code) || code.trim() !== code || !validApiKey(token))
      throw Error("模型密钥无效");
    await credentials?.setItem(code, token);
    saved.set(code, token);
    remember(code, token);
  }
  function remember(code: string, apiKey: string) {
    const token = apiKey.trim();
    if (!remoteTarget(code) || code.trim() !== code || !validApiKey(token))
      return false;
    dismiss(code);
    keys.set(code, token);
    remembered.set([...keys.keys()]);
    return true;
  }
  async function forget(code: string) {
    await credentials?.removeItem(code);
    await catalog.remove(code);
    dismiss(code);
    saved.delete(code);
    keys.delete(code);
    remembered.set([...keys.keys()]);
  }
  const authorize: Authorization = (
    code,
    body,
    abort,
    endpoint,
    temporaryKey,
    study,
  ) => {
    const target =
      endpoint === "models"
        ? remoteListTarget(code)
        : endpoint
          ? remoteImageTarget(code)
          : cliTarget(code) ?? remoteTarget(code);
    const temp = temporaryKey?.trim();
    if (temp && !validApiKey(temp))
      return Promise.reject(new DeclinedRequest());
    const occupied = !!pending() || !!queue.length || timer !== undefined;
    if (!target || (occupied && !study) || abort?.aborted)
      return Promise.reject(new DeclinedRequest());
    if (study?.approval) {
      const grant = approvals.get(study.approval);
      if (endpoint || temp || !grant || grant.code !== code || grant.remaining < 1 ||
          (grant.source
            ? grant.source !== studySource(code) || saved.get(grant.source) !== grant.token
            : !cliTarget(code)))
        return Promise.reject(new DeclinedRequest());
      try {
        study.verify();
        grant.remaining--;
        if (!grant.remaining) approvals.delete(study.approval);
        return Promise.resolve(grant.token ?? "");
      } catch {
        return Promise.reject(new DeclinedRequest());
      }
    }
    return new Promise<string>((resolve, reject) => {
      let settled = false;
      function finish() {
        settled = true;
        abort?.removeEventListener("abort", cancel);
        if (pending() === review) pending.set(null);
        const index = queue.indexOf(review);
        if (index >= 0) {
          queue.splice(index, 1);
          waiting.set(queue.length);
        }
        advance();
      }
      function cancel() {
        if (settled) return;
        finish();
        reject(new DeclinedRequest());
      }
      function valid() {
        if (settled) return false;
        try {
          abort?.throwIfAborted();
          study?.verify();
          return true;
        } catch {
          cancel();
          return false;
        }
      }
      const review: Review = {
        cli: !!cliTarget(code),
        study: study?.label,
        waiting,
        present() {
          if (!valid()) return;
          review.saved = !temp && !!tokenFor(code);
          pending.set(review);
        },
        code,
        body,
        url: endpoint === "imageModels" ? imageListUrl(code) : target.url,
        provider: target.provider.name,
        saved: false,
        temporary: !!temp,
        listing: endpoint === "models" || endpoint === "imageModels",
        canRemember: !!remoteTarget(code) && !code.endsWith("] model-list"),
        cancel,
        send(key, remember) {
          if (pending() !== review || !valid()) return;
          if (review.cli) {
            finish();
            resolve("");
            return;
          }
          const token = key.trim() || temp || tokenFor(code);
          if (!validApiKey(token)) return;
          if (remember && review.canRemember) keys.set(code, token);
          else if (!temp) {
            const original = saved.get(code);
            if (original) keys.set(code, original);
            else keys.delete(code);
          }
          remembered.set([...keys.keys()]);
          finish();
          resolve(token);
        },
      };
      abort?.addEventListener("abort", cancel, { once: true });
      if (occupied) {
        queue.push(review);
        waiting.set(queue.length);
      } else review.present();
    });
  };
  // Only model management receives this gate. Generation still uses authorize.
  const diagnostic: Authorization = async (
    code,
    _,
    abort,
    endpoint,
    temporaryKey,
    study,
  ) => {
    abort?.throwIfAborted();
    const target =
      endpoint === "models"
        ? remoteListTarget(code)
        : endpoint === "imageModels"
          ? remoteImageTarget(code)
          : !endpoint
            ? remoteTarget(code)
            : undefined;
    const token = temporaryKey?.trim() || tokenFor(code);
    if (!target || study || !validApiKey(token)) throw new DeclinedRequest();
    return token;
  };
  return {
    pending,
    remembered,
    restore,
    saveKey,
    catalog,
    async refreshCatalog(code: string, ids: string[], token: string) {
      if (saved.get(code) !== token) return false;
      const edit = catalog.edit(code, ids);
      if (!credentials) { edit.commit(); return true; }
      return !(await savePreferences(credentials, [edit]));
    },
    canApproveStudy,
    approveStudy,
    connectionKey,
    hasSavedProvider,
    prepareKeys,
    remember,
    forget,
    clear,
    authorize,
    diagnostic,
  };
}
