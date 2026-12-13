/**
 * The folder's own markdown, listed for the page to read.
 *
 * The reader is for what the cell writes down about itself: research notes,
 * plans, decision records. It is read-only and confined to `docs/` — a reader
 * has no business opening the source tree, and a viewer that can be pointed at
 * any path is a file-browser with a different name.
 *
 * No cache: the folder is small, the page asks once per open, and a document an
 * agent just edited must show up as edited.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";

export type DocEntry = {
  /** Path relative to `docs/`, forward slashes. */
  path: string;
  /** First markdown heading, or the file name without `.md`. */
  title: string;
  /** Directory relative to `docs/`; empty string for the root. */
  dir: string;
  bytes: number;
  mtime: number;
};

export type DocBody = DocEntry & { text: string };

/** Documents larger than this are listed but not served. */
export const MAX_DOC_BYTES = 512 * 1024;
/** Depth under `docs/`; the folder is two levels deep today. */
const MAX_DEPTH = 3;
/** How much of a file the list reads to find its title. */
const TITLE_BYTES = 4096;

export function docsRoot(cellRoot: string): string {
  return resolve(cellRoot, "docs");
}

export function listDocs(cellRoot: string): DocEntry[] {
  const root = docsRoot(cellRoot);
  const found: DocEntry[] = [];
  collect(root, root, 0, found);
  found.sort((a, b) => a.path.localeCompare(b.path, "en"));
  return found;
}

export function readDoc(cellRoot: string, rel: string): DocBody {
  const path = rel.trim();
  if (path === "") throw new Error("path_required");
  const root = docsRoot(cellRoot);
  const target = resolve(root, path);
  if (target === root || !target.startsWith(root + sep)) throw new Error("outside_docs");
  if (!target.endsWith(".md")) throw new Error("not_markdown");
  const stat = statSync(target);
  if (!stat.isFile()) throw new Error("not_a_file");
  if (stat.size > MAX_DOC_BYTES) throw new Error("too_large");
  const text = readFileSync(target, "utf8");
  return {
    path: relativePath(root, target),
    title: titleOf(text, target),
    dir: dirOf(root, target),
    bytes: stat.size,
    mtime: stat.mtimeMs,
    text
  };
}

function collect(root: string, dir: string, depth: number, out: DocEntry[]): void {
  if (depth > MAX_DEPTH) return;
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    if (name.startsWith(".")) continue;
    const target = join(dir, name);
    let stat;
    try {
      stat = statSync(target);
    } catch {
      continue;
    }
    if (stat.isDirectory()) {
      collect(root, target, depth + 1, out);
      continue;
    }
    if (!name.endsWith(".md")) continue;
    out.push({
      path: relativePath(root, target),
      title: titleOf(readHead(target), target),
      dir: dirOf(root, target),
      bytes: stat.size,
      mtime: stat.mtimeMs
    });
  }
}

function relativePath(root: string, target: string): string {
  return target.slice(root.length + 1).split(sep).join("/");
}

function dirOf(root: string, target: string): string {
  const path = relativePath(root, target);
  const cut = path.lastIndexOf("/");
  return cut === -1 ? "" : path.slice(0, cut);
}

/** Only the head of the file, so a 400 KB document does not cost a read. */
function readHead(target: string): string {
  try {
    const buffer = readFileSync(target);
    return buffer.subarray(0, TITLE_BYTES).toString("utf8");
  } catch {
    return "";
  }
}

/** The first ATX heading wins; a document without one is named by its file. */
function titleOf(text: string, target: string): string {
  const name = target.split(sep).pop() ?? target;
  for (const line of text.split("\n")) {
    const match = /^#[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(line.trim());
    if (match !== null) return match[1] ?? name;
  }
  return name.replace(/\.md$/, "");
}
