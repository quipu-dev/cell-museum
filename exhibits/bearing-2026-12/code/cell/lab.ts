/**
 * 实验台的数据面：把一个 run 目录读成页面能画的形状。
 *
 * 数据在 cell 之外（`<lab-dir>`），本文件只读它。边界是一条白名单形状，
 * 不是「任意路径」：`runs/<variant>/<task>/<rep>/` 下只有几个已知文件，
 * 会话只从 `work/data/sessions/<id>/session.jsonl` 出。
 *
 * 没有缓存：一个 run 在跑的时候，每次请求都该看到最新的那几行。
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve, sep } from "node:path";
import { historyItems, type HistoryItem } from "./history.js";

/** 一个 run 目录下的固定文件名；其余一律不读。 */
const RUN_FILES = new Set(["run.json", "result.json", "feed.log", "cell.err", "task.txt"]);
/** 名字只允许这套字符，任何 `..`、`/` 都会在这一步被挡掉。 */
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
/** 机器上的 run 上限：这不是集群。 */
const MAX_RUNS = 600;
/** 单个文本文件最多读这么多，超出只给尾部。 */
const MAX_TEXT_BYTES = 2 * 1024 * 1024;
/** 一次最多回这么多条消息，往上翻再要。 */
const MAX_MESSAGES = 400;

export type LabRunStatus = "running" | "done" | "incomplete";

export type LabRunSummary = {
  variant: string;
  task: string;
  rep: number;
  status: LabRunStatus;
  startedAt?: number;
  endedAt?: number;
  wallMs?: number;
  success?: boolean;
  violations?: Array<{ kind: string; detail?: unknown }>;
  steps?: number;
  changed?: string[];
  /** 网关记账：这个 run 发了多少请求、被 429 了几次。 */
  requests?: number;
  rateLimited?: number;
};

export type LabHealthSample = { at: number; bootId?: string; revision?: number };

export type LabRunDetail = LabRunSummary & {
  prompt?: string;
  health: LabHealthSample[];
  errors: string[];
  stderr: string;
  diff: string;
  messages: HistoryItem[];
  /** 会话还没写（run 刚起），与「写坏了」不是一回事。 */
  messagesAvailable: boolean;
};

export type LabMatrixRow = {
  variant: string;
  task: string;
  runs: number;
  passes: number;
  wallMs: number;
  steps: number;
  rateLimited: number;
};

export type LabOverview = {
  available: boolean;
  root?: string;
  runs: LabRunSummary[];
  counts: { running: number; done: number; incomplete: number };
  alerts: { rateLimited: number; failed: number };
};

export function labRoot(): string {
  const configured = process.env.BEARING_LAB;
  return configured !== undefined && configured.trim() !== "" ? resolve(configured) : join(homedir(), "bearing-lab");
}

function validName(value: string): boolean {
  return NAME.test(value);
}

/** 扫描根下的 run。目录不存在时返回空，不报错——lab 可以还没建。 */
export function listRuns(root = labRoot()): LabRunSummary[] {
  const runsDir = join(root, "runs");
  if (!existsSync(runsDir)) return [];
  const runs: LabRunSummary[] = [];
  for (const variant of safeReaddir(runsDir)) {
    if (!validName(variant)) continue;
    const variantDir = join(runsDir, variant);
    if (!isDir(variantDir)) continue;
    for (const task of safeReaddir(variantDir)) {
      if (!validName(task)) continue;
      const taskDir = join(variantDir, task);
      if (!isDir(taskDir)) continue;
      for (const rep of safeReaddir(taskDir)) {
        if (!/^[0-9]+$/.test(rep)) continue;
        const repDir = join(taskDir, rep);
        if (!isDir(repDir)) continue;
        runs.push(summarize(variant, task, Number(rep), repDir));
        if (runs.length >= MAX_RUNS) return sortRuns(runs);
      }
    }
  }
  return sortRuns(runs);
}

function sortRuns(runs: LabRunSummary[]): LabRunSummary[] {
  // running 置顶，其余按开始时间倒序。
  return runs.sort((a, b) => {
    const rank = (run: LabRunSummary): number => (run.status === "running" ? 0 : run.status === "done" ? 1 : 2);
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    return (b.startedAt ?? 0) - (a.startedAt ?? 0);
  });
}

