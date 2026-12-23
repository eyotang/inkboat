import { test } from "node:test";
import assert from "node:assert/strict";
import { importArchive, exportArchive, digest } from "../src/exchange/archive.ts";
import {
  initial,
  chapter,
  book,
  write,
  snapshot,
  captureVersion,
  restore,
} from "../src/core/library.ts";
import { unzipSync, zipSync } from "../vendor/codec.mjs";
import { createHash } from "node:crypto";
const encode = (x) => new TextEncoder().encode(JSON.stringify(x)),
  read = (x) => JSON.parse(new TextDecoder().decode(x));
function packed(edit) {
  const data = initial();
  data.books[0].chapters[0].body = "海风";
  const files = unzipSync(exportArchive(data));
  const meta = read(files["manifest.json"]);
  edit(files, meta);
  meta.checksums = Object.fromEntries(
    Object.entries(files)
      .filter(([k]) => k !== "manifest.json")
      .map(([k, v]) => [k, createHash("sha256").update(v).digest("hex")]),
  );
  files["manifest.json"] = encode(meta);
  return zipSync(files, { level: 1 });
}
test("校验、路径、关联、附件和冲突失败保护", () => {
  const original = packed(() => {}),
    a = unzipSync(original);
  a["writing.json"] = encode({});
  assert.throws(() => importArchive(zipSync(a, { level: 1 }), "a"), /校验/);
  for (const mutate of [
    (f) => {
      f["../bad"] = new Uint8Array(2);
    },
    (f, m) => {
      m.counts.chapters++;
    },
    (f) => {
      const r = read(f["library.json"]);
      r.chapters[0].volumeId = "999";
      f["library.json"] = encode(r);
    },
    (f) => {
      const r = read(f["writing.json"]);
      r.chapters[0].conflict = true;
      f["writing.json"] = encode(r);
    },
    (f) => {
      f["idb/reference.json"] = encode({
        db: "a",
        store: "b",
        records: [
          { key: "1", value: { __ewBlob: true, entry: "idb-blobs/missing" } },
        ],
      });
    },
    (f, m) => {
      m.counts.fonts = 1;
      f["fonts.json"] = encode([{ id: "font", name: "字" }]);
    },
  ])
    assert.throws(() => importArchive(packed(mutate), "a"));
  assert.equal(
    digest(original),
    createHash("sha256").update(original).digest("hex"),
  );
});
test("新建作品及跨书 ID 冲突、修改导出和重开", () => {
  const data = initial();
  data.books.push(book(2));
  data.books[1].chapters.push(chapter(2));
  data.books[1].chapters[1].body = "合成";
  const raw = exportArchive(data);
  const next = importArchive(raw, "test").data;
  assert.equal(next.books[1].chapters[1].body, "合成");
  const target = next.books[1].chapters[1];
  const at = Date.UTC(2026, 11, 21);
  assert.equal(captureVersion(target, at), false);
  assert.equal(snapshot(target, "手动快照", at), true);
  write(target, "合成改写");
  assert.deepEqual(target.history, ["合成"]);
  assert.throws(() => exportArchive(next, new Uint8Array(100)));
  const restored = importArchive(exportArchive(next, raw), "again").data;
  assert.equal(restored.books[1].chapters[1].body, "合成改写");
  assert.deepEqual(restored.books[1].chapters[1].history, ["合成"]);
  const copy = restored.books[1].chapters[1];
  assert.equal(copy.versionMeta[0].createdAt, at);
  assert.equal(copy.versionMeta[0].remark, "手动快照");
  assert.deepEqual(restored.books[0].chapters[0].history, []);
  assert.deepEqual(restored.books[1].chapters[0].history, []);
  assert.equal(restore(copy, 0, at + 1000), true);
  assert.equal(copy.body, "合成");
  assert.deepEqual(copy.history, ["合成改写", "合成"]);
  assert.deepEqual(
    importArchive(raw, "original").data.books[1].chapters[1].history,
    [],
  );
});

test("混合标记普通输入、分段、替换、恢复和 ZIP 往返", async () => {
  const { replace, snapshot, restore } = await import("../src/core/library.ts");
  const data = initial(),
    c = data.books[0].chapters[0];
  const doc = {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 2 },
        content: [
          { type: "text", text: "夜航", marks: [{ type: "bold" }] },
          { type: "text", text: "船", marks: [{ type: "italic" }] },
        ],
      },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "夜航", marks: [{ type: "underline" }] },
        ],
      },
    ],
  };
  c.body = "夜航船\n夜航";
  c.formatted = { body: c.body, doc };
  c.rich = doc;
  const before = structuredClone(c.formatted);
  snapshot(c);
  write(c, "夜航船开了\n夜航");
  assert.deepEqual(c.rich.content[0].content[1], {
    type: "text",
    text: "船开了",
    marks: [{ type: "italic" }],
  });
  replace(c, "夜航", "晚风");
  assert.deepEqual(
    c.rich.content.map((b) => b.content[0].marks[0].type),
    ["bold", "underline"],
  );
  write(c, "晚风船开了\n新段\n晚风");
  assert.equal(c.rich.content[2].content[0].marks[0].type, "underline");
  assert.deepEqual(c.formats.at(-1), before);
  restore(c, c.history.length - 1);
  assert.deepEqual(c.formatted, before);
  const result = importArchive(exportArchive(data), "a").data.books[0]
    .chapters[0];
  assert.deepEqual(result.formatted, before);
  assert.equal(result.history.length, c.history.length);
});

