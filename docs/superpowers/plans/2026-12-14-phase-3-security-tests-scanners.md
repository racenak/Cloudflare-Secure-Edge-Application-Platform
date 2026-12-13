# Phase 3 Security Tests & Scanner Configs Implementation Plan

> **Status:** Implemented 2026-12-14. Verified with `make test` (14 files / 52
> tests), `make typecheck`, and `make scan`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Add explicit AS-ID-mapped negative security tests and working local scanner configurations for Gitleaks, Semgrep, Trivy, and Checkov.

**Architecture:** A single regression suite exercises the existing Hono app through `app.request(..., env)` and asserts the security behaviors already implemented in Phase 2. Scanner configs in `security/` replace the Makefile's default commands, so local scans use the same rules the future CI will use. No application behavior changes are planned.

**Tech Stack:** Vitest 4 + `@cloudflare/vitest-plugin` (workerd), Hono, D1, Gitleaks, Semgrep, Trivy, Checkov, GNU Make.

**Spec:** `docs/roadmap.md` Phase 3; controls and IDs from `docs/attack-scenarios.md` and `docs/threat-model.md`.

## Global Constraints

- Free-tier-first; add no runtime dependencies.
- Never commit `.env`, Terraform state/plan files, or real tokens.
- `security/` configs must scan the working tree and git history without reading local secrets.
- Scanner binaries are externally installed; `make scan` documents prerequisites, not installs them.
- Preserve existing 401/403 distinctions, generic `invalid_credentials`, and `Cache-Control: no-store`.
- Tests run in workerd with `env` from `cloudflare:test`.

## Review Focus

- A SQL payload in a record ID must not return another user's row.
- A script payload must come back as JSON data, never as HTML.
- An IP that fails five logins must block a sixth attempt even with a new email.
- An oversized record body must be rejected before storage.
- Scanner configs must not turn `.env` or local Terraform state into findings, and must still catch a fake committed secret.

## File Structure

- Create `apps/api/tests/security.test.ts` — AS-01–AS-05, AS-09, AS-10 regression tests.
- Create `security/gitleaks/gitleaks.toml` — default rules plus local-only path allowlists.
- Create `security/semgrep/rules.yml` — project rules for SQL concatenation, dynamic code, and HTML responses.
- Create `security/trivy/trivy.yaml` — vulnerability/misconfiguration/secret scan config with local-file exclusions.
- Create `security/checkov/checkov.yaml` — Terraform framework config.
- Create `security/test-cases/phase-3.md` — AS-ID to test/command evidence map.
- Modify `Makefile` — wire each scanner to its config.
- Modify `apps/api/pnpm-workspace.yaml` — add supply-chain settings required by Semgrep's pnpm rules.
- Modify `docs/roadmap.md` — mark Phase 3 complete.

---

### Task 1: AS-mapped security regression tests

**Files:**
- Create: `apps/api/tests/security.test.ts`

**Interfaces:**
- Consumes: `createApp()`, `createUser(env.DB, user)`, `issueToken({ id, role }, env.JWT_SECRET)`, `hashPassword(password)`, `app.request(path, init, env)`.
- Produces: no application exports; tests only.

- [x] **Step 1: Write the test file**

Use `describe("AS-01 ...")` through `describe("AS-10 ...")` blocks. Seed users directly with `createUser`; do not add shared helpers.

Assertions:

- AS-01: `GET /api/v1/admin/audit` without a token is 401; with a `user` token is 403; response body is JSON and has no `events`.
- AS-02: user A creates a record; user B reads it and gets `404 {"error":"not_found"}`; the body does not contain A's title.
- AS-03: create a record with title `x' OR '1'='1`; read it by its ID and assert the exact title; request `/api/v1/records/x' OR '1'='1` and assert 404 (no row leak).
- AS-04: create a record with body `<script>alert(1)</script>`; read it and assert the exact body, `content-type` starts with `application/json`, and `x-content-type-options` is `nosniff`.
- AS-05: send five failed logins for five different emails from the same IP `198.51.100.99`; the sixth attempt with a new email and same IP is 429 with `Retry-After: 900`.
- AS-09: `GET /health` includes `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy: no-referrer`, and CSP `default-src 'none'` + `frame-ancestors 'none'`.
- AS-10: `POST /api/v1/records` with a valid token and a body over 32 KiB is 413; no record is created.

- [x] **Step 2: Run the focused test**

Run: `pnpm --dir apps/api exec vitest run tests/security.test.ts`

Expected: PASS. These are regression tests for behavior implemented in Phase 2. If any fail, fix the application root cause, not the assertion.

- [x] **Step 3: Run the full suite**

