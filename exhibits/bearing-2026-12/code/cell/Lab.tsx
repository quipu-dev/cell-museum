/**
 * 实验监测站：只读地看 `<lab-dir>` 里那一批 run。
 *
 * 三样东西：盘面（谁在跑、谁红了）、单场（对话、时间线、diff）、矩阵
 * （变体 × 任务的通过率）。没有写接口——能停容器的面板迟早会被当成调度器。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Markdown } from "@softlet/shell";

type RunStatus = "running" | "done" | "incomplete";

type RunSummary = {
  variant: string;
  task: string;
  rep: number;
  status: RunStatus;
  startedAt?: number;
  endedAt?: number;
  wallMs?: number;
  success?: boolean;
  violations?: Array<{ kind: string; detail?: unknown }>;
  steps?: number;
  changed?: string[];
  requests?: number;
  rateLimited?: number;
};

type Overview = {
  available: boolean;
  root?: string;
  runs: RunSummary[];
  counts: { running: number; done: number; incomplete: number };
  alerts: { rateLimited: number; failed: number };
};

type Health = { at: number; bootId?: string; revision?: number };

type Detail = RunSummary & {
  prompt?: string;
  health: Health[];
  errors: string[];
  stderr: string;
  diff: string;
  messages: Array<Record<string, unknown>>;
  messagesAvailable: boolean;
};

type MatrixRow = {
  variant: string;
  task: string;
  runs: number;
  passes: number;
  wallMs: number;
  steps: number;
  rateLimited: number;
};

const HASH = "#lab";

function readHash(): { variant: string; task: string; rep: number } | undefined {
  const hash = window.location.hash;
  if (!hash.startsWith(`${HASH}/`)) return undefined;
  const [variant, task, rep] = hash.slice(HASH.length + 1).split("/");
  const n = Number(rep);
  if (variant === undefined || task === undefined || !Number.isInteger(n)) return undefined;
  return { variant: decodeURIComponent(variant), task: decodeURIComponent(task), rep: n };
}

function writeHash(run: { variant: string; task: string; rep: number } | undefined): void {
  const next =
    run === undefined
      ? HASH
      : `${HASH}/${encodeURIComponent(run.variant)}/${encodeURIComponent(run.task)}/${run.rep}`;
  if (window.location.hash === next) return;
  window.history.replaceState(null, "", next);
}

function seconds(ms: number | undefined): string {
  if (ms === undefined || ms <= 0) return "—";
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)}s`;
}

function clock(time: number | undefined): string {
  if (time === undefined) return "";
  const date = new Date(time);
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function statusOf(run: RunSummary): { dot: string; label: string } {
  if (run.status === "running") return { dot: "run", label: "跑" };
  if (run.status !== "done") return { dot: "idle", label: "未完" };
  return run.success === true ? { dot: "ok", label: "过" } : { dot: "bad", label: "红" };
}

/** 违规里能一眼看懂的部分：越界的文件。 */
function violationText(run: RunSummary): string {
  return (run.violations ?? [])
    .map((violation) => {
      const outside = (violation.detail as { outside?: string[] } | undefined)?.outside;
      return outside !== undefined && outside.length > 0 ? `${violation.kind}: ${outside.join(", ")}` : violation.kind;
    })
    .join(" · ");
}

