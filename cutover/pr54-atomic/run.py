#!/usr/bin/env python3
"""Run exact derived PR54 SQL and its Supabase ledger row in one transaction.

This program does not connect by itself. It requires an operator-supplied psql
connection. Production use is deliberately restricted to the direct project host.
"""

import argparse
import base64
import hashlib
import json
import os
import subprocess
from pathlib import Path
from urllib.parse import urlparse

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[1] / "supabase/migrations"
PROJECT = "zujkasvuxrleisbsnrxv"


def quote(value):
    return "'" + value.replace("'", "''") + "'"


def hashed(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def sql_for(row, expected_count, expected_last, body, original):
    version, name = row["version"], row["name"]
    encoded = base64.b64encode(original).decode("ascii")
    original_sql = f"convert_from(decode('{encoded}', 'base64'), 'UTF8')"
    scheduler_guard = ""
    if version == "20261218100000":
        scheduler_guard = """\n  IF NOT EXISTS (SELECT 1 FROM public.aluna_retention_scheduler_control WHERE singleton AND enabled = false)
  THEN RAISE EXCEPTION 'Retention scheduler unexpectedly enabled'; END IF;"""
    if version == "20261218114000":
        scheduler_guard = """\n  IF NOT EXISTS (SELECT 1 FROM public.aluna_retention_scheduler_control WHERE singleton AND enabled = false)
     OR position('djqeobultuhpknunqgyc' in pg_get_functiondef('public.aluna_enqueue_retention_worker()'::regprocedure)) <> 0
  THEN RAISE EXCEPTION 'Retention endpoint guard not installed or scheduler enabled'; END IF;"""
    # psql -1 owns BEGIN/COMMIT and ON_ERROR_STOP rolls back on any error.
    return f"""SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';
SELECT pg_advisory_xact_lock(540054);
DO $preflight$
BEGIN
  IF (SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'supabase_migrations' AND table_name = 'schema_migrations'
        AND ((column_name = 'version' AND data_type = 'text')
          OR (column_name = 'name' AND data_type = 'text')
          OR (column_name = 'statements' AND data_type = 'ARRAY' AND udt_name = '_text'))) <> 3
     OR NOT EXISTS (
       SELECT 1 FROM pg_constraint c
       WHERE c.conrelid = 'supabase_migrations.schema_migrations'::regclass
         AND c.contype = 'p' AND pg_get_constraintdef(c.oid) = 'PRIMARY KEY (version)'
     )
  THEN RAISE EXCEPTION 'Supabase migration ledger schema mismatch'; END IF;
  IF (SELECT count(*) FROM supabase_migrations.schema_migrations) <> {expected_count}
     OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM {quote(expected_last)}
     OR EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = {quote(version)})
  THEN RAISE EXCEPTION 'PR54 migration ledger baseline mismatch before {version}'; END IF;
END
$preflight$;
{body.decode('utf-8')}
INSERT INTO supabase_migrations.schema_migrations(version, name, statements)
VALUES ({quote(version)}, {quote(name)}, ARRAY[{original_sql}]);
DO $postflight$
BEGIN
  IF (SELECT count(*) FROM supabase_migrations.schema_migrations) <> {expected_count + 1}
     OR NOT EXISTS (
       SELECT 1 FROM supabase_migrations.schema_migrations
       WHERE version = {quote(version)} AND name = {quote(name)}
         AND array_length(statements, 1) = 1 AND statements[1] = {original_sql}
     )
  THEN RAISE EXCEPTION 'PR54 migration registration mismatch after {version}'; END IF;{scheduler_guard}
END
$postflight$;
"""


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--version", help="Run exactly one approved version")
    parser.add_argument("--all", action="store_true", help="Run all 38 versions in order")
    parser.add_argument("--scheduler-group", action="store_true", help="Run the final seven versions atomically after the first 31")
    parser.add_argument("--psql", default="psql", help="Path to trusted psql executable")
    parser.add_argument("--local-test", action="store_true", help="Disposable local database only")
    parser.add_argument("--baseline-count", type=int, default=83)
    parser.add_argument("--baseline-last", default="20261124130000")
    args = parser.parse_args()
    if sum((bool(args.version), args.all, args.scheduler_group)) != 1:
        parser.error("Select exactly one of --version, --all or --scheduler-group")
    if not args.local_test and (args.baseline_count != 83 or args.baseline_last != "20261124130000"):
        parser.error("Production baseline is fixed at 83 / 20261124130000")

    manifest = json.loads((HERE / "manifest.json").read_text())
    rows = manifest["migrations"]
    if (manifest["base_candidate_commit"] != "d037ce5d5d66165fa22144df47343ce5f3d77ac5"
        or manifest["correction"] != "20261218114000_pr54_retention_worker_endpoint_guard.sql"
        or manifest["count"] != 38 or len(rows) != 38):
        raise SystemExit("Manifest is not the reviewed 38-file set")
    versions = [row["version"] for row in rows]
    if versions != sorted(set(versions)) or versions[0] != "20261205090000" or versions[-1] != "20261218114000":
        raise SystemExit("Manifest ordering or endpoints changed")
    if args.version and args.version not in versions:
        raise SystemExit("Version not in approved manifest")
    for row in rows:
        if hashed(SOURCE / row["filename"]) != row["source_sha256"]:
            raise SystemExit(f"Source hash mismatch: {row['filename']}")
        if hashed(HERE / "derived" / row["filename"]) != row["derived_sha256"]:
            raise SystemExit(f"Derived hash mismatch: {row['filename']}")

    command = [args.psql, "-X", "-v", "ON_ERROR_STOP=1", "-1", "-f", "-"]
    if not args.local_test:
        dsn = os.environ.get("PR54_PRODUCTION_DATABASE_URL", "")
        parsed = urlparse(dsn)
        if parsed.scheme not in ("postgres", "postgresql") or parsed.hostname != f"db.{PROJECT}.supabase.co":
            raise SystemExit("Refusing connection: direct Production project hostname does not match")
        if "sslmode=verify-full" not in parsed.query:
            raise SystemExit("Refusing connection: sslmode=verify-full is required")
        command.extend(["--dbname", dsn])
    cluster_start = versions.index("20261218100000")
    if args.version and not args.local_test and versions.index(args.version) >= cluster_start:
        raise SystemExit("The scheduler and correction cannot commit separately on Production; use --scheduler-group")
    if args.all:
        batches = [[row] for row in rows[:cluster_start]] + [rows[cluster_start:]]
    elif args.scheduler_group:
        batches = [rows[cluster_start:]]
    else:
        batches = [[rows[versions.index(args.version)]]]
    for batch in batches:
        sql_parts = []
        for row in batch:
            index = versions.index(row["version"])
            expected_count = args.baseline_count + index
            expected_last = args.baseline_last if index == 0 else versions[index - 1]
            body = (HERE / "derived" / row["filename"]).read_bytes()
            original = (SOURCE / row["filename"]).read_bytes()
            sql_parts.append(sql_for(row, expected_count, expected_last, body, original))
        versions_label = batch[0]["version"] if len(batch) == 1 else f"{batch[0]['version']}..{batch[-1]['version']}"
        print(f"Applying {versions_label} with one psql transaction", flush=True)
        result = subprocess.run(command, input="\n".join(sql_parts), text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        if result.returncode:
            # Avoid printing DSNs or SQL bodies: either could contain credentials/data.
            raise SystemExit(f"Stopped at {versions_label}; psql failed with exit {result.returncode}. Inspect restricted operator logs.")
        print(f"Committed {versions_label}", flush=True)


if __name__ == "__main__":
    main()
