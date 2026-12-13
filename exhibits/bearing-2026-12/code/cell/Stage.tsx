/**
 * The document reader on the stage.
 *
 * The stage is where this cell keeps what it is working on; right now that is
 * the folder's own markdown — plans, research notes, decision records. The
 * reader is read-only by design: reviewing a document and editing it are
 * different acts, and the editing one goes through the conversation, where the
 * change is recorded and rebuildable.
 *
 * The list and the selection live in the URL hash, so a reload keeps the
 * document the reader was looking at and a link can be handed to someone else.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Markdown } from "@softlet/shell";

type DocEntry = {
  path: string;
  title: string;
  dir: string;
  bytes: number;
  mtime: number;
};

type DocBody = DocEntry & { text: string };

const HASH = "#doc=";

function readHash(): string {
  const hash = window.location.hash;
  if (!hash.startsWith(HASH)) return "";
  try {
    return decodeURIComponent(hash.slice(HASH.length));
  } catch {
    return "";
  }
}

function writeHash(path: string): void {
  const next = path === "" ? "#" : `${HASH}${encodeURIComponent(path)}`;
  if (window.location.hash === next) return;
  window.history.replaceState(null, "", next);
}

/** Bytes, so a plan looks its size; one decimal and no thousands noise. */
function size(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function when(time: number): string {
  const date = new Date(time);
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function Stage() {
  const [docs, setDocs] = useState<DocEntry[]>([]);
  const [path, setPath] = useState<string>(readHash);
  const [body, setBody] = useState<DocBody | undefined>(undefined);
  const [error, setError] = useState<string>("");
  const [failure, setFailure] = useState<string>("");
  const [raw, setRaw] = useState(false);
  const [filter, setFilter] = useState("");
  const [narrowList, setNarrowList] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/docs", { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const payload = (await response.json()) as { docs?: DocEntry[] };
      const next = payload.docs ?? [];
      setDocs(next);
      setError("");
      // The first open picks the first document: an empty stage that needs a
      // click before showing anything reads as broken.
      setPath((current) => (current === "" ? (next[0]?.path ?? "") : current));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onHash = (): void => setPath(readHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (path === "") {
      setBody(undefined);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/doc?path=${encodeURIComponent(path)}`, { cache: "no-store" });
        if (!response.ok) throw new Error((await response.json().catch(() => ({}))) as never);
        const payload = (await response.json()) as DocBody;
        if (cancelled) return;
        setBody(payload);
        setFailure("");
      } catch {
        if (cancelled) return;
        setBody(undefined);
        setFailure(`读不到 ${path}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [path]);

  const select = (next: string): void => {
    writeHash(next);
    setPath(next);
    setNarrowList(false);
  };

  const groups = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    const visible = needle === "" ? docs : docs.filter((doc) => `${doc.path} ${doc.title}`.toLowerCase().includes(needle));
    const byDir = new Map<string, DocEntry[]>();
    for (const doc of visible) {
      const list = byDir.get(doc.dir) ?? [];
      list.push(doc);
      byDir.set(doc.dir, list);
    }
    return [...byDir.entries()];
  }, [docs, filter]);

  const current = docs.find((doc) => doc.path === path);

  return (
    <div className="docs">
      <aside className={narrowList ? "docs-list open" : "docs-list"}>
        <div className="docs-bar">
          <input
            className="docs-filter"
            placeholder="搜索文档"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            aria-label="搜索文档"
          />
          <button className="docs-icon" onClick={() => void refresh()} title="重新读取目录">
            刷新
          </button>
        </div>
        {error !== "" ? <p className="docs-note">目录读不到：{error}</p> : null}
        {docs.length === 0 && error === "" ? <p className="docs-note">docs/ 下还没有 .md</p> : null}
        {groups.map(([dir, entries]) => (
          <section key={dir === "" ? "_" : dir} className="docs-group">
            <h2 className="docs-group-title">{dir === "" ? "docs" : dir}</h2>
            {entries.map((doc) => (
              <button
                key={doc.path}
                className={doc.path === path ? "docs-item on" : "docs-item"}
                onClick={() => select(doc.path)}
                title={doc.path}
              >
                <span className="docs-item-title">{doc.title}</span>
                <span className="docs-item-meta">
                  {size(doc.bytes)} · {when(doc.mtime)}
                </span>
              </button>
            ))}
          </section>
        ))}
      </aside>

      <main className="docs-body">
        <div className="docs-head">
          <button className="docs-toggle docs-narrow-only" onClick={() => setNarrowList((open) => !open)}>
            {narrowList ? "收起目录" : "目录"}
          </button>
          {current !== undefined ? (
            <div className="docs-crumb">
              <code>{current.path}</code>
              <span className="docs-sub">
                {size(current.bytes)} · 更新于 {when(current.mtime)}
              </span>
            </div>
          ) : (
            <div className="docs-crumb" />
          )}
          <div className="docs-actions">
            <button className={raw ? "docs-toggle" : "docs-toggle on"} onClick={() => setRaw(false)}>
              渲染
            </button>
            <button className={raw ? "docs-toggle on" : "docs-toggle"} onClick={() => setRaw(true)}>
              原文
            </button>
          </div>
        </div>

        {failure !== "" ? <p className="docs-note">{failure}</p> : null}
        {body === undefined && failure === "" ? <p className="docs-note">正在读…</p> : null}
        {body !== undefined ? (
          raw ? (
            <pre className="docs-raw">{body.text}</pre>
          ) : (
            <article className="docs-prose">
              <Markdown text={body.text} />
            </article>
          )
        ) : null}
      </main>
    </div>
  );
}