export function Lab() {
  const [overview, setOverview] = useState<Overview | undefined>(undefined);
  const [selected, setSelected] = useState(readHash);
  const [detail, setDetail] = useState<Detail | undefined>(undefined);
  const [tab, setTab] = useState<"runs" | "matrix">("runs");
  const [rows, setRows] = useState<MatrixRow[]>([]);
  const [failure, setFailure] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/lab/overview", { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      setOverview((await response.json()) as Overview);
      setFailure("");
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : String(cause));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    const onHash = (): void => setSelected(readHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // 矩阵是打开时算一次：它读所有 run，不值得为了一个格子每五秒重算。
  useEffect(() => {
    if (tab !== "matrix") return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/lab/matrix", { cache: "no-store" });
        const body = (await response.json()) as { rows?: MatrixRow[] };
        if (!cancelled) setRows(body.rows ?? []);
      } catch {
        if (!cancelled) setRows([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tab]);

  const running = selected === undefined ? false : findStatus(overview, selected) === "running";

  // 单场：running 时两秒一刷，看它一步步长出来；结束后停手（要再看就点刷新）。
  useEffect(() => {
    if (selected === undefined) {
      setDetail(undefined);
      return;
    }
    let cancelled = false;
    const load = async (): Promise<void> => {
      const query = `v=${encodeURIComponent(selected.variant)}&t=${encodeURIComponent(selected.task)}&n=${selected.rep}`;
      try {
        const response = await fetch(`/api/lab/run?${query}`, { cache: "no-store" });
        if (!response.ok) throw new Error(String(response.status));
        const body = (await response.json()) as Detail;
        if (!cancelled) {
          setDetail(body);
          setFailure("");
        }
      } catch (cause) {
        if (!cancelled) setFailure(cause instanceof Error ? cause.message : String(cause));
      }
    };
    void load();
    const timer = running ? window.setInterval(() => void load(), 2000) : undefined;
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [selected, running]);

  const groups = useMemo(() => {
    const map = new Map<string, RunSummary[]>();
    for (const run of overview?.runs ?? []) {
      map.set(run.variant, [...(map.get(run.variant) ?? []), run]);
    }
    return [...map.entries()];
  }, [overview]);

  const select = (run: RunSummary): void => {
    const next = { variant: run.variant, task: run.task, rep: run.rep };
    writeHash(next);
    setSelected(next);
  };

  if (overview !== undefined && !overview.available) {
    return (
      <div className="lab lab-empty">
        <p className="lab-note">
          读不到实验台。它应该在 <code><lab-dir></code>，或由 <code>BEARING_LAB</code> 指定。
        </p>
      </div>
    );
  }

  return (
    <div className="lab">
      <aside className="lab-side">
        <div className="lab-bar">
          <button className={tab === "runs" ? "lab-tab on" : "lab-tab"} onClick={() => setTab("runs")}>
            运行 {overview === undefined ? "" : `(${overview.counts.done + overview.counts.running})`}
          </button>
          <button className={tab === "matrix" ? "lab-tab on" : "lab-tab"} onClick={() => setTab("matrix")}>
            矩阵
          </button>
        </div>

        {overview !== undefined ? (
          <div className="lab-alerts">
            <span className={overview.counts.running > 0 ? "lab-chip run" : "lab-chip"}>
              在跑 {overview.counts.running}
            </span>
            <span className={overview.alerts.failed > 0 ? "lab-chip bad" : "lab-chip"}>
              红 {overview.alerts.failed}
            </span>
            <span className={overview.alerts.rateLimited > 0 ? "lab-chip bad" : "lab-chip"}>
              429 {overview.alerts.rateLimited}
            </span>
          </div>
        ) : null}

        {tab === "runs" ? (
          groups.map(([variant, runs]) => (
            <section key={variant} className="lab-group">
              <h2 className="lab-group-title">{variant}</h2>
              {runs.map((run) => {
                const state = statusOf(run);
                const active = selected !== undefined && selected.variant === run.variant && selected.task === run.task && selected.rep === run.rep;
                return (
                  <button key={`${run.task}-${run.rep}`} className={active ? "lab-run on" : "lab-run"} onClick={() => select(run)}>
                    <span className={`lab-dot ${state.dot}`} title={state.label} />
                    <span className="lab-run-name">
                      {run.task}/{run.rep}
                    </span>
                    <span className="lab-run-meta">
                      {run.status === "running" ? "…" : seconds(run.wallMs)}
                      {run.steps === undefined ? "" : ` · ${run.steps} 步`}
                      {run.rateLimited !== undefined && run.rateLimited > 0 ? ` · 429×${run.rateLimited}` : ""}
                    </span>
                  </button>
                );
              })}
            </section>
          ))
        ) : (
          <MatrixBoard rows={rows} onPick={(row) => select({ ...row, rep: 1 })} />
        )}
      </aside>

      <main className="lab-main">
        {failure !== "" ? <p className="lab-note">读不到：{failure}</p> : null}
        {selected === undefined ? (
          <p className="lab-note">左边选一个 run。盘面是「谁红了」，单场是「为什么」。</p>
        ) : detail === undefined ? (
          <p className="lab-note">正在读…</p>
        ) : (
          <RunView detail={detail} />
        )}
      </main>
    </div>
  );
}

function findStatus(overview: Overview | undefined, run: { variant: string; task: string; rep: number }): RunStatus | undefined {
  return overview?.runs.find((item) => item.variant === run.variant && item.task === run.task && item.rep === run.rep)?.status;
}

function MatrixBoard(props: { rows: MatrixRow[]; onPick: (row: MatrixRow) => void }) {
  const tasks = [...new Set(props.rows.map((row) => row.task))];
  const variants = [...new Set(props.rows.map((row) => row.variant))];
  if (props.rows.length === 0) return <p className="lab-note">还没有完成的 run。</p>;
  return (
    <div className="lab-matrix">
      <table>
        <thead>
          <tr>
            <th />
            {tasks.map((task) => (
              <th key={task}>{task}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {variants.map((variant) => (
            <tr key={variant}>
              <th>{variant}</th>
              {tasks.map((task) => {
                const row = props.rows.find((item) => item.variant === variant && item.task === task);
                if (row === undefined) return <td key={task} className="lab-cell empty">—</td>;
                const rate = row.runs === 0 ? 0 : row.passes / row.runs;
                return (
                  <td
                    key={task}
                    className={`lab-cell ${rate === 1 ? "ok" : rate === 0 ? "bad" : "mid"}`}
                    onClick={() => props.onPick(row)}
                    title={`${row.variant}/${row.task}：通过 ${row.passes}/${row.runs}，墙钟 ${seconds(row.wallMs)}，步数 ${row.steps}`}
                  >
                    {row.passes}/{row.runs}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RunView({ detail }: { detail: Detail }) {
  const state = statusOf(detail);
  return (
    <div className="lab-view">
      <header className="lab-head">
        <div className="lab-head-line">
          <span className={`lab-dot ${state.dot}`} />
          <strong>{detail.variant}</strong>
          <span className="lab-muted">
            {detail.task}/{detail.rep}
          </span>
          <span className="lab-muted">
            {seconds(detail.wallMs)} · {detail.steps ?? 0} 步
            {detail.requests === undefined ? "" : ` · ${detail.requests} 请求`}
            {detail.rateLimited !== undefined && detail.rateLimited > 0 ? ` · 429×${detail.rateLimited}` : ""}
          </span>
        </div>
        {detail.prompt !== undefined ? <p className="lab-prompt">{detail.prompt}</p> : null}
        {detail.violations !== undefined && detail.violations.length > 0 ? (
          <p className="lab-violation">{violationText(detail)}</p>
        ) : null}
      </header>

      <div className="lab-timeline">
        {detail.health.map((sample, index) => (
          <span key={`${sample.at}-${index}`} className="lab-chip">
            {clock(sample.at)} rev {sample.revision ?? "?"}
            {index > 0 && sample.bootId !== detail.health[index - 1]?.bootId ? " · 重启" : ""}
          </span>
        ))}
        {detail.health.length === 0 ? <span className="lab-chip">没有 health 采样</span> : null}
        {detail.errors.map((error, index) => (
          <span key={index} className="lab-chip bad">
            {error.slice(0, 120)}
          </span>
        ))}
      </div>

      <div className="lab-transcript">
        {detail.messagesAvailable ? (
          detail.messages.map((item, index) => <Message key={index} item={item} />)
        ) : (
          <p className="lab-note">{detail.status === "running" ? "会话还没写出来…" : "这个 run 没有留下会话。"}</p>
        )}
      </div>

      {detail.diff !== "" ? (
        <details className="lab-diff">
          <summary>改动（{detail.changed?.length ?? 0} 个文件）</summary>
          <pre>
            {detail.diff.split("\n").map((line, index) => (
              <span key={index} className={line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : ""}>
                {line}
                {"\n"}
              </span>
            ))}
          </pre>
        </details>
      ) : null}

      {detail.stderr !== "" ? (
        <details className="lab-diff">
          <summary>宿主日志（cell.err）</summary>
          <pre>{detail.stderr}</pre>
        </details>
      ) : null}
    </div>
  );
}

/** 会话记录已经是投影后的 items；这里只挑工具行与正文分别画。 */
function Message({ item }: { item: Record<string, unknown> }) {
  const kind = String(item.kind ?? "");
  if (kind === "user") return <div className="lab-msg user">{String(item.text ?? "")}</div>;
  if (kind === "assistant")
    return (
      <div className="lab-msg assistant">
        <Markdown text={String(item.text ?? "")} />
      </div>
    );
  if (kind === "thinking")
    return (
      <details className="lab-msg thinking">
        <summary>思考</summary>
        <p>{String(item.text ?? "")}</p>
      </details>
    );
  if (kind === "notice") return <div className="lab-msg notice">{String(item.text ?? "")}</div>;
  if (kind === "usage") return <div className="lab-msg usage">用量：{String(item.total ?? item.output ?? "?")}</div>;
  if (kind === "tool") {
    const name = String(item.name ?? "tool");
    if (item.phase === "call") {
      const args = (item.arguments ?? {}) as Record<string, unknown>;
      const preview =
        typeof args.command === "string"
          ? args.command
          : typeof args.path === "string"
            ? args.path
            : typeof args.text === "string"
              ? args.text.slice(0, 120)
              : JSON.stringify(args).slice(0, 120);
      return (
        <div className="lab-tool">
          <code>{name}</code>
          <span>{preview}</span>
        </div>
      );
    }
    return (
      <details className="lab-tool result">
        <summary>{name} 的结果</summary>
        <pre>{String(item.preview ?? "")}</pre>
      </details>
    );
  }
  return null;
}
