import test from "node:test";
import assert from "node:assert/strict";
import { skillInFolder, skillMarkdown } from "../src/core/skillFile.ts";
test("技能目录只选择根文件，拒绝路径跳转或多份嵌套技能", () => {
  const a = { relativePath: "SKILL.md" },
    b = { relativePath: "docs/SKILL.md" },
    c = { relativePath: "tools/SKILL.md" };
  assert.equal(skillInFolder([a, b, c]), a);
  assert.equal(skillInFolder([b]), b);
  for (const list of [
    [b, c],
    [],
    [{ relativePath: "../../SKILL.md" }],
    [{ relativePath: "../SKILL.md" }],
  ])
    assert.throws(() => skillInFolder(list));
});
test("技能导入解析旧版 metadata.display-name 和多行描述，不解释嵌入的宏或脚本", () => {
  const input =
    "---\nname: test-skill\nmetadata:\n  display-name: '春雨'\ndescription: >-\n  山水\n  风格\nscripts:\n  - demo.sh\n---\n# 作者指令\n保留原文。";
  assert.deepEqual(skillMarkdown("\ufeff" + input.replaceAll("\n", "\r\n")), {
    name: "春雨",
    summary: "山水 风格",
    body: "# 作者指令\n保留原文。",
    enabled: true,
  });
  for (const bad of [
    input.replace("test-skill", "bad/name"),
    input.replace("name: test-skill", "name: a\nname: b"),
    input.replace(">-", "*ref"),
    input + "\0",
    "缺少头部",
  ])
    assert.throws(() => skillMarkdown(bad));
});