Run: `make test`

Expected: all test files pass, including the new file.

---

### Task 2: Scanner configs and Makefile wiring

**Files:**
- Create: `security/gitleaks/gitleaks.toml`
- Create: `security/semgrep/rules.yml`
- Create: `security/trivy/trivy.yaml`
- Create: `security/checkov/checkov.yaml`
- Modify: `Makefile`
- Modify: `apps/api/pnpm-workspace.yaml`

**Interfaces:**
- Consumes: scanner binaries on `PATH`.
- Produces: `make scan` runs Gitleaks (history + working tree), Semgrep (project rules + `p/default`), Trivy (config file), and Checkov (config file), failing nonzero on findings.

- [x] **Step 1: Add scanner configs**

Gitleaks: use `[extend] useDefault = true` and a `[[allowlists]]` entry for local-only paths: `.env`, `.env.*`, `.terraform/`, `.wrangler/`, `node_modules/`, `*.tfstate*`, `*tfplan*`. The allowlist must not hide `security/test-cases/`.

Semgrep: add TypeScript rules for `$DB.prepare($SQL + ...)` / template-literal SQL, `eval(...)` / `new Function(...)`, and `c.html(...)`. Severity `ERROR`.

Trivy: set `scan.scanners: [vuln, misconfig, secret]`, `scan.skip-dirs` for `.git`, `.terraform`, `.wrangler`, `node_modules`, and `scan.skip-files` for `.env`, `.env.*`, `*.tfstate*`, `*tfplan*`; set `severity: [HIGH, CRITICAL]` and `exit-code: 1`.

Checkov: set `framework: [terraform]`, `compact: true`, `quiet: true`, `soft-fail: false`.

- [x] **Step 2: Wire the Makefile**

Replace the `scan` recipe with:

```make
scan:
	gitleaks git --config security/gitleaks/gitleaks.toml --redact
	gitleaks dir --config security/gitleaks/gitleaks.toml --redact
	semgrep scan --error --config security/semgrep/rules.yml --config p/default .
	trivy fs --config security/trivy/trivy.yaml .
	checkov -d infrastructure/terraform --config-file security/checkov/checkov.yaml
```

- [x] **Step 3: Fix the Semgrep pnpm findings**

Add to `apps/api/pnpm-workspace.yaml`:

```yaml
blockExoticSubdeps: true
minimumReleaseAge: 10080
minimumReleaseAgeExclude:
  - "@cloudflare/*"
  - "@rollup/*"
  - "@types/node"
  - "form-data"
  - "hono"
  - "miniflare"
  - "postcss"
  - "rollup"
  - "tinyexec"
  - "workerd"
  - "wrangler"
trustPolicy: no-downgrade
```

The exclusions cover the current lockfile, which predates the seven-day
quarantine; remove them after the next dependency refresh. Run
`pnpm --dir apps/api install --frozen-lockfile` and confirm it still succeeds.

- [x] **Step 4: Verify scanner behavior**

Run: `make scan`

Expected: all four scanners exit 0. If a scanner reports a real finding, fix it; if it reports a local-only false positive, narrow the config with a comment explaining why.

Positive controls:

- Gitleaks: create a temp directory with a fake `AWS_SECRET_ACCESS_KEY`, run `gitleaks dir --config security/gitleaks/gitleaks.toml --redact <tmpdir>`, and confirm it is detected.
- Semgrep: create a temp TypeScript file with `db.prepare("SELECT * FROM users WHERE id = " + id)`, run the project Semgrep config on it, and confirm the SQL rule fires.
- Trivy: confirm `.env` does not appear in the report.
- Checkov: confirm `checkov -d infrastructure/terraform --config-file security/checkov/checkov.yaml` exits 0.

---

### Task 3: Evidence map and roadmap status

**Files:**
- Create: `security/test-cases/phase-3.md`
- Modify: `docs/roadmap.md`

**Interfaces:**
- Consumes: test names from Task 1, scanner commands from Task 2.
- Produces: a reviewer-readable AS-ID evidence map.

- [x] **Step 1: Write the evidence map**

For each AS-01–AS-10, record: control, test/command, expected result, and current status. Mark AS-06–AS-08 as scanner-covered, not app-test-covered.

- [x] **Step 2: Mark Phase 3 complete**

Change the Phase 3 heading to `(Complete)` and add a short note that the tests and configs are in `apps/api/tests/security.test.ts` and `security/`.

- [x] **Step 3: Run the final verification**

Run: `make test && make typecheck && make scan`

Expected: tests pass, typecheck passes, scanners exit 0. Check `git status` for no `.env`, state, or plan files.
