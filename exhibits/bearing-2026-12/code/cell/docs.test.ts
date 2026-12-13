import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { listDocs, readDoc } from "./docs.js";

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "cell-docs-"));
  for (const [path, text] of Object.entries(files)) {
    const target = join(root, "docs", path);
    mkdirSync(join(target, ".."), { recursive: true });
    writeFileSync(target, text);
  }
  return root;
}

const roots: string[] = [];
function cell(files: Record<string, string>): string {
  const root = fixture(files);
  roots.push(root);
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("document list", () => {
  it("lists markdown under docs/ with its heading as the title", () => {
    const root = cell({
      "plan.md": "# 承重\n\n正文",
      "research/bearing.md": "# 承重实验\n",
      "notes.txt": "not markdown",
      ".hidden.md": "# hidden"
    });
    expect(listDocs(root)).toEqual([
      expect.objectContaining({ path: "plan.md", title: "承重", dir: "" }),
      expect.objectContaining({ path: "research/bearing.md", title: "承重实验", dir: "research" })
    ]);
  });

  it("names a document by its file when it has no heading", () => {
    const root = cell({ "plain.md": "没有标题\n" });
    expect(listDocs(root)[0]?.title).toBe("plain");
  });

  it("returns nothing when docs/ is absent", () => {
    const root = mkdtempSync(join(tmpdir(), "cell-docs-"));
    roots.push(root);
    expect(listDocs(root)).toEqual([]);
  });
});

describe("document body", () => {
  it("serves the text and its metadata", () => {
    const root = cell({ "research/bearing.md": "# 承重\n\n七天。" });
    const body = readDoc(root, "research/bearing.md");
    expect(body.text).toContain("七天。");
    expect(body).toMatchObject({ path: "research/bearing.md", title: "承重", dir: "research" });
  });

  it("refuses a path outside docs/", () => {
    const root = cell({ "plan.md": "# plan" });
    expect(() => readDoc(root, "../agent.json")).toThrow("outside_docs");
    expect(() => readDoc(root, "/etc/passwd")).toThrow("outside_docs");
  });

  it("refuses anything that is not markdown", () => {
    const root = cell({ "plan.md": "# plan", "notes.txt": "x" });
    expect(() => readDoc(root, "notes.txt")).toThrow("not_markdown");
  });

  it("requires a path", () => {
    const root = cell({ "plan.md": "# plan" });
    expect(() => readDoc(root, "  ")).toThrow("path_required");
  });
});
