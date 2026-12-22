import { test } from "node:test";
import assert from "node:assert/strict";
import { decode, initial } from "../src/core/library.ts";
import {
  paragraphAt,
  gridStart,
  gridRows,
  plainBlock,
  focusMask,
  fontStep,
  layoutLineHeight,
  ratioHeight,
  storedRatio,
  adjustTypography,
} from "../src/core/paperLayout.ts";

test("旧库保留纸张设置，开启网格线时迁移为实线，默认关闭专注模式", () => {
  for (const grid of [true, false]) {
    const data = initial();
    delete data.preferences.rulerStyle;
    delete data.preferences.focusMode;
    data.preferences.grid = grid;
    const prefs = decode(JSON.stringify(data)).preferences;
    assert.equal(prefs.rulerStyle, grid ? "solid" : "none");
    assert.equal(prefs.grid, grid);
    assert.equal(prefs.focusMode, false);
  }
  const data = initial();
  Object.assign(data.preferences, { rulerStyle: "dashed", focusMode: true });
  const prefs = decode(JSON.stringify(data)).preferences;
  assert.equal(prefs.rulerStyle, "dashed");
  assert.equal(prefs.grid, true);
  assert.equal(prefs.focusMode, true);
  for (const invalid of [
    { rulerStyle: "dots" },
    { focusMode: "false" },
    { grid: 1 },
  ]) {
    const broken = structuredClone(data);
    Object.assign(broken.preferences, invalid);
    assert.throws(() => decode(JSON.stringify(broken)));
  }
});

test("1px 网格跟随文稿滚动，正负偏移及缩放均按行高重复", () => {
  assert.equal(gridStart(29, 0), 28.5);
  assert.equal(gridStart(29, 8), 20.5);
  assert.equal(gridStart(29, 29 * 50 + 8), 20.5);
  assert.equal(gridStart(29, -2), 1.5);
  const scaled = 29 * 1.1;
  assert.ok(
    Math.abs(gridStart(scaled, scaled * 60 + 3.5) - (scaled - 4)) < 1e-8,
  );
});

test("焦点按 UTF-16 光标位置定位自然段，包括空段、段尾与末尾换行", () => {
  const text = "\n潮🌊\n\n归港\n";
  assert.deepEqual(paragraphAt(text, 0), { text: "", offset: 0 });
  assert.deepEqual(paragraphAt(text, 1), { text: "潮🌊", offset: 0 });
  assert.deepEqual(paragraphAt(text, 4), { text: "潮🌊", offset: 3 });
  assert.deepEqual(paragraphAt(text, 5), { text: "", offset: 0 });
  assert.deepEqual(paragraphAt(text, 7), { text: "归港", offset: 1 });
  assert.deepEqual(paragraphAt(text, 500), { text: "", offset: 0 });
});

test("段落折行后的首行、第二行和尾行共用一个焦点框，只淡化段前段后", () => {
  for (let i = 0; i < 3; i++) {
    const box = plainBlock(58 + 29 * i, 29, 87, 29 * (i + 1));
    assert.deepEqual(box, { y: 58, height: 87 });
    assert.equal(
      focusMask(box),
      "linear-gradient(180deg, #00000059 58px, #000 58px, #000 145px, #00000059 145px)",
    );
  }
  assert.deepEqual(plainBlock(0, 29, 0, 0), { y: 0, height: 29 });
});

test("字号滑块保留行距倍数，所有字号按 0.1 倍调节后均可持久化并反算", () => {
  const data = initial(),
    style = data.preferences;
  assert.equal(fontStep(style), 18);
  for (let step = 14; step <= 30; step++) {
    adjustTypography(style, "lineHeight", step);
    for (let n = 12; n <= 28; n++) {
      adjustTypography(style, "fontSize", n);
      assert.equal(style.lineHeight, Math.round((step * n) / 10));
      assert.equal(fontStep(style), step);
    }
  }
  assert.equal(decode(JSON.stringify(data)).preferences.lineHeight, 84);
  adjustTypography(style, "contentWidth", 29);
  assert.equal(style.contentWidth, 30);
  adjustTypography(style, "contentWidth", 101);
  assert.equal(style.contentWidth, 100);
});

