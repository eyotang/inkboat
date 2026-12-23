// Adapted from the reference implementation's src/listening/providers/signing.ts. Keep each
// signature on the network side of the boundary and discard it after use.
const bytes = (value: string) => new TextEncoder().encode(value);
const hex = (value: ArrayBuffer) =>
  Array.from(new Uint8Array(value), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
const sha256 = async (value: string) =>
  hex(await crypto.subtle.digest("SHA-256", bytes(value)));
export function encode(value: Uint8Array) {
  return btoa(Array.from(value, (n) => String.fromCharCode(n)).join(""));
}
async function sign(key: string | ArrayBuffer, text: string) {
  const imported = await crypto.subtle.importKey(
    "raw",
    typeof key === "string" ? bytes(key) : key,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", imported, bytes(text));
}
export async function tencentHeaders(
  body: string,
  id: string,
  secret: string,
  now = Date.now(),
) {
  const timestamp = Math.floor(now / 1000);
  const day = new Date(now).toISOString().slice(0, 10);
  const scope = day + "/tts/tc3_request";
  const type = "application/json; charset=utf-8";
  const headers = "content-type;host";
  const request = [
    "POST",
    "/",
    "",
    `content-type:${type}\nhost:tts.tencentcloudapi.com\n`,
    headers,
    await sha256(body),
  ].join("\n");
  const message = [
    "TC3-HMAC-SHA256",
    String(timestamp),
    scope,
    await sha256(request),
  ].join("\n");
  const key = await sign(
    await sign(await sign("TC3" + secret, day), "tts"),
    "tc3_request",
  );
  return {
    "Content-Type": type,
    Authorization: `TC3-HMAC-SHA256 Credential=${id}/${scope}, SignedHeaders=${headers}, Signature=${hex(await sign(key, message))}`,
    "X-TC-Action": "TextToVoice",
    "X-TC-Version": "2019-08-23",
    "X-TC-Timestamp": String(timestamp),
  };
}
export async function xfyunUrl(
  endpoint: string,
  key: string,
  secret: string,
  now = Date.now(),
) {
  const url = new URL(endpoint),
    host = url.host,
    date = new Date(now).toUTCString();
  const signature = encode(
    new Uint8Array(
      await sign(
        secret,
        `host: ${host}\ndate: ${date}\nGET ${url.pathname} HTTP/1.1`,
      ),
    ),
  );
  const authorization = encode(
    bytes(
      `api_key="${key}", algorithm="hmac-sha256", headers="host date request-line", signature="${signature}"`,
    ),
  );
  for (const [name, value] of Object.entries({ authorization, date, host }))
    url.searchParams.set(name, value);
  return url.href;
}
