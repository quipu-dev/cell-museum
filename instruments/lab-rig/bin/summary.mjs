#!/usr/bin/env node
/**
 * 把 runs/ 读成一张表：每个（变体, 任务）一行，带通过率、违规分布、行为指标。
 *
 * 噪声带就在「baseline」那几行里：同一变体同一任务重复 N 次结果不一致的幅度，
 * 就是后面所有比较的门槛。这张表是 D2 的唯一产物。
 *
 *   node bin/summary.mjs [variant...]
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const lab = join(import.meta.dirname, "..");
const runs = join(lab, "runs");
const only = process.argv.slice(2);

if (!existsSync(runs)) {
  console.log("还没有 runs/");
  process.exit(0);
}

/** 收集能读到的 result.json。 */
const results = [];
for (const variant of readdirSync(runs)) {
  if (only.length > 0 && !only.includes(variant)) continue;
  for (const task of readdirSync(join(runs, variant))) {
    const dir = join(runs, variant, task);
    for (const rep of readdirSync(dir)) {
      const file = join(dir, rep, "result.json");
      if (!existsSync(file)) continue;
      try {
        results.push(JSON.parse(readFileSync(file, "utf8")));
      } catch {
        // 半截文件不算
      }
    }
  }
}

if (results.length === 0) {
  console.log("没有 result.json");
  process.exit(0);
}

const groups = new Map();
for (const result of results) {
  const key = `${result.variant}\t${result.task}`;
  const list = groups.get(key) ?? [];
  list.push(result);
  groups.set(key, list);
}

const median = (values) => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[middle - 1] + sorted[middle]) / 2) : sorted[middle];
};

const rows = [...groups.entries()].map(([key, list]) => {
  const [variant, task] = key.split("\t");
  const passes = list.filter((result) => result.success === true).length;
  const kinds = {};
  for (const result of list) {
    for (const violation of result.violations ?? []) {
      const detail =
        violation.kind === "scope"
          ? (violation.detail?.outside ?? []).join(",")
          : violation.kind === "hygiene"
            ? (violation.detail?.untracked ?? []).join(",")
            : "";
      const label = detail === "" ? violation.kind : `${violation.kind}:${detail}`;
      kinds[label] = (kinds[label] ?? 0) + 1;
    }
  }
  return {
    variant,
    task,
    runs: list.length,
    passes,
    runMs: median(list.map((result) => result.wallMs ?? 0)),
    steps: median(list.map((result) => result.steps ?? 0)),
    diff: median(list.map((result) => result.diffLines ?? 0)),
    fails: Object.entries(kinds)
      .sort((a, b) => b[1] - a[1])
      .map(([kind, count]) => `${kind}×${count}`)
      .join(" ")
  };
});

rows.sort((a, b) => (a.variant === b.variant ? a.task.localeCompare(b.task) : a.variant.localeCompare(b.variant)));

const header = ["变体", "任务", "run", "通过", "墙钟", "步数", "改动行", "违规"];
const widths = header.map((_, index) =>
  Math.max(...rows.map((row) => String(Object.values(row)[index]).length), header[index].length)
);
const line = (cells) => cells.map((cell, index) => String(cell).padEnd(widths[index])).join("  ");

console.log(line(header));
console.log(widths.map((width) => "-".repeat(width)).join("  "));
for (const row of rows) {
  console.log(
    line([row.variant, row.task, row.runs, `${row.passes}/${row.runs}`, `${row.runMs}ms`, row.steps, row.diff, row.fails || "—"])
  );
}

// 噪声带：同一格子里通过率不是一个数，而是一段。
const unstable = rows.filter((row) => row.passes > 0 && row.passes < row.runs);
if (unstable.length > 0) {
  console.log("\n不稳定（噪声带候选）：");
  for (const row of unstable) console.log(`  ${row.variant}/${row.task}：${row.passes}/${row.runs}`);
}
