import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { wave } from "../src/core/wave.ts";
import { mediaURL, notePacket, readPacket } from "../src/core/sparkMedia.ts";
import { pocketNote } from "../src/core/pocketNote.ts";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
function page() {
  const fields = {},
    sent = [];
  const el = (id) =>
    (fields[id] ??= {
      value: "",
      removeAttribute(name) {
        delete this[name];
      },
    });
  runInNewContext(pocketNote.split("<script>")[1].split("</script>")[0], {
    document: { getElementById: el },
    File,
    atob,
    btoa,
    TextDecoder,
    confirm: () => true,
    navigator: {
      canShare: () => true,
      share: async ({ files }) => sent.push(...files),
    },
  });
  const load = (f) =>
    el("load").onchange({
      target: {
        files: [typeof f === "string" ? new File([f], "a.inknote") : f],
      },
    });
  const share = async () => {
    await el("share").onclick();
    return sent.pop().text();
  };
  return { el, load, share };
}
test("桌面与手机页往返只携带一条文字、原始图片或波形", async () => {
  const { el, load, share } = page();
  for (const media of [
    "",
    mediaURL("图片", png),
    mediaURL(
      "语音",
      wave(0.1, (t) => Math.sin(400 * t)),
    ),
  ]) {
    await load(notePacket("桌面", media));
    assert.equal(el("note").value, "桌面");
    el("note").value = "手机";
    const packet = await share();
    assert.equal(packet, notePacket("手机", media));
    assert.equal(readPacket(packet).content, "手机");
  }
  await el("record").onclick();
  assert.match(el("status").textContent, /麦克风权限/);
});
test("两端拒绝空白、额外的书稿字段、伪装格式和超限附件，原稿未丢失", async () => {
  const { el, load, share } = page();
  el("note").value = "保留";
  for (const row of [
    { content: " " },
    { book: "其他稿件" },
    { media: "data:image/png;base64,YQ==" },
    { media: "data:audio/wav;base64," + png.toString("base64") },
    {
      media:
        "data:audio/mpeg;base64," +
        Buffer.alloc(4 * 1024 * 1024 + 1).toString("base64"),
    },
  ]) {
    const raw = JSON.stringify({ ...JSON.parse(notePacket("新稿")), ...row });
    await load(raw);
    assert.equal(await share(), notePacket("保留"));
    assert.throws(() => readPacket(raw));
  }
});
test("确认后读取迟到，保留期间的新编辑且不添加旧包附件", async () => {
  const { el, load, share } = page();
  let done;
  const pending = new Promise((ok) => (done = ok));
  const raw = notePacket("旧稿", mediaURL("图片", png));
  el("note").value = "原稿";
  const loading = load({
    size: raw.length,
    text: () => pending.then(() => raw),
    arrayBuffer: () => pending.then(() => new TextEncoder().encode(raw).buffer),
  });
  el("note").value = "新编辑";
  el("note").oninput?.();
  done();
  await loading;
  assert.equal(await share(), notePacket("新编辑"));
  assert.match(el("status").textContent, /分享/);
});

test("单条独立标签与图片往返，手机可见并能移除标签，拒绝夹带字段", async () => {
  const { el, load, share } = page();
  const image = mediaURL("图片", png),
    raw = notePacket("航行", image, "海 上");
  assert.equal(readPacket(raw).tag, "海 上");
  await load(raw);
  assert.equal(el("tag").textContent, "独立标签 · 海 上");
  el("note").value = "抵港";
  assert.equal(await share(), notePacket("抵港", image, "海 上"));
  for (const extra of [
    { book: "越界" },
    { tag: 9 },
    { tag: " " },
    { tag: "a\nb" },
    { tag: "x".repeat(501) },
    { format: "inkboat-note/1" },
  ]) {
    const invalid = JSON.stringify({ ...JSON.parse(raw), ...extra });
    assert.throws(() => readPacket(invalid));
    await load(invalid);
    assert.equal(await share(), notePacket("抵港", image, "海 上"));
  }
  el("dropTag").onclick();
  assert.equal(await share(), notePacket("抵港", image));
});
