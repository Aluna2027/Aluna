#!/usr/bin/env python3
"""Derive PR54 execution bodies without editing their historical sources."""

import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "supabase/migrations"
HERE = Path(__file__).resolve().parent
DERIVED = HERE / "derived"
MANIFEST = HERE / "manifest.json"
EXPECTED = 38


def sha(data):
    return hashlib.sha256(data).hexdigest()


def statements(sql):
    """Return top-level semicolon spans; ignore strings, comments and dollar bodies."""
    spans = []
    i = start = 0
    state = "code"
    depth = 0
    tag = ""
    while i < len(sql):
        c = sql[i]
        n = sql[i + 1] if i + 1 < len(sql) else ""
        if state == "code":
            if c == "-" and n == "-":
                state = "line"; i += 2; continue
            if c == "/" and n == "*":
                state = "block"; depth = 1; i += 2; continue
            if c == "'":
                state = "single"; i += 1; continue
            if c == '"':
                state = "double"; i += 1; continue
            if c == "$":
                match = re.match(r"\$[A-Za-z_][A-Za-z_0-9]*\$|\$\$", sql[i:])
                if match:
                    tag = match.group(); state = "dollar"; i += len(tag); continue
            if c == ";":
                spans.append((start, i + 1)); start = i + 1
        elif state == "line":
            if c == "\n": state = "code"
        elif state == "block":
            if c == "/" and n == "*": depth += 1; i += 2; continue
            if c == "*" and n == "/":
                depth -= 1; i += 2
                if depth == 0: state = "code"
                continue
        elif state in ("single", "double"):
            quote = "'" if state == "single" else '"'
            if c == quote and n == quote: i += 2; continue
            if c == quote: state = "code"
        elif state == "dollar":
            if sql.startswith(tag, i):
                i += len(tag); state = "code"; continue
        i += 1
    if state not in ("code", "line"):
        raise ValueError(f"Unterminated SQL lexical state: {state}")
    if sql[start:].strip() and not re.fullmatch(r"(?:\s|--[^\n]*(?:\n|$)|/\*[\s\S]*?\*/)*", sql[start:]):
        raise ValueError("SQL after final semicolon")
    return spans


def statement_head(text):
    text = re.sub(r"\A(?:\s|--[^\n]*(?:\n|$)|/\*[\s\S]*?\*/)*", "", text)
    return text.strip().lower()


def derive(source):
    sql = source.decode("utf-8")
    spans = statements(sql)
    heads = [statement_head(sql[a:b]) for a, b in spans]
    if len(heads) < 3 or heads[0] != "begin;" or heads[-1] != "commit;":
        raise ValueError("Expected one outer BEGIN and COMMIT")
    forbidden = re.compile(r"^(?:begin|start\s+transaction|commit|end|rollback|savepoint|release\s+savepoint|set\s+local|set\s+transaction|create\s+(?:temp|temporary)\b)", re.I)
    if any(forbidden.match(head) for head in heads[1:-1]):
        raise ValueError("Nested or transaction-dependent top-level statement")
    # Remove only the two complete transaction-control lines. The rest is byte-exact.
    lines = sql.splitlines(keepends=True)
    boundary_lines = [i for i, line in enumerate(lines) if line.strip().lower() in ("begin;", "commit;")]
    if len(boundary_lines) != 2 or lines[boundary_lines[0]].strip().lower() != "begin;" or lines[boundary_lines[1]].strip().lower() != "commit;":
        raise ValueError("Transaction boundary lines are ambiguous")
    derived = "".join(line for i, line in enumerate(lines) if i not in boundary_lines)
    if [statement_head(derived[a:b]) for a, b in statements(derived)] != heads[1:-1]:
        raise ValueError("Top-level statement sequence changed")
    if len(statements(derived)) != len(spans) - 2:
        raise ValueError("Statement count changed unexpectedly")
    return derived.encode("utf-8"), len(spans) - 2


def main():
    files = sorted(SOURCE.glob("*pr54*.sql"))
    if len(files) != EXPECTED:
        raise SystemExit(f"Expected {EXPECTED} source files, found {len(files)}")
    DERIVED.mkdir(parents=True, exist_ok=True)
    rows = []
    for path in files:
        original = path.read_bytes()
        body, count = derive(original)
        (DERIVED / path.name).write_bytes(body)
        rows.append({"version": path.name.split("_", 1)[0], "name": path.stem.split("_", 1)[1],
                     "filename": path.name, "source_sha256": sha(original), "derived_sha256": sha(body),
                     "statements_after_removal": count,
                     "transformation": "remove sole migration-level BEGIN; and final COMMIT; lines only"})
    MANIFEST.write_text(json.dumps({"base_candidate_commit": "d037ce5d5d66165fa22144df47343ce5f3d77ac5",
                                    "correction": "20261218114000_pr54_retention_worker_endpoint_guard.sql",
                                    "count": EXPECTED, "migrations": rows}, indent=2) + "\n")
    print(f"Validated {len(rows)} migrations; wrote {MANIFEST}")


if __name__ == "__main__":
    main()
