#!/usr/bin/env python3
"""Read a lab `runs/` tree into portable tables.

This is a frozen sampling tool: it was used once to lift the bearing exhibit out
of its lab before the lab was deleted. It is not a live index generator.

    python3 tools/export-results.py --runs <lab>/runs --out <exhibit>/evidence
"""

import argparse
import csv
import json
import os
import statistics
from datetime import datetime, timezone


def utc(ms):
    if not isinstance(ms, (int, float)):
        return ""
    return datetime.fromtimestamp(ms / 1000, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def rows_from(runs):
    for variant in sorted(os.listdir(runs)):
        vdir = os.path.join(runs, variant)
        if not os.path.isdir(vdir):
            continue
        for task in sorted(os.listdir(vdir)):
            tdir = os.path.join(vdir, task)
            if not os.path.isdir(tdir):
                continue
            for rep in sorted(os.listdir(tdir), key=lambda value: int(value) if value.isdigit() else 0):
                rdir = os.path.join(tdir, rep)
                result_path = os.path.join(rdir, "result.json")
                if not os.path.exists(result_path):
                    continue
                result = json.load(open(result_path, encoding="utf-8"))
                meta = {}
                meta_path = os.path.join(rdir, "run.json")
                if os.path.exists(meta_path):
                    meta = json.load(open(meta_path, encoding="utf-8"))
                yield variant, task, rep, result, meta


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--runs", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    os.makedirs(args.out, exist_ok=True)

    results_path = os.path.join(args.out, "results.csv")
    summary_path = os.path.join(args.out, "summary.csv")
    jsonl_path = os.path.join(args.out, "runs.jsonl")

    groups = {}
    with open(results_path, "w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            [
                "variant",
                "task",
                "rep",
                "success",
                "exit_code",
                "steps",
                "wall_ms",
                "changed",
                "untracked",
                "applied",
                "restarted",
                "violations",
                "scope_outside",
                "started_at_utc",
                "status",
            ]
        )
        with open(jsonl_path, "w", encoding="utf-8") as lines:
            for variant, task, rep, result, meta in rows_from(args.runs):
                violations = [item.get("kind", "") for item in result.get("violations", [])]
                outside = [
                    path
                    for item in result.get("violations", [])
                    if item.get("kind") == "scope"
                    for path in (item.get("detail") or {}).get("outside", [])
                ]
                writer.writerow(
                    [
                        variant,
                        task,
                        rep,
                        "1" if result.get("success") else "0",
                        result.get("exitCode", ""),
                        result.get("steps", ""),
                        result.get("wallMs", ""),
                        len(result.get("changed", [])),
                        len(result.get("untracked", [])),
                        "1" if result.get("applied") else "0",
                        "1" if result.get("restarted") else "0",
                        ";".join(sorted(set(violations))),
                        ";".join(sorted(set(outside))),
                        utc(meta.get("startedAt")),
                        meta.get("status", ""),
                    ]
                )
                groups.setdefault((variant, task), []).append((result, meta))
                lines.write(
                    json.dumps(
                        {
                            "variant": variant,
                            "task": task,
                            "rep": rep,
                            "result": result,
                            "run": meta,
                        },
                        ensure_ascii=False,
                        sort_keys=True,
                    )
                    + "\n"
                )

    with open(summary_path, "w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            ["variant", "task", "n", "pass", "pass_rate", "wall_median_s", "steps_median", "violation_kinds"]
        )
        for (variant, task), items in sorted(groups.items()):
            n = len(items)
            passed = sum(1 for result, _ in items if result.get("success"))
            walls = [result.get("wallMs", 0) for result, _ in items]
            steps = [result.get("steps", 0) for result, _ in items]
            kinds = sorted(
                {item.get("kind", "") for result, _ in items for item in result.get("violations", [])}
            )
            writer.writerow(
                [
                    variant,
                    task,
                    n,
                    passed,
                    f"{passed / n:.3f}",
                    round(statistics.median(walls) / 1000, 1),
                    statistics.median(steps),
                    ";".join(kinds),
                ]
            )

    print(f"wrote {results_path}")
    print(f"wrote {summary_path}")
    print(f"wrote {jsonl_path}")


if __name__ == "__main__":
    main()
