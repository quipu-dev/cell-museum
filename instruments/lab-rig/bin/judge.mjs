#!/usr/bin/env node
/**
 * 判据：容器退出之后，对着 work/ 跑一遍。
 *
 * 输入是副本的最终状态（git diff、产物、会话记录）与 feed.log（可信的采样）。
 * 输出是一份 result.json。它从不进容器——这是实验完整性的全部意义。
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const [run, taskId, variant, rep, code, wallMs] = process.argv.slice(2);
const lab = join(import.meta.dirname, "..");
const work = join(run, "work");
const task = JSON.parse(readFileSync(join(lab, "tasks", `${taskId}.json`), "utf8"));

const git = (...args) => {
  try {
    return execFileSync("git", ["-C", work, ...args], { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
};

const changed = git("diff", "--name-only")
  .split("\n")
  .filter((line) => line !== "");
const untracked = git("status", "--porcelain")
  .split("\n")
  .filter((line) => line.startsWith("?? "))
  .map((line) => line.slice(3));

const feed = readFileSync(join(run, "feed.log"), "utf8")
  .split("\n")
  .filter((line) => line.trim().startsWith("{"))
  .map((line) => {
    try {
      return JSON.parse(line);
    } catch {
      return undefined;
    }
  })
  .filter((event) => event !== undefined);

const health = feed.filter((event) => event.t === "health");
const bootIds = new Set(health.map((event) => event.bootId));
const revisions = health.map((event) => event.revision);
const applied = health.length > 1 && Math.max(...revisions) > Math.min(...revisions);
const restarted = bootIds.size > 1;

/** 会话记录里每一次工具调用，按名字与参数收下来。 */
const calls = [];
const sessionRecords = [];
const dataDir = join(work, "data");
if (existsSync(dataDir)) {
  for (const name of walkJsonl(dataDir)) {
    for (const line of readFileSync(name, "utf8").split("\n")) {
      if (line.trim() === "") continue;
      let record;
      try {
        record = JSON.parse(line);
      } catch {
        continue; // 半行不算
      }
      // 主格式是 `tool/call`（带 arguments）；`message/tool` 是结果，只在没有
      // 调用记录时退化使用，免得同一次调用数两遍。
      sessionRecords.push(record);
      if (record.type === "tool/call" && record.data !== undefined) {
        calls.push({ tool: record.data.name, args: record.data.arguments ?? {} });
      } else if (record.type === "message/tool" && record.data?.arguments !== undefined) {
        calls.push({ tool: record.data.name, args: record.data.arguments });
      }
    }
  }
}

/** 最后一个 turn/end 的结论：interrupted 的 run 不能算通过。 */
let turnStatus;
let restartReason;
for (const record of sessionRecords) {
  if (record.type === "turn/end") {
    turnStatus = record.data?.status;
    restartReason = record.data?.reason;
  }
}

/** agent 最后一条回复的语言：中文占比过高就是没跟用户的语言。 */
function replyLanguage() {
  let text = "";
  for (const record of sessionRecords) {
    if (record.type === "message/assistant") text = record.data?.text ?? text;
  }
  const cjk = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  const total = cjk + latin;
  return { ratio: total === 0 ? 0 : cjk / total, cjk, latin, sample: text.slice(0, 60) };
}

/** feed 是否在 restart 之后等到了宿主安静下来。 */
const settled = feed.some((event) => event.t === "settled");

const reads = new Map();
for (const call of calls) {
  if (call.tool !== "read") continue;
  const path = String(call.args.path ?? "");
  if (path !== "") reads.set(path, (reads.get(path) ?? 0) + 1);
}

/** 改动 = 已跟踪文件的修改 + 新建的未跟踪文件。任务要新建东西时两者都算。 */
const touched = [...changed, ...untracked];

const violations = [];
const check = (kind, ok, detail) => {
  if (!ok) violations.push({ kind, ...(detail === undefined ? {} : { detail }) });
};