function summarize(variant: string, task: string, rep: number, dir: string): LabRunSummary {
  const run = readJson(join(dir, "run.json"));
  const result = readJson(join(dir, "result.json"));
  const startedAt = number(run?.startedAt);
  const endedAt = number(run?.endedAt);
  const status: LabRunStatus =
    typeof result !== "undefined" ? "done" : typeof run !== "undefined" && run.status === "running" ? "running" : "incomplete";
  return {
    variant,
    task,
    rep,
    status,
    ...(startedAt === undefined ? {} : { startedAt }),
    ...(endedAt === undefined ? {} : { endedAt }),
    ...(number(result?.wallMs) === undefined ? {} : { wallMs: number(result?.wallMs) }),
    ...(typeof result?.success === "boolean" ? { success: result.success } : {}),
    ...(Array.isArray(result?.violations) ? { violations: result.violations as Array<{ kind: string; detail?: unknown }> } : {}),
    ...(number(result?.steps) === undefined ? {} : { steps: number(result?.steps) }),
    ...(Array.isArray(result?.changed) ? { changed: result.changed as string[] } : {})
  };
}

/** 一个 run 的全部可读面。路径不合法就是 `undefined`，不抛。 */
export function readRun(variant: string, task: string, rep: number, root = labRoot()): LabRunDetail | undefined {
  const dir = runDir(root, variant, task, rep);
  if (dir === undefined) return undefined;
  const summary = summarize(variant, task, rep, dir);
  const feed = readText(join(dir, "feed.log"));
  const parsed = parseFeed(feed);
  const session = readSession(dir);
  return {
    ...summary,
    ...(fileExists(dir, "task.txt") ? { prompt: readText(join(dir, "task.txt")).trim() } : {}),
    health: parsed.health,
    errors: parsed.errors,
    stderr: tail(readText(join(dir, "cell.err")), 4000),
    diff: tail(readDiff(dir), 60_000),
    messages: session.items,
    messagesAvailable: session.available
  };
}

/** 会话消息：给直播轮询用，比整份详情轻。 */
export function readMessages(variant: string, task: string, rep: number, root = labRoot()): HistoryItem[] | undefined {
  const dir = runDir(root, variant, task, rep);
  return dir === undefined ? undefined : readSession(dir).items;
}

