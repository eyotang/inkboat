import { test } from "node:test";
import assert from "node:assert/strict";
import { workflowLocks, workflowStatus } from "../src/core/workflowLocks.ts";

test("实时生成和排队只锁目标正文，工作流模式另禁主动改稿，普通编辑仍能操作其他章", () => {
  for (const status of ["queued", "running"]) {
    for (const mode of [false, true]) {
      assert.deepEqual(workflowLocks(status, true, mode), {
        structure: true,
        content: true,
        action: true,
      });
      assert.deepEqual(workflowLocks(status, false, mode), {
        structure: true,
        content: false,
        action: mode,
      });
      assert.deepEqual(workflowLocks(status, false, mode, true), {
        structure: true,
        content: true,
        action: true,
      });
    }
  }
});

test("待确认可改正文但保护目录，停驻章可键入，断点的主动修改只在工作流模式受限", () => {
  for (const target of [true, false])
    for (const mode of [true, false]) {
      assert.deepEqual(workflowLocks("review_required", target, mode), {
        structure: true,
        content: false,
        action: false,
      });
      for (const status of ["paused", "failed", "interrupted"]) {
        assert.deepEqual(workflowLocks(status, target, mode), {
          structure: false,
          content: false,
          action: target && mode,
        });
      }
      for (const status of [undefined, "canceled", "succeeded"]) {
        assert.deepEqual(workflowLocks(status, target, mode, true), {
          structure: false,
          content: false,
          action: false,
        });
      }
    }
});

test("重启后只把未结束的本机快照投影为中断或待确认，不写入旧任务", () => {
  for (const status of [
    "queued",
    "running",
    "paused",
    "interrupted",
    "failed",
    "canceled",
    "review_required",
    "succeeded",
  ]) {
    for (const review of [undefined, { summary: "旧稿", issues: [] }]) {
      const task = Object.freeze({ status, review });
      assert.equal(workflowStatus(task, true), status);
      assert.equal(
        workflowStatus(task, false),
        ["queued", "running"].includes(status)
          ? review
            ? "review_required"
            : "interrupted"
          : status,
      );
      assert.equal(task.status, status);
    }
  }
  assert.equal(workflowStatus(undefined, false), undefined);
});
