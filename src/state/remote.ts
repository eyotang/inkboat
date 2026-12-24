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
    } catch {
      warn("读取模型密钥失败，请检查配置数据库");
    }
  }
  async function clear() {
    reset();
    if (!credentials?.keys) return;
    try {
      for (const code of await credentials.keys())
        if (remoteTarget(code)) await credentials.removeItem(code);
    } catch {
      warn("未能清除全部模型密钥，请重试");
    }
  }
  async function saveKey(code: string, value: string) {
    const token = value.trim();
    if (!remoteTarget(code) || code.trim() !== code || !validApiKey(token))
      throw Error("模型密钥无效");
    await credentials?.setItem(code, token);
    if (credentials) saved.set(code, token);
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
          : remoteTarget(code);
    const temp = temporaryKey?.trim();
    if (temp && !validApiKey(temp))
      return Promise.reject(new DeclinedRequest());
    const occupied = !!pending() || !!queue.length || timer !== undefined;
    if (!target || (occupied && !study) || abort?.aborted)
      return Promise.reject(new DeclinedRequest());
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
        study: study?.label,
        waiting,
        present() {
          if (!valid()) return;
          review.saved = !temp && keys.has(code);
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
          const token = key.trim() || temp || keys.get(code);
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
    const token = temporaryKey?.trim() || keys.get(code);
    if (!target || study || !validApiKey(token)) throw new DeclinedRequest();
    return token;
  };
  return {
    pending,
    remembered,
    restore,
    saveKey,
    remember,
    forget,
    clear,
    authorize,
    diagnostic,
  };
}