test("IDB 清单严格对应表集合，按原版前缀和会话数组计数", () => {
  const fixture = (declared) =>
    packed((f, m) => {
      const table = (name, records) => {
        f["idb/" + name + ".json"] = encode({
          db: "fixture",
          store: "records",
          records,
        });
      };
      table("reference", [{ key: "1", value: {} }]);
      table("workflow", [
        { key: "run:1", value: {} },
        { key: "meta", value: {} },
      ]);
      table("chat", [
        { key: "sessions:1", value: [1, 2] },
        { key: "messages:1", value: [1] },
      ]);
      m.counts.idb = declared;
    });
  const valid = { reference: 1, workflow: 1, chat: 2 };
  assert.equal(importArchive(fixture(valid), "a").entries, 8);
  for (const bad of [
    { ...valid, reference: 99 },
    { ...valid, chat: 1 },
    { ...valid, workflow: 2 },
    { ...valid, other: 0 },
    { chat: 2, workflow: 1 },
  ])
    assert.throws(() => importArchive(fixture(bad), "a"), /资料/);
});
test("移动卷章后保留独立空卷及章节 ID", async () => {
  const { move, createVolume } = await import("../src/core/library.ts");
  const fresh = initial(),
    b = fresh.books[0];
  b.chapters[0].title = "原甲";
  b.chapters.push(
    { ...chapter(2), title: "原乙" },
    { ...chapter(3), volume: "卷二", title: "原丙" },
  );
  createVolume(b, "空卷");
  const first = exportArchive(fresh),
    data = importArchive(first, "a").data;
  const originalIds = data.books[0].chapters.map(c=>c.legacy.chapter.id);
  move(data.books[0], 1);
  move(data.books[0], 1, true);
  const result = importArchive(exportArchive(data, first), "b").data.books[0];
  assert.deepEqual(result.volumeNames, ["卷二", "第一卷", "空卷"]);
  assert.deepEqual(
    result.chapters.map((c) => c.title),
    ["原丙", "原乙", "原甲"],
  );
  assert.deepEqual(
    result.chapters.map((c) => c.legacy.chapter.id),
    originalIds.reverse(),
  );
});
test("原版角色库按编号更新，保留分组、头像、别名、关系和其他资料",()=>{
 const key="idb/reference.json";
 const doc={version:1,bookId:"1",characters:[{id:13,bookId:"1",name:"同名",sortNo:3,role:1,aliases:["海"],voice:"短句",groupId:18,avatar:"图",relationships:{ref:8}},{id:6,bookId:"1",name:"同名",sortNo:1,role:3}],characterGroups:[{id:18,bookId:"1",title:"船队"}],characterRelations:[{id:90,bookId:"1",fromId:13,toId:6,label:"亲人",relationType:"family"}],characterCanvasPositions:{13:{x:50,y:70}},worldSettings:[{id:3,name:"遗迹"}]};
 const make=value=>packed((f,m)=>{m.counts.idb.reference=1;f[key]=encode({db:"ew-local-reference",store:"book-reference",keyPath:null,records:[{key:"1",value}]})});
 const raw=make(doc),sha=digest(raw),data=importArchive(raw,"role").data;
 const cards=data.books[0].cards;
 assert.deepEqual(cards.map(c=>c.referenceId),[6,13]);
 assert.equal(cards[1].links[0].to,cards[0].node);
 assert.deepEqual(read(unzipSync(exportArchive(data,raw))[key]).records[0].value,doc);
 cards[1].title="新名";cards[1].character.voice="长句";cards.reverse();
 cards.push({kind:"角色",title:"新角",removed:false,content:"新备注",character:{aliases:["小蓝"],role:2}});
 const result=exportArchive(data,raw),value=read(unzipSync(result)[key]).records[0].value;
 assert.equal(digest(raw),sha);
 for(const k of ["characterGroups","characterRelations","characterCanvasPositions","worldSettings"])assert.deepEqual(value[k],doc[k]);
 assert.deepEqual(value.characters[0],{...doc.characters[0],name:"新名",voice:"长句",sortNo:1});
 const cold=importArchive(result,"again").data.books[0].cards;
 assert.deepEqual(cold.map(c=>c.title),["新名","同名","新角"]);assert.equal(cold[2].content,"新备注");
 assert.throws(()=>importArchive(make({...doc,bookId:"2"}),"bad"),/归属/);
 cards[0].removed=true;assert.equal(importArchive(exportArchive(data,raw),"removed").data.books[0].cards[0].removed,true);
});
test("本地角色分组跨批同号合并与原版格式重开",async()=>{
 const {combineArchives}=await import("../src/exchange/combine.ts");
 const packages=["甲","乙"].map(name=>{
 const lib=initial();
 lib.books[0].cards=[{kind:"角色",title:name,character:{age:"20",gender:1,group:"组"+name,tags:["灯",name]},node:1,links:[{to:2,label:"同伴"}],content:"记"+name,removed:false},{kind:"角色",title:"助手",node:2,content:"",removed:false}];
 return exportArchive(lib);
 });
 const merged=combineArchives(packages);
 const data=importArchive(merged,"batch").data;
 const reopened=importArchive(exportArchive(data,merged),"cold").data;
 for(const [i,name] of ["甲","乙"].entries()){
 const [a,b]=reopened.books[i].cards;
 assert.equal(a.character.group,"组"+name);assert.equal(a.character.age,"20");assert.deepEqual(a.character.tags,["灯",name]);
 assert.equal(a.title,name);assert.equal(a.content,"记"+name);assert.equal(a.links[0].to,b.node);
 }
});
