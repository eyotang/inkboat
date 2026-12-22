import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import {
  characters,
  expressions,
  feedback,
  idle,
  milestone,
  petDefaults,
  petFrame,
  readMilestones,
  readPetPreferences,
  windowDimensions,
} from "../src/core/pets.ts";
import { petFrames } from "../src/core/petFrames.ts";

test("原始图集的 160 个动作框可重建，斜切坐标在目标帧内且各帧锚点一致", () => {
  const sheets = JSON.parse(
    readFileSync(
      new URL("../assets/desk/pets/sheets.json", import.meta.url),
      "utf8",
    ),
  );
  const count = execFileSync(
    process.execPath,
    [new URL("../scripts/pet-frames.mjs", import.meta.url).pathname, "--check"],
    { encoding: "utf8" },
  );
  assert.match(count, /8 characters, 160 frames/);
  assert.equal(characters.length, 8);
  let cuts = 0;
  for (const { id } of characters) {
    const sheet = sheets[id];
    assert.equal(petFrames[id].length, 20);
    for (const frame of petFrames[id]) {
      const [x, y, width, height, leftTop, leftBottom, rightTop, rightBottom] =
        frame;
      assert.ok(
        width > 0 &&
          height > 0 &&
          x >= 0 &&
          y >= 0 &&
          x + width <= sheet.width &&
          y + height <= sheet.height,
      );
      if (frame.length === 8) {
        assert.ok(leftTop < rightTop && leftBottom < rightBottom);
        assert.ok(
          rightBottom > 0 &&
            rightTop > 0 &&
            leftTop < width &&
            leftBottom < width,
        );
        cuts++;
      }
    }
    const ratio = petFrame(id, "idle", 0, false).ratio;
    for (const [state, sequence] of Object.entries(expressions)) {
      let elapsed = 0;
      for (const [step, frame] of sequence.frames.entries()) {
        const pose = petFrame(id, state, elapsed, false);
        assert.equal(pose.index, sequence.row * 4 + frame);
        assert.equal(pose.ratio, ratio);
        assert.ok(pose.next > 0 && pose.next <= sequence.times[step]);
        assert.ok(
          pose.x >= 0 &&
            pose.y >= 0 &&
            pose.width <= 270.001 &&
            pose.height <= 280.001,
        );
        assert.equal(pose.x + pose.width / 2, 160);
        if (state !== "celebrate") assert.equal(pose.y + pose.height, 306);
        const reduced = petFrame(id, state, elapsed, true);
        assert.equal(reduced.index, sequence.row * 4);
        assert.equal(reduced.next, 0);
        assert.equal(reduced.y + reduced.height, 306);
        elapsed += sequence.times[step];
      }
      assert.equal(petFrame(id, state, elapsed, false).index, sequence.row * 4);
    }
  }
  assert.ok(cuts > 0);
});

test("偏好严格校验和尺寸范围", () => {
  assert.deepEqual(readPetPreferences(null), petDefaults);
  assert.deepEqual(
    readPetPreferences(JSON.stringify({ ...petDefaults, extra: "忽略" })),
    petDefaults,
  );
  for (const invalid of [
    { enabled: 1 },
    { character: "../../file" },
    { bubbles: null },
    { size: 99999 },
    { reducedMotion: "true" },
  ]) {
    assert.throws(() =>
      readPetPreferences(JSON.stringify({ ...petDefaults, ...invalid })),
    );
  }
  const milestones = {
    dayAndGoals: "2026-11-20/1000/4000",
    manual: 75,
    ai: 50,
  };
  assert.deepEqual(readMilestones(JSON.stringify({ milestones })), milestones);
  assert.equal(
    readMilestones(JSON.stringify({ milestones: { ...milestones, ai: 130 } })),
    undefined,
  );
  assert.deepEqual(windowDimensions(160), { width: 224, height: 260 });
  assert.deepEqual(windowDimensions(260), { width: 324, height: 360 });
});

test("跨多档仅提示最高档，删字后不重复，保存与确认优先", () => {
  assert.equal(milestone(0, 10, 0, 0), 0);
  assert.equal(milestone(5, 85, 100, 0), 75);
  assert.equal(milestone(90, 5, 100, 75), 0);
  assert.equal(milestone(5, 90, 100, 75), 0);
  assert.equal(milestone(99, 101, 100, 75), 100);
  const all = {
    storageError: true,
    waiting: true,
    typing: true,
    running: true,
    flash: {
      state: "celebrate",
      message: "今日手写目标已完成，辛苦啦！",
      target: "stats",
    },
  };
  assert.equal(feedback(all).state, "error");
  all.storageError = false;
  assert.equal(feedback(all).target, "current");
  all.waiting = false;
  assert.equal(feedback(all).target, "stats");
  all.flash = null;
  assert.equal(feedback(all).state, "typing");
  all.typing = false;
  assert.equal(feedback(all).target, "records");
  all.running = false;
  assert.deepEqual(feedback(all), idle);
});
