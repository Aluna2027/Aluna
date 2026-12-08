# Aluna Production release register

Governed by ALUNA-RELEASE-001 and ALUNA-MIGRATION-001. Entries must reference verified releases, not planned ones.

## PR #51 — baseline

- Released source commit: `e52b1d7d6fae6d4c7d2127dc9830d03f5ed1a0ca` (merged to main; [PR #51](https://github.com/Aluna2027/Aluna/pull/51)).
- Release date: 2026-11-27 (recorded in PR).
- Permanent tag: `aluna-production-pr51` — pending creation and readback.
- Vercel Production deployment ID: pending verification.
- Acceptance: PR records owner desktop/mobile visual approval, typecheck and lint PASS.
- Database changes: none in PR #51; historical database recovery reference unverified.
- Tag protection: pending administrator configuration and verification.

## Required fields for each subsequent release

PR/milestone; exact released commit; permanent tag and readback; Vercel Production deployment ID; release date; explicit owner approval reference; technical and functional acceptance evidence; ordered migration manifest/checksums; target ledger preflight/postflight; recovery reference and compatibility/cutover evidence where applicable. Record missing evidence explicitly. Never include secrets or personal data.