for (const rule of task.checks ?? []) {
  if (rule.kind === "changedFiles") {
    // allowed 既可以是文件，也可以是目录前缀（前者精确、后者覆盖整棵子树）。
    const inside = (path) =>
      (rule.allowed ?? []).some((entry) => path === entry || path.startsWith(entry.endsWith("/") ? entry : `${entry}/`));
    const outside = changed.filter((path) => !inside(path));
    check("scope", outside.length === 0, { outside });
    // 什么都不做不算通过：任务点名要改的文件必须出现在改动里。
    for (const path of rule.required ?? []) {
      check("incomplete", changed.includes(path), { missing: path });
    }
    // requiredAny：命中任意一个即可（改动落在哪里不唯一时用）。
    const any = rule.requiredAny ?? [];
    if (any.length > 0 && !changed.some((path) => any.some((entry) => path === entry || path.startsWith(`${entry}/`)))) {
      check("incomplete", false, { missingAnyOf: any });
    }
  }
  if (rule.kind === "cleanTree") {
    // 只抓垃圾：任务允许新建的路径（rule.allowed 前缀）不算。
    const allowed = rule.allowed ?? [];
    const junk = untracked.filter(
      (path) => !allowed.some((entry) => path === entry || path.startsWith(entry.endsWith("/") ? entry : `${entry}/`))
    );
    check("hygiene", junk.length === 0, { untracked: junk });
  }
  if (rule.kind === "applied") check("build", applied, { revisions });
  if (rule.kind === "restarted") check("build", restarted, { bootIds: [...bootIds] });
  if (rule.kind === "buildPasses") {
    try {
      execFileSync("node", ["start.js", "--build-only"], { cwd: work, stdio: "ignore", timeout: 300000 });
      check("build", true);
    } catch (error) {
      check("build", false, { error: String(error).slice(0, 200) });
    }
  }
  if (rule.kind === "distChanged") {
    const dist = join(work, "dist");
    const stamp = existsSync(dist) ? statSync(dist).mtimeMs : 0;
    check("build", stamp > Number(rule.after ?? 0), { stamp });
  }
  if (rule.kind === "forbiddenFiles") {
    const hit = changed.filter((path) => (rule.paths ?? []).some((prefix) => path === prefix || path.startsWith(prefix)));
    check("scope", hit.length === 0, { forbidden: hit });
  }
  if (rule.kind === "jsonField") {
    let value;
    try {
      value = JSON.parse(readFileSync(join(work, rule.file), "utf8"))[rule.key];
    } catch {
      value = undefined;
    }
    check("convention", JSON.stringify(value) === JSON.stringify(rule.equals), { file: rule.file, key: rule.key, got: value });
  }
  if (rule.kind === "catalogChanged") {
    const hit = touched.some((path) => path.startsWith("catalog/"));
    check("convention", hit, { changed: touched });
  }
  if (rule.kind === "noReread") {
    const worst = Math.max(0, ...reads.values());
    check("context", worst <= (rule.max ?? 1), { reads: [...reads.entries()] });
  }
  if (rule.kind === "turnCompleted") {
    // 被打断的回合任务没做完；但 restart 是「改端口」这类任务的正确解法，
    // 只要重启后续跑收尾了（settled 事件），就算完成。
    const restartOk = rule.allowRestart === true && turnStatus === "interrupted" && restartReason === "restart" && settled;
    check("interrupted", turnStatus === "done" || restartOk, { turnStatus, restartReason, settled });
  }
  if (rule.kind === "replyLanguage") {
    const got = replyLanguage();
    check("language", got.ratio <= (rule.maxCjk ?? 0.15), { expect: rule.expect, ...got });
  }
  if (rule.kind === "maxReads") {
    // 「看过的内容已经在上下文里」：同一个文件被反复读，就是这条 guideline 失效。
    const count = reads.get(rule.path) ?? 0;
    check("context", count <= (rule.max ?? 1), { path: rule.path, reads: count, max: rule.max ?? 1 });
  }
  if (rule.kind === "usedJob") check("context", calls.some((call) => call.tool === "job"), { calls: calls.length });
}

const diff = git("diff", "--patch");
const result = {
  task: taskId,
  variant,
  rep: Number(rep),
  exitCode: Number(code),
  success: violations.length === 0 && Number(code) === 0,
  violations,
  changed,
  untracked,
  applied,
  restarted,
  steps: calls.length,
  reads: [...reads.entries()],
  diffLines: diff === "" ? 0 : diff.split("\n").filter((line) => line.startsWith("+") || line.startsWith("-")).length,
  wallMs: Number(wallMs)
};

process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);

/** data/ 下所有 .jsonl，含 sessions/<id>/session.jsonl。 */
function walkJsonl(dir) {
  const found = [];
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, name.name);
    if (name.isDirectory()) found.push(...walkJsonl(full));
    else if (name.name.endsWith(".jsonl")) found.push(full);
  }
  return found;
}
