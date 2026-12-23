import assert from "node:assert/strict";
import { test } from "node:test";
import {
  importArchive,
  exportArchive,
  unpack,
  pack,
  digest,
} from "../src/exchange/archive.ts";
import { combineArchives } from "../src/exchange/combine.ts";
import { initial, decode } from "../src/core/library.ts";
import { compareEvents } from "../src/core/dates.ts";
const key = "idb/reference.json",
  read = (raw) =>
    JSON.parse(new TextDecoder().decode(unpack(raw).files[key])).records.map(
      (r) => r.value,
    );
const good = { id: 18, bookId: "1", title: "船队" },
  bad = { ...good, bookId: "2", title: "异书分组" };
function fixture(groups = [good]) {
  const pkg = unpack(exportArchive(initial()));
  const doc = {
    version: 1,
    bookId: "1",
    characterGroups: groups,
    characters: [{ id: 13, bookId: "1", name: "船长", groupId: 18 }],
    timelineEvents: [
      {
        id: 41,
        userId: "1",
        bookId: "1",
        title: "原包靠岸",
        lineType: "main",
        timeLabel: "春",
        timeOrder: 1,
        location: "码头",
        summary: "抛锚",
        conflictLevel: 2,
        characterIds: ["13"],
        settingIds: [],
        relatedEventIds: [],
        note: "旧事件",
      },
    ],
  };
  pkg.files[key] = new TextEncoder().encode(
    JSON.stringify({
      db: "ew-local-reference",
      store: "book-reference",
      keyPath: null,
      records: [{ key: "1", value: doc }],
    }),
  );
  return pack(pkg);
}
test("同号异书组、重号、缺失一律拒绝", () => {
  for (const groups of [[bad], [bad, good], [good, bad], [good, good], []]) {
    const raw = fixture(groups),
      sha = digest(raw);
    assert.throws(() => importArchive(raw, "a"), /分组/);
    assert.equal(sha, digest(raw));
  }
});
test("原包时间线增改、手排、连线、二次导出和跨批映射", () => {
  const raw = fixture(),
    sha = digest(raw);
  const lib = importArchive(raw, "a").data,
    cards = lib.books[0].cards;
  assert.equal(cards[0].character.group, "船队");
  assert.equal(cards[1].content, "抛锚");
  assert.deepEqual(read(exportArchive(lib, raw)), read(raw));
  cards[1].title = "改名靠岸";
  cards[1].content = "改稿";
  cards[1].event.timePoint = "2025-02-10";
  cards[1].links = [{ to: 11, label: "因果" }];
  cards.unshift(
    {
      kind: "时间线",
      title: "2026-01-02 靠岸",
      content: "本地抛锚",
      removed: false,
      node: 11,
      links: [{ to: 12, label: "导致" }],
    },
    {
      kind: "时间线",
      title: "2026-01-03 转向",
      content: "本地返航",
      removed: false,
      node: 12,
    },
  );
  const saved = exportArchive(decode(JSON.stringify(lib)), raw);
  const old = read(saved)[0].timelineEvents.find((e) => e.id === 41);
  assert.equal(old.note, "旧事件");
  assert.equal(old.location, "码头");
  const combined = combineArchives([saved, saved]);
  const reread = importArchive(combined, "b").data;
  for (const book of reread.books) {
    const events = book.cards.filter((c) => c.kind === "时间线");
    console.log(
      "重开",
      events.map((e) => [e.title, e.content, e.referenceId, e.links]),
    );
    assert.deepEqual(
      events.map((e) => e.content),
      ["本地抛锚", "本地返航", "改稿"],
    );
    assert.deepEqual(events[0].links, [{ to: events[1].node, label: "导致" }]);
    assert.deepEqual(events[2].links, [{ to: events[0].node, label: "因果" }]);
    assert.equal(events.slice().sort(compareEvents)[0].title, "改名靠岸");
  }
  for (const doc of read(exportArchive(reread, combined))) {
    const event = doc.timelineEvents.find((e) => e.title === "改名靠岸");
    assert.equal(event.characterIds[0], String(doc.characters[0].id));
    assert.equal(
      event.relatedEventIds[0],
      String(doc.timelineEvents.find((e) => e.summary === "本地抛锚").id),
    );
  }
  assert.equal(sha, digest(raw));
});
