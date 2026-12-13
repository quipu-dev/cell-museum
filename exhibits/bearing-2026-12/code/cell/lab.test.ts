import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { matrix, overview, readMessages, readRun } from "./lab.js";

const roots: string[] = [];

/** 造一个最小的实验台：runs/<v>/<t>/<n>/ 与它下面那几个文件。 */
function lab(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "cell-lab-"));
  roots.push(root);
  for (const [path, text] of Object.entries(files)) {
    const target = join(root, path);
    mkdirSync(join(target, ".."), { recursive: true });
    writeFileSync(target, text);
  }
  return root;
}

const session = (text: string): string =>
  [
    JSON.stringify({ type: "session", format: "x", id: "s", createdAt: 1 }),
    JSON.stringify({ type: "message/user", seq: 1, time: 2, data: { text } }),
    JSON.stringify({ type: "message/assistant", seq: 2, time: 3, data: { text: "好的" } })
  ].join("\n");

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("lab overview", () => {
  it("says when the lab is not there", () => {
    const root = lab({ "README.md": "nothing" });
    expect(overview(root)).toMatchObject({ available: false, runs: [] });
  });

  it("lists a run with its verdict and counts", () => {
    const root = lab({
      "runs/baseline/t1-1/1/run.json": JSON.stringify({ startedAt: 10, status: "done" }),
      "runs/baseline/t1-1/1/result.json": JSON.stringify({ success: false, wallMs: 500, steps: 7, changed: ["a.css"] }),
      "runs/a2/t1-1/1/run.json": JSON.stringify({ startedAt: 20, status: "running" })
    });
    const body = overview(root);
    expect(body.available).toBe(true);
    expect(body.counts).toEqual({ running: 1, done: 1, incomplete: 0 });
    expect(body.alerts.failed).toBe(1);
    // running 置顶
    expect(body.runs[0]).toMatchObject({ variant: "a2", status: "running" });
  });

  it("attributes gateway requests and 429s to the run in the key", () => {
    const root = lab({
      "runs/baseline/t1-1/1/run.json": JSON.stringify({ startedAt: 10, status: "done" }),
      ".build/gateway.jsonl": [
        JSON.stringify({ run: "bear-baseline-t1-1-1", status: 200 }),
        JSON.stringify({ run: "bear-baseline-t1-1-1", status: 429 })
      ].join("\n")
    });
    const body = overview(root);
    expect(body.runs[0]).toMatchObject({ requests: 2, rateLimited: 1 });
    expect(body.alerts.rateLimited).toBe(1);
  });
});

describe("lab run detail", () => {
  it("reads the prompt, health timeline and messages", () => {
    const root = lab({
      "runs/baseline/t1-1/1/run.json": JSON.stringify({ startedAt: 10, status: "done" }),
      "runs/baseline/t1-1/1/task.txt": "改一个地方",
      "runs/baseline/t1-1/1/feed.log": [
        JSON.stringify({ t: "health", at: 1, bootId: "a", revision: 0 }),
        JSON.stringify({ t: "health", at: 2, bootId: "a", revision: 1 }),
        JSON.stringify({ t: "fatal", error: "崩了" })
      ].join("\n"),
      "runs/baseline/t1-1/1/work/data/sessions/s1/session.jsonl": session("改一个地方")
    });
    const detail = readRun("baseline", "t1-1", 1, root);
    expect(detail?.prompt).toBe("改一个地方");
    expect(detail?.health).toHaveLength(2);
    expect(detail?.errors).toEqual(["崩了"]);
    expect(detail?.messagesAvailable).toBe(true);
    expect(detail?.messages.length).toBeGreaterThan(0);
    expect(readMessages("baseline", "t1-1", 1, root)?.length).toBe(detail?.messages.length);
  });

  it("refuses a path outside the run shape", () => {
    const root = lab({ "runs/baseline/t1-1/1/run.json": "{}" });
    expect(readRun("..", "t1-1", 1, root)).toBeUndefined();
    expect(readRun("baseline", "../..", 1, root)).toBeUndefined();
    expect(readRun("baseline", "t1-1", -1, root)).toBeUndefined();
    expect(readRun("nope", "t1-1", 1, root)).toBeUndefined();
  });
});

describe("lab matrix", () => {
  it("aggregates pass rate per variant and task", () => {
    const root = lab({
      "runs/baseline/t1-1/1/run.json": "{}",
      "runs/baseline/t1-1/1/result.json": JSON.stringify({ success: true, wallMs: 100, steps: 3 }),
      "runs/baseline/t1-1/2/run.json": "{}",
      "runs/baseline/t1-1/2/result.json": JSON.stringify({ success: false, wallMs: 300, steps: 9 }),
      "runs/a2/t1-1/1/run.json": "{}",
      "runs/a2/t1-1/1/result.json": JSON.stringify({ success: true, wallMs: 200, steps: 5 })
    });
    expect(matrix(root)).toEqual([
      expect.objectContaining({ variant: "a2", task: "t1-1", runs: 1, passes: 1 }),
      expect.objectContaining({ variant: "baseline", task: "t1-1", runs: 2, passes: 1, wallMs: 300, steps: 9 })
    ]);
  });
});
