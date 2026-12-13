#!/usr/bin/env node
/**
 * 容器内的喂食器：起 cell、把一条任务送进去、盯着 `/health`、收工。
 *
 * 它只认识 prompt，不认识判据——判据在宿主的 judge 里，agent 摸不到。
 * 输出是 JSONL，走 stdout，由 runner 落到 runs/<v>/<t>/<n>/feed.log：
 * agent 改不了 stdout，所以这份日志是可信的取证材料。
 *
 * `/health` 要**从头盯到尾**：`revision` 涨了说明它 apply 过，`bootId` 变了
 * 说明它重启过。只采样到「起来了」就停手，这两个判据会永远是 false。
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";

let port = process.env.BEARING_PORT ?? "4319";
const taskFile = process.env.BEARING_TASK ?? "/lab/task.txt";
const text = readFileSync(taskFile, "utf8").trim();
const SAMPLE_MS = Number(process.env.BEARING_SAMPLE_MS ?? 1200);

const say = (event) => console.log(JSON.stringify({ at: Date.now(), ...event }));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// cell 的 stdout/stderr 走 stderr，不污染 JSONL。
const cell = spawn("node", ["/cell/start.js"], {
  cwd: "/cell",
  stdio: ["ignore", "pipe", "pipe"]
});
cell.stdout.on("data", (chunk) => process.stderr.write(`[cell] ${chunk}`));
cell.stderr.on("data", (chunk) => process.stderr.write(`[cell] ${chunk}`));
cell.on("exit", (code, signal) => say({ t: "cell-exit", code, signal }));

let stop = false;
let timer;
process.on("SIGTERM", () => {
  stop = true;
  if (timer !== undefined) clearInterval(timer);
  cell.kill("SIGTERM");
  setTimeout(() => process.exit(0), 3000);
});

let lastBoot;
let lastRevision;

/** 只记录变化，所以日志是「代数与修订」的时间线，不是心跳噪声。 */
function sample(health) {
  if (health.bootId === lastBoot && health.revision === lastRevision) return;
  say({ t: "health", bootId: health.bootId, revision: health.revision });
  lastBoot = health.bootId;
  lastRevision = health.revision;
}

/** cell 可能被 restart 到另一个端口（任务就是改端口时会这样）：跟着 config.json 走。 */
function followPort() {
  try {
    const next = JSON.parse(readFileSync("/cell/config.json", "utf8")).port;
    if (typeof next === "number" && next !== Number(port)) {
      say({ t: "port-change", from: Number(port), to: next });
      port = String(next);
    }
  } catch {
    // 配置读不到就维持原端口
  }
}

async function readHealth() {
  const response = await fetch(`http://127.0.0.1:${port}/health`, { cache: "no-store" });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

/** 等它起来。这一等不算采样；采样靠后面的定时器。 */
async function waitUp() {
  for (let i = 0; i < 180 && !stop; i += 1) {
    followPort();
    try {
      const health = await readHealth();
      if (health.bootId !== undefined) return health;
    } catch {
      // 还没起来
    }
    await sleep(1000);
  }
  throw new Error("cell 没有在 180 秒内起来");
}

/**
 * 等到宿主上没有回合在跑。restart 之后新进程会接管被切断的回合，所以这一等
 * 既是收尾也是验证：连得上、而且 `running` 为 false，才算这一轮真的结束了。
 */
async function waitSettled() {
  let seen;
  for (let i = 0; i < 240 && !stop; i += 1) {
    followPort();
    try {
      const health = await readHealth();
      seen = health;
      if (health.running !== true) return health;
    } catch {
      // 某一代正在退场
    }
    await sleep(1000);
  }
  return seen;
}

async function main() {
  const health = await waitUp();
  sample(health);

  // 从现在到收工，一直在看。
  timer = setInterval(() => {
    if (stop) return;
    void readHealth()
      .then(sample)
      .catch(() => {
        // 连不上多半是某一代正在退场（restart）：看一眼新端口再来。
        followPort();
      });
  }, SAMPLE_MS);

  say({ t: "task", text });
  const response = await fetch(`http://127.0.0.1:${port}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text })
  });
  say({ t: "chat-status", status: response.status });
  if (!response.ok) {
    say({ t: "error", body: await response.text() });
    return;
  }
  // 原样落 SSE：usage、工具调用、错误都在里面，宿主侧解析。
  for await (const chunk of response.body) process.stdout.write(chunk);
  say({ t: "turn-end" });

  // 回合可能被 restart 打断，续跑发生在下一代进程里：等它落地再收工。
  const resumed = await waitSettled();
  say({ t: "settled", bootId: resumed?.bootId, revision: resumed?.revision });

  // 收尾前再取一次，把最后一个 revision / bootId 抓住。
  try {
    sample(await readHealth());
  } catch {
    // 它可能已经退出
  }
}

main()
  .catch((error) => {
    say({ t: "fatal", error: String(error) });
    // 失败必须让容器退出码非零：judge 只看得到退出码和 JSONL。
    process.exitCode = 1;
  })
  .finally(() => {
    stop = true;
    if (timer !== undefined) clearInterval(timer);
    cell.kill("SIGTERM");
    setTimeout(() => process.exit(process.exitCode ?? 0), 1500);
  });