test("旧库采用主题默认字色，保留半透明字色、加粗和行高上限，拒绝非法设置", () => {
  const data = initial(),
    style = data.preferences;
  delete style.fontBold;
  delete style.fontColor;
  const old = decode(JSON.stringify(data)).preferences;
  assert.equal(old.fontBold, false);
  assert.equal(old.fontColor, "");
  Object.assign(style, {
    fontColor: "#50605088",
    fontBold: true,
    lineHeight: 96,
  });
  const reopened = decode(JSON.stringify(data)).preferences;
  assert.equal(reopened.fontColor, style.fontColor);
  assert.equal(reopened.fontBold, true);
  assert.equal(reopened.lineHeight, 96);
  for (const invalid of [
    { fontColor: "white" },
    { fontColor: "#abc5" },
    { fontColor: 42 },
    { fontBold: 1 },
    { lineHeight: 97 },
  ]) {
    const broken = structuredClone(data);
    Object.assign(broken.preferences, invalid);
    assert.throws(() => decode(JSON.stringify(broken)), /正文设置/);
  }
});

test("行距独立持久化，设置中心 0.05 与字体面板 0.1 倍切换不丢精度", () => {
  for (let tick = 28; tick <= 60; tick++) {
    const lib = initial();
    const style = lib.preferences;
    style.fontLineHeight = tick / 20;
    style.lineHeight = ratioHeight(style.fontSize, style.fontLineHeight);
    for (let size = 12; size <= 28; size++) {
      adjustTypography(style, "fontSize", size);
      const saved = decode(JSON.stringify(lib)).preferences;
      assert.equal(storedRatio(saved), tick / 20);
      assert.equal(fontStep(saved), tick / 2);
      for (const scale of [1, 2, 3]) {
        assert.equal(
          layoutLineHeight(saved, scale),
          Math.round((size * tick * scale) / 20) / scale,
        );
      }
    }
  }
});
test("旧稿保持整数行高，损坏倍率被拒绝，已过时的倍率不会改变原有行格", () => {
  const lib = initial();
  const p = lib.preferences;
  p.fontSize = 14;
  p.lineHeight = 25;
  delete p.fontLineHeight;
  const old = decode(JSON.stringify(lib)).preferences;
  assert.equal(layoutLineHeight(old, 2), 25);
  p.fontLineHeight = 1.75;
  assert.equal(layoutLineHeight(p, 1), 25);
  assert.equal(layoutLineHeight(p, 2), 24.5);
  p.lineHeight = 26;
  assert.equal(layoutLineHeight(p, 2), 26);
  for (const invalid of [null, 1.39, 1.77, 3.05, "1.75", false]) {
    p.fontLineHeight = invalid;
    assert.throws(() => decode(JSON.stringify(lib)), /正文设置/);
  }
});

test("分数行高在折行段落边界重新对齐，滚动只读取当前视区", () => {
  const step = 26.5;
  const top = 97;
  const starts = Array.from({ length: 1800 }, (_, i) => top + 52.5 * i);
  for (const scroll of [0, 41.5, 96, 142, 175.5, 1528, 3381, 68000]) {
    let count = 0;
    const lines = gridRows(step, top, scroll, 746, (y) => {
      count++;
      const i = Math.floor((y - top) / 52.5);
      return starts[i];
    });
    assert.ok(count < 32);
    const expected = starts
      .flatMap((y) => [y + 26, y + 52.5])
      .map((y) => y - scroll)
      .filter((y) => y > -0.5 && y < 746.5);
    assert.deepEqual(lines, expected);
  }
  assert.deepEqual(gridRows(29, 98, 0, 190), [126.5, 155.5, 184.5]);
  assert.deepEqual(gridRows(0, 98, 0, 190), []);
});