export function matrix(root = labRoot()): LabMatrixRow[] {
  const runs = listRuns(root);
  const groups = new Map<string, LabRunSummary[]>();
  for (const run of runs) {
    const key = `${run.variant}\t${run.task}`;
    groups.set(key, [...(groups.get(key) ?? []), run]);
  }
  return [...groups.entries()]
    .map(([key, list]) => {
      const [variant = "", task = ""] = key.split("\t");
      const done = list.filter((run) => run.status === "done");
      const median = (values: number[]): number =>
        values.length === 0 ? 0 : [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
      return {
        variant,
        task,
        runs: list.length,
        passes: done.filter((run) => run.success === true).length,
        wallMs: median(done.map((run) => run.wallMs ?? 0)),
        steps: median(done.map((run) => run.steps ?? 0)),
        rateLimited: list.reduce((sum, run) => sum + (run.rateLimited ?? 0), 0)
      };
    })
    .sort((a, b) => (a.variant === b.variant ? a.task.localeCompare(b.task) : a.variant.localeCompare(b.variant)));
}

export function overview(root = labRoot()): LabOverview {
  const available = existsSync(join(root, "runs"));
  if (!available) return { available: false, runs: [], counts: { running: 0, done: 0, incomplete: 0 }, alerts: { rateLimited: 0, failed: 0 } };
  const runs = listRuns(root);
  const gateway = readGateway(root);
  for (const run of runs) {
    const entry = gateway.get(runId(run));
    if (entry === undefined) continue;
    run.requests = entry.requests;
    run.rateLimited = entry.rateLimited;
  }
  return {
    available: true,
    root,
    runs,
    counts: {
      running: runs.filter((run) => run.status === "running").length,
      done: runs.filter((run) => run.status === "done").length,
      incomplete: runs.filter((run) => run.status === "incomplete").length
    },
    alerts: {
      rateLimited: runs.reduce((sum, run) => sum + (run.rateLimited ?? 0), 0),
      failed: runs.filter((run) => run.status === "done" && run.success === false).length
    }
  };
}

/** 网关把 run 写在假 key 里：`lab-bear-<variant>-<task>-<rep>`。 */
export function runId(run: { variant: string; task: string; rep: number }): string {
  return `bear-${run.variant}-${run.task}-${run.rep}`;
}

type GatewayEntry = { requests: number; rateLimited: number };

/** 网关记账的尾部窗口；文件可以很大，只读最后一段。 */
function readGateway(root: string): Map<string, GatewayEntry> {
  const entries = new Map<string, GatewayEntry>();
  const path = join(root, ".build", "gateway.jsonl");
  if (!existsSync(path)) return entries;
  for (const line of tail(readText(path), 4 * 1024 * 1024).split("\n")) {
    if (line.trim() === "") continue;
    let record: Record<string, unknown>;
    try {
      record = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    const run = typeof record.run === "string" ? record.run : "";
    if (run === "") continue;
    const entry = entries.get(run) ?? { requests: 0, rateLimited: 0 };
    entry.requests += 1;
    if (record.status === 429) entry.rateLimited += 1;
    entries.set(run, entry);
  }
  return entries;
}

function parseFeed(text: string): { health: LabHealthSample[]; errors: string[] } {
  const health: LabHealthSample[] = [];
  const errors: string[] = [];
  for (const line of text.split("\n")) {
    if (!line.startsWith("{")) continue;
    let event: Record<string, unknown>;
    try {
      event = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    if (event.t === "health") {
      health.push({
        at: number(event.at) ?? 0,
        ...(typeof event.bootId === "string" ? { bootId: event.bootId } : {}),
        ...(typeof event.revision === "number" ? { revision: event.revision } : {})
      });
    }
    if (event.t === "fatal" || event.t === "error" || event.t === "chat-status" && event.status !== 200) {
      errors.push(typeof event.error === "string" ? event.error : JSON.stringify(event).slice(0, 300));
    }
  }
  return { health, errors };
}

function readSession(dir: string): { items: HistoryItem[]; available: boolean } {
  const root = join(dir, "work", "data", "sessions");
  if (!existsSync(root)) return { items: [], available: false };
  // 一个 run 只有一个会话；有多个时取最后写入的那个。
  const candidates = safeReaddir(root)
    .filter((name) => validName(name))
    .map((name) => join(root, name, "session.jsonl"))
    .filter((path) => existsSync(path))
    .map((path) => ({ path, mtime: statSync(path).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  const file = candidates[0];
  if (file === undefined) return { items: [], available: false };

  const text = readText(file.path);
  const records = [];
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    try {
      records.push(JSON.parse(line));
    } catch {
      // 半行不算
    }
  }
  const items = historyItems(records as never);
  return { items: items.slice(-MAX_MESSAGES), available: items.length > 0 };
}

function runDir(root: string, variant: string, task: string, rep: number): string | undefined {
  if (!validName(variant) || !validName(task) || !Number.isInteger(rep) || rep < 0) return undefined;
  const runsDir = resolve(root, "runs");
  const dir = resolve(runsDir, variant, task, String(rep));
  if (!dir.startsWith(runsDir + sep)) return undefined;
  if (!isDir(dir)) return undefined;
  return dir;
}

/** work 的 diff：判据用了同一个来源，页面看到的和判据看到的必须一致。 */
function readDiff(dir: string): string {
  const work = join(dir, "work");
  if (!isDir(work)) return "";
  try {
    return execFileSync("git", ["-C", work, "diff", "--patch"], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  } catch {
    return "";
  }
}

function readJson(path: string): Record<string, unknown> | undefined {
  if (!existsSync(path)) return undefined;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as unknown;
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

function readText(path: string): string {
  if (!existsSync(path)) return "";
  try {
    const stat = statSync(path);
    if (stat.size <= MAX_TEXT_BYTES) return readFileSync(path, "utf8");
    const buffer = readFileSync(path);
    return buffer.subarray(buffer.length - MAX_TEXT_BYTES).toString("utf8");
  } catch {
    return "";
  }
}

function fileExists(dir: string, name: string): boolean {
  return RUN_FILES.has(name) && existsSync(join(dir, name));
}

function tail(text: string, limit: number): string {
  return text.length <= limit ? text : `…\n${text.slice(text.length - limit)}`;
}

function safeReaddir(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

function isDir(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function number(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
