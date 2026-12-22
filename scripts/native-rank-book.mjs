import { createServer } from "node:http";
import { fork } from "node:child_process";
import { nativePreview } from "./native-preview.mjs";
import { fileURLToPath } from "node:url";
import { once } from "node:events";
if (process.argv[2] === "serve") {
  const server = createServer((req, res) => {
    console.log("local request", req.url);
    if (req.url !== "/page/100") {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(
      `<!doctype html><meta charset="utf-8"><title>花与故人 · 正文试读</title><style>body{margin:0;background:#f8f5ee;color:#3e322a;font:20px/2 'Songti SC',serif}article{width:66%;margin:80px auto}header{font:15px system-ui;color:#9b4736;border-bottom:1px solid #ddd2c4;padding-bottom:24px}h1{font-size:38px;line-height:1.3;margin:38px 0 0}small{color:#796955}p{text-indent:2em}</style><article><header>本机测试书页　 /　 都市高武</header><h1>花与故人</h1><small>林舟　著</small><h2>第一章　重逢</h2><p>站台外的玉兰又开了。她收起车票，穿过人群，在一棵开得最早的树下，看见那辆旧自行车。</p><p>车筐里放着一本封面褪色的书。翻开扉页，还是她当年写下的那行字。</p></article>`,
    );
  });
  server.listen(0, "127.0.0.1", () => process.send(server.address().port));
  process.on("disconnect", () => server.close());
} else {
  const child = fork(fileURLToPath(import.meta.url), ["serve"]);
  try {
    const [localWebPort] = await once(child, "message");
    nativePreview({
      id: "rankbook",
      folder: "rank-book-preview",
      support: ["rankAnalysisSeed.ts"],
      host: "RankBook",
      names: ["summary", "page", "denied", "narrow"],
      localWebPort,
    });
  } finally {
    child.kill();
  }
}
