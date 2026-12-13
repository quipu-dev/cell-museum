#!/usr/bin/env node
/**
 * 网关：容器里唯一能打到模型 API 的路径。
 *
 * 容器里的 key 是废票（`lab-<run>`），真 key 只在这里。所以 agent 想用模型
 * 就必须经过这里——不是靠网络白名单，是靠「没钥匙开不了门」。
 *
 * 只做三件事：换 key、转发、记账。不做内容改写，不做重试。
 *
 *   BEARING_UPSTREAM=https://host/v1  BEARING_KEY=<key>  node gateway.mjs
 */
import { appendFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname } from "node:path";
import { Readable } from "node:stream";

const upstream = (process.env.BEARING_UPSTREAM ?? "").replace(/\/+$/, "");
const key = process.env.BEARING_KEY ?? "";
const port = Number(process.env.BEARING_GATEWAY_PORT ?? 8899);
/** 每个请求一行，监测站据此把 429 归因到具体哪一次 run。 */
const ledger = process.env.BEARING_LEDGER ?? "";
/** 超过这个大小就轮转一次，实验台不负责长期存储。 */
const LEDGER_MAX = 32 * 1024 * 1024;

if (ledger !== "") {
  mkdirSync(dirname(ledger), { recursive: true });
  try {
    if (statSync(ledger).size > LEDGER_MAX) renameSync(ledger, `${ledger}.old`);
  } catch {
    // 还没有这个文件
  }
}

/** 容器里的 key 是 `lab-<runId>`：假票同时是 run 的身份。 */
function runOf(req) {
  const header = req.headers.authorization ?? "";
  const key = header.replace(/^Bearer\s+/i, "");
  return key.startsWith("lab-") ? key.slice(4) : "";
}

if (upstream === "" || key === "") {
  console.error("需要 BEARING_UPSTREAM 与 BEARING_KEY");
  process.exit(1);
}

const stats = { requests: 0, failed: 0, rejected: 0, since: Date.now() };

const server = createServer(async (req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, ...stats }));
    return;
  }

  // cell 的 baseURL 是 http://host.containers.internal:8899/v1，所以这里剥掉 /v1。
  const path = (req.url ?? "/").replace(/^\/v1(?=\/|$)/, "");
  const target = `${upstream}${path}`;

  const body = await readBody(req);
  const headers = {
    "content-type": req.headers["content-type"] ?? "application/json",
    authorization: `Bearer ${key}`,
    accept: req.headers.accept ?? "application/json"
  };

  stats.requests += 1;
  const started = Date.now();
  try {
    const answer = await fetch(target, {
      method: req.method,
      headers,
      body: body.length === 0 ? undefined : body,
      duplex: "half"
    });
    record({ run: runOf(req), status: answer.status, ms: Date.now() - started });
    // 把上游的响应原样流回去：SSE 的时序是实验指标的一部分，不能缓冲。
    res.writeHead(answer.status, {
      "content-type": answer.headers.get("content-type") ?? "application/json",
      "cache-control": "no-store"
    });
    if (answer.body === null) {
      res.end();
      return;
    }
    Readable.fromWeb(answer.body).pipe(res);
  } catch (error) {
    stats.failed += 1;
    record({ run: runOf(req), status: 0, ms: Date.now() - started, error: String(error).slice(0, 120) });
    if (!res.headersSent) res.writeHead(502, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: String(error) }));
  }
});

server.listen(port, "127.0.0.1", () => {
  console.error(`gateway: 127.0.0.1:${port} → ${upstream}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    console.error(`gateway: ${JSON.stringify(stats)}`);
    process.exit(0);
  });
}

/** 记账是尽力而为：写不进去不能让一次对话失败。 */
function record(entry) {
  if (ledger === "") return;
  try {
    appendFileSync(ledger, `${JSON.stringify({ at: Date.now(), ...entry })}\n`);
  } catch {
    // 忽略
  }
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}
