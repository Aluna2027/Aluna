#!/usr/bin/env python3
"""Disposable PostgreSQL transaction tests; set PR54_TEST_CONTAINER."""

import os
import subprocess
import unittest

from run import sql_for

CONTAINER = os.environ.get("PR54_TEST_CONTAINER", "aluna-pr54-atomic-disposable")
PSQL = ["docker", "exec", "-i", CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-X", "-v", "ON_ERROR_STOP=1"]
VERSION = "20261205090000"
ROW = {"version": VERSION, "name": "pr54_atomic_fixture"}
BASE = "20261124130000"


def run_sql(sql, atomic=False):
    cmd = PSQL + (["-1"] if atomic else []) + ["-f", "-"]
    return subprocess.run(cmd, input=sql, text=True, capture_output=True)


def scalar(sql):
    result = subprocess.run(PSQL + ["-A", "-t", "-c", sql], text=True, capture_output=True)
    if result.returncode:
        raise AssertionError(result.stderr)
    return result.stdout.strip().splitlines()[-1]


class Atomicity(unittest.TestCase):
    def setUp(self):
        result = run_sql("""
DROP SCHEMA IF EXISTS pr54_fixture CASCADE;
DROP SCHEMA IF EXISTS supabase_migrations CASCADE;
CREATE SCHEMA pr54_fixture;
CREATE SCHEMA supabase_migrations;
CREATE TABLE supabase_migrations.schema_migrations
 (version text PRIMARY KEY, statements text[], name text);
INSERT INTO supabase_migrations.schema_migrations(version,name,statements)
 VALUES ('20261124130000','historical',ARRAY['historical']);
""")
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_success(self):
        body = b"CREATE TABLE pr54_fixture.effect(id integer);"
        result = run_sql(sql_for(ROW, 1, BASE, body, b"begin;\n" + body + b"\ncommit;\n"), True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(scalar("SELECT count(*) FROM pr54_fixture.effect;"), "0")
        self.assertEqual(scalar(f"SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version='{VERSION}';"), "1")
        self.assertEqual(scalar(f"SELECT statements[1] = 'begin;' || chr(10) || 'CREATE TABLE pr54_fixture.effect(id integer);' || chr(10) || 'commit;' || chr(10) FROM supabase_migrations.schema_migrations WHERE version='{VERSION}';"), "t")

    def test_migration_sql_failure(self):
        body = b"CREATE TABLE pr54_fixture.effect(id integer);\nSELECT 1/0;"
        result = run_sql(sql_for(ROW, 1, BASE, body, body), True)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(scalar("SELECT to_regclass('pr54_fixture.effect') IS NULL;"), "t")
        self.assertEqual(scalar(f"SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version='{VERSION}';"), "0")

    def test_ledger_registration_failure(self):
        trigger = run_sql("""
CREATE FUNCTION pr54_fixture.reject_ledger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'injected ledger failure'; END $$;
CREATE TRIGGER reject_ledger BEFORE INSERT ON supabase_migrations.schema_migrations
FOR EACH ROW EXECUTE FUNCTION pr54_fixture.reject_ledger();
""")
        self.assertEqual(trigger.returncode, 0, trigger.stderr)
        body = b"CREATE TABLE pr54_fixture.effect(id integer);"
        result = run_sql(sql_for(ROW, 1, BASE, body, body), True)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(scalar("SELECT to_regclass('pr54_fixture.effect') IS NULL;"), "t")
        self.assertEqual(scalar(f"SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version='{VERSION}';"), "0")

    def test_duplicate_version(self):
        inserted = run_sql(f"INSERT INTO supabase_migrations.schema_migrations(version,name) VALUES ('{VERSION}','prior');")
        self.assertEqual(inserted.returncode, 0, inserted.stderr)
        body = b"CREATE TABLE pr54_fixture.effect(id integer);"
        result = run_sql(sql_for(ROW, 1, BASE, body, body), True)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(scalar("SELECT to_regclass('pr54_fixture.effect') IS NULL;"), "t")
        self.assertEqual(scalar(f"SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version='{VERSION}';"), "1")

    def test_unexpected_baseline(self):
        body = b"CREATE TABLE pr54_fixture.effect(id integer);"
        result = run_sql(sql_for(ROW, 2, BASE, body, body), True)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(scalar("SELECT to_regclass('pr54_fixture.effect') IS NULL;"), "t")
        self.assertEqual(scalar(f"SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version='{VERSION}';"), "0")

    def test_group_rolls_back_first_ledger_if_later_registration_fails(self):
        later = {"version": "20261218115000", "name": "second_fixture"}
        trigger = run_sql("""
CREATE FUNCTION pr54_fixture.reject_second() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.version = '20261218115000' THEN RAISE EXCEPTION 'injected second ledger failure'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER reject_second BEFORE INSERT ON supabase_migrations.schema_migrations
FOR EACH ROW EXECUTE FUNCTION pr54_fixture.reject_second();
""")
        self.assertEqual(trigger.returncode, 0, trigger.stderr)
        first_sql = sql_for(ROW, 1, BASE, b"CREATE TABLE pr54_fixture.first_effect(id integer);", b"first")
        second_sql = sql_for(later, 2, VERSION, b"CREATE TABLE pr54_fixture.second_effect(id integer);", b"second")
        result = run_sql(first_sql + "\n" + second_sql, True)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(scalar("SELECT to_regclass('pr54_fixture.first_effect') IS NULL;"), "t")
        self.assertEqual(scalar("SELECT to_regclass('pr54_fixture.second_effect') IS NULL;"), "t")
        self.assertEqual(scalar("SELECT count(*) FROM supabase_migrations.schema_migrations;"), "1")

    def test_group_commits_together(self):
        later = {"version": "20261218115000", "name": "second_fixture"}
        first_sql = sql_for(ROW, 1, BASE, b"CREATE TABLE pr54_fixture.first_effect(id integer);", b"first")
        second_sql = sql_for(later, 2, VERSION, b"CREATE TABLE pr54_fixture.second_effect(id integer);", b"second")
        result = run_sql(first_sql + "\n" + second_sql, True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(scalar("SELECT to_regclass('pr54_fixture.first_effect') IS NOT NULL;"), "t")
        self.assertEqual(scalar("SELECT to_regclass('pr54_fixture.second_effect') IS NOT NULL;"), "t")
        self.assertEqual(scalar("SELECT count(*) FROM supabase_migrations.schema_migrations;"), "3")


if __name__ == "__main__":
    unittest.main(verbosity=2)
