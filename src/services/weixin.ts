// Protocol fields mirror the reference implementation 819f83e src-tauri/src/weixin_bot.rs.
import {
  directMessages,
  ExpiredLogin,
  type WeixinChannel,
} from "../core/weixinChannel.ts";
import { bundledVersion } from "../core/release.ts";
const host = "ilinkai.weixin.qq.com";
const origin = "https://" + host;
const base = origin + "/ilink/bot/";
const info = {
  channel_version: "2.4.10",
  bot_agent: "InkBoat/" + bundledVersion,
};
const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";
const sameHost = (raw: unknown) =>
  raw === undefined ||
  raw === null ||
  raw === "" ||
  [origin, host].includes(text(raw).replace(/\/$/, ""));
function nonce() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

// Preserve 64-bit IDs before the JS number parser rounds them. The second
// alternative skips complete JSON strings, including escaped message text.
function parseMessages(source: string) {
  const quoted = source.replace(
    /"message_id"\s*:\s*(-?[1-9]\d{15,})(?=\s*[,}])|"(?:[^"\\]|\\.)*"/g,
    (part, id) => (id === undefined ? part : '"message_id":"' + id + '"'),
  );
  return JSON.parse(quoted);
}

export function createWeixinClient(
  request: typeof fetch = fetch,
): WeixinChannel {
  async function call(
    path: string,
    signal: AbortSignal,
    payload?: object,
    token?: string,
  ) {
    const headers: Record<string, string> = {
      "iLink-App-Id": "bot",
      "iLink-App-ClientVersion": String((2 << 16) | (4 << 8) | 10),
    };
    if (payload) {
      headers["Content-Type"] = "application/json";
      headers.AuthorizationType = "ilink_bot_token";
      headers["X-WECHAT-UIN"] = btoa(String(nonce()));
    }
    if (token) headers.Authorization = "Bearer " + token;
    const res = await request(base + path, {
      method: payload ? "POST" : "GET",
      redirect: "error",
      headers,
      signal,
      body: payload ? JSON.stringify(payload) : undefined,
    });
    if (!res.ok) throw Error();
    const raw = await res.text();
    const result: Record<string, unknown> =
      path === "getupdates"
        ? parseMessages(raw)
        : path === "sendmessage" && !raw.trim()
          ? {}
          : JSON.parse(raw);
    if (!result || Array.isArray(result) || typeof result !== "object")
      throw Error();
    for (const code of [result.ret, result.errcode]) {
      if (code === -14) throw new ExpiredLogin();
      if (code != null && code !== 0) throw Error();
    }
    signal.throwIfAborted();
    return result;
  }
  return {
    async start(signal) {
      const response = await call("get_bot_qrcode?bot_type=3", signal, {
        local_token_list: [],
      });
      const ticket = text(response.qrcode),
        content = text(response.qrcode_img_content);
      if (!ticket || !/^[!-~]{1,512}$/.test(content) || ticket.length > 2048)
        throw Error();
      return { ticket, content };
    },
    async poll(ticket, code, signal) {
      const path =
        "get_qrcode_status?qrcode=" +
        encodeURIComponent(ticket) +
        (code ? "&verify_code=" + encodeURIComponent(code) : "");
      const result = await call(path, signal);
      if (!sameHost(result.baseurl) || !sameHost(result.redirect_host))
        return { status: "unsupported" };
      switch (result.status) {
        case "confirmed": {
          const user = text(result.ilink_user_id),
            token = text(result.bot_token);
          if (!user || !/^[!-~]{1,4096}$/.test(token)) throw Error();
          return { status: "confirmed", binding: { user, token } };
        }
        case "need_verifycode":
          return { status: "need_verifycode" };
        case "scaned":
        case "scaned_but_redirect":
          return { status: "scaned" };
        case "expired":
        case "verify_code_blocked":
        case "binded_redirect":
          return { status: "expired" };
        case "wait":
          return { status: "wait" };
        default:
          throw Error();
      }
    },
    async receive(binding, cursor, signal) {
      const response = await call(
        "getupdates",
        signal,
        { get_updates_buf: cursor, base_info: info },
        binding.token,
      );
      return {
        cursor: text(response.get_updates_buf) || cursor,
        items: directMessages(response.msgs, binding.user),
      };
    },
    async reply(binding, context, content, signal) {
      if (!context || !content.trim() || Array.from(content).length > 2000)
        throw Error();
      await call(
        "sendmessage",
        signal,
        {
          msg: {
            from_user_id: "",
            to_user_id: binding.user,
            client_id: "ib-" + Date.now() + "-" + nonce(),
            message_type: 2,
            message_state: 2,
            context_token: context,
            item_list: [{ type: 1, text_item: { text: content } }],
          },
          base_info: info,
        },
        binding.token,
      );
    },
  };
}
