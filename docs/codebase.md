# Codebase Guide

> Current implementation reference. Last verified: 2026-12-25.
>
> This file describes what exists now. `docs/architecture.md` is the target
> design and includes components that are not implemented. The Phase 2 plan
> under `docs/superpowers/plans/` is historical; verify it against the current
> code before following it.

## 1. Current status

- Phases 1–3 of `docs/roadmap.md` are complete.
- The only working application is `apps/api`: TypeScript + Hono on Cloudflare
  Workers, backed by D1.
- Terraform provisioned the dev/staging/production D1 databases; `0001_init.sql`
  is applied to all three. Terraform state uses the optional R2 S3-compatible
  backend (`backend.tf` + gitignored `backend.hcl`); optional DNS/security
  modules are gated by `cloudflare_zone_id`.
- `.github/workflows/devsecops.yml` runs tests, scanners, and Terraform
  validation on PRs and every branch push. `deploy-staging.yml` is a manual
  staging deploy with ZAP baseline; `deploy-production.yml` is a manual `main`
  deploy gated by the protected `production` environment; `dependabot.yml` is
  configured.
- `security/` has Gitleaks, Semgrep, Trivy, Checkov, and ZAP configs.
- `monitoring/` has the audit event JSON Schema, tested SQL detection rules, and
  optional dashboard notes.
- `make test`: 16 test files, 58 tests, all passing (includes E2E and monitoring).
- `make typecheck`: passes; it regenerates `apps/api/worker-configuration.d.ts`.
  Wrangler currently prints a non-blocking "install @types/node" warning.

## 2. Commands

Run from the repository root:

```bash
make install      # pnpm --dir apps/api install
make dev          # wrangler dev from apps/api
make test         # vitest run (includes Phase 1-3 E2E)
make e2e          # vitest run tests/e2e.test.ts
make typecheck    # wrangler types && tsc --noEmit
make scan         # Gitleaks, Semgrep, Trivy, Checkov using security/ configs
```

There is no root `package.json`. Dependencies, the lockfile, and the pnpm
workspace are in `apps/api`. Use pnpm (pinned to `pnpm@12.3.4`), not npm.

Run one test file or one test:

```bash
pnpm --dir apps/api exec vitest run tests/auth.test.ts
pnpm --dir apps/api exec vitest run tests/auth.test.ts -t "rejects missing"
```

There is no lint or format script. `make scan` uses the configs in `security/`;
the scanner binaries must be installed separately. Checkov has no Cloudflare D1
policies, so it currently reports zero resources; Trivy covers Terraform
misconfiguration scanning.

AS-01–AS-10 evidence is mapped in `security/test-cases/phase-3.md`.

Terraform (R2 remote backend; credentials in root `.env` are not auto-loaded):

```bash
export CLOUDFLARE_API_TOKEN=...
export TF_VAR_cloudflare_account_id="$CLOUDFLARE_ACCOUNT_ID"
export AWS_ACCESS_KEY_ID=... AWS_SECRET_ACCESS_KEY=...
terraform -chdir=infrastructure/terraform init -backend-config=backend.hcl
terraform -chdir=infrastructure/terraform validate
terraform -chdir=infrastructure/terraform plan
```

CI uses `terraform init -backend=false` and validation only. Optional DNS and
security modules stay disabled unless `cloudflare_zone_id` is set.

Local development requires `apps/api/.dev.vars` with `JWT_SECRET` plus applied
migrations. Full instructions are in `docs/deployment.md` §8.

## 3. Runtime map

```text
src/index.ts
  -> createApp() in src/app.ts
     -> securityHeaders on every request
     -> /health
     -> /api/v1/auth
     -> /api/v1/records
     -> /api/v1/admin
     -> JSON notFound / onError
```

| Route | Auth | Handler | Data |
|---|---|---|---|
| `GET /health` | none | `routes/health.ts` | none |
| `POST /api/v1/auth/login` | none | `routes/auth.ts` | `users`, `login_attempts`, `audit_events` |
| `POST /api/v1/records` | bearer | `routes/records.ts` | `records` |
| `GET /api/v1/records/:id` | bearer | `routes/records.ts` | `records` |
| `GET /api/v1/admin/audit` | bearer + admin | `routes/admin.ts` | `audit_events` |

Layer direction is `routes/` -> `middleware/` -> `security/` -> `db/`. Keep SQL
in `src/db/` and keep it parameterized. Routes should not build SQL strings.

## 4. API contract

All application errors are JSON `{ "error": "<code>" }`. Unknown routes return
`404 {"error":"not_found"}`. Unhandled errors return
`500 {"error":"internal_error"}` without a stack trace.

### `POST /api/v1/auth/login`

Request:

```json
{ "email": "user@example.invalid", "password": "correct-horse" }
```

- Email is trimmed, lowercased, and must be at most 254 characters.
- Password must be 8–128 characters.
- Success: `200 {"token":"<jwt>"}` with `Cache-Control: no-store`.
- Bad credentials: `401 {"error":"invalid_credentials"}` for both an unknown
  email and a wrong password.
- Validation: `400` with `invalid_json`, `invalid_email`, or
  `invalid_password`.
- Oversized body: `413 {"error":"payload_too_large"}`.
- Throttled: `429 {"error":"too_many_attempts"}` with `Retry-After: 900`.

The handler reads `CF-Connecting-IP`; if absent it uses `"unknown"`, so local
requests without that header share one IP bucket.

### `POST /api/v1/records`

Requires `Authorization: Bearer <token>`.

Request:

```json
{ "title": "Title", "body": "Text" }
```

- Title is trimmed and must be 1–200 characters.
- Body must be a string of at most 10,000 characters.
- Success: `201` with `{id,title,body,createdAt}` and
  `Cache-Control: no-store`. The owner comes from the JWT, never the body.
- Validation: `400` with `invalid_json` or `invalid_title`.
- Missing/invalid token: `401 {"error":"unauthorized"}`.
- Oversized body: `413 {"error":"payload_too_large"}`.

### `GET /api/v1/records/:id`

Requires a bearer token. Returns `200 {id,title,body,createdAt}` with
`Cache-Control: no-store`. A record owned by another user returns the same
`404 {"error":"not_found"}` as a missing record; the API does not reveal
whether the ID exists.

### `GET /api/v1/admin/audit`

Requires a bearer token with `role: "admin"`. Returns the newest 100 events:

```json
{ "events": [{ "id": "...", "eventType": "...", "actorId": null,
  "actorIp": "...", "targetId": "...", "outcome": "success",
  "createdAt": 0 }] }
```

`detail` is deliberately omitted from the response. There is no pagination.
`401` means no valid token; `403` means a valid non-admin token and records an
`authz_denied` audit event.

There is no CORS configuration and no cookie/session flow. Browser clients on
another origin will be blocked. Authentication is bearer-token only.

## 5. Data model and invariants

Migration: `apps/api/migrations/0001_init.sql`. All timestamps are Unix
seconds (integers), not ISO strings.

| Table | Columns and constraints |
|---|---|
| `users` | `id` PK, `email` unique `COLLATE NOCASE`, `password_hash`, `role CHECK IN ('user','admin')`, `created_at` |
| `records` | `id` PK, `user_id` FK -> `users(id)` `ON DELETE CASCADE`, `title`, `body`, `created_at`; index on `user_id` |
| `audit_events` | `id` PK, `event_type`, nullable `actor_id`/`actor_ip`/`target_id`, `outcome CHECK IN ('success','failure','denied')`, `detail` JSON text, `created_at`; index on `created_at` |
| `login_attempts` | `id` PK, `email`, `ip`, `attempted_at`; indexes on `(email, attempted_at)` and `(ip, attempted_at)` |

Rules that matter:

- Email uniqueness is case-insensitive in the database. Login also normalizes
  before querying.
- Every record read must filter by both record ID and `auth.userId`. Do not
  fetch first and compare afterwards.
- Audit `detail` is JSON text; it is redacted before being written.
- There is no user-registration route and no admin user-management route.
  Users are seeded with the password script and `wrangler d1 execute`.
- Only `0001_init.sql` exists. Add new schema as `0002_...sql`; do not edit an
  applied migration.

## 6. Security model

- Passwords: PBKDF2-SHA-256, 100,000 iterations, random 16-byte salt, 32-byte
  derived key, format
  `pbkdf2-sha256$<iterations>$<salt-base64>$<hash-base64>`.
  `scripts/hash-password.mjs` must stay in sync with
  `src/security/password.ts`.
- JWT: HS256, issuer and audience `devsecops-api`, 15-minute TTL. `verifyToken`
  checks signature, algorithm, issuer, audience, and expiry. `JWT_SECRET` is a
  required Worker secret/local `.dev.vars` value; there is no fallback.
- Authorization: `auth` validates the bearer token and sets
  `c.get("auth")` to `{ userId, role }`. `requireRole("admin")` returns `403`
  and writes an `authz_denied` audit event. Protected route groups must apply
  `auth` before `requireRole`.
- Login throttling: 5 failures in a 15-minute window, counted by email OR IP.
  A successful login clears failures for that email. Failed rows older than
  24 hours are pruned only when a new failure is recorded.
- Audit: `audit()` is used for login success/failure/block, authorization
  denial, and is available for future privileged actions. It writes to D1 and
  emits a structured log. `detail` is redacted before storage/logging.
- Logging: `logEvent()` emits one JSON line. Keys matching
  `pass|secret|token|authorization|cookie|jwt` are replaced with
  `[REDACTED]`; nesting is truncated at depth 4. Do not log raw request bodies,
  tokens, or passwords.
- Body handling: `readJsonBody()` enforces a 32 KiB cap, including a stream
  check when `Content-Length` is absent or wrong.
- Headers: `secureHeaders` sets CSP `default-src 'none'`, `frame-ancestors
  'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and
  `Referrer-Policy: no-referrer`.
- Response hygiene: login and record responses set `Cache-Control: no-store`;
  admin audit omits `detail`; errors do not include stack traces or SQL.

Known shortcuts/debt:

- `100_000` PBKDF2 iterations is chosen for the Workers free tier; raise it
  before real accounts.
- Login-attempt pruning only happens on write; a login-free day leaves stale
  rows until the next failure.
- `JWT_SECRET` strength/length is not validated at startup.
- Audit retention and pagination are not implemented.

## 7. Testing

Harness: Vitest 4 + `@cloudflare/vitest-plugin`, running inside workerd. This is
not `@cloudflare/vitest-pool-workers`; older plans mention the old package.

- `vitest.config.ts` reads `migrations/` into `TEST_MIGRATIONS` and injects
  `JWT_SECRET: "test-secret"`.
- `tests/setup.ts` applies migrations once, then deletes all rows before each
  test. Storage resets per test file, not per test.
- If you add a table, add it to the delete list in `tests/setup.ts`.
- Test-only bindings are declared in `tests/env.d.ts` through the
  `Cloudflare.Env` namespace.
- Pass the test environment explicitly:
  `app.request(path, init, env)` using `env` from `cloudflare:test`.

Test map:

| File | Covers |
|---|---|
| `tests/app.test.ts` | security headers, JSON 404, JSON 500 |
| `tests/health.test.ts` | health endpoint |
| `tests/auth-routes.test.ts` | login success, generic 401, validation, 413, throttling |
| `tests/auth.test.ts` | bearer parsing, identity propagation, RBAC denial/audit |
| `tests/records-routes.test.ts` | auth, owner create/read, cross-user 404, validation |
| `tests/admin-routes.test.ts` | anonymous 401, user 403, admin event list, detail omission |
| `tests/db.test.ts` | user lookup/uniqueness, record ownership, audit ordering/limit |
| `tests/jwt.test.ts` | round-trip, tampering, expiry, issuer/audience, `alg: none` |
| `tests/logger.test.ts` | recursive redaction and JSON log output |
| `tests/password.test.ts` | salted hashes and malformed-hash rejection |
| `tests/rate-limit.test.ts` | window, email/IP blocking, clearing |
| `tests/schema.test.ts` | tables, role constraint, case-insensitive email uniqueness |
| `tests/validation.test.ts` | login/record parsing and 32 KiB cap |
| `tests/security.test.ts` | AS-01–AS-05, AS-09, AS-10 regressions |
| `tests/e2e.test.ts` | full Phase 1–3 flow: health, auth, records, audit, limits |
| `tests/monitoring.test.ts` | event-schema contract and SQL detection rules |

## 8. Extension recipes

### Add a route

1. Create `src/routes/<name>.ts` with `new Hono<AppEnv>()`.
2. Apply `auth` and, for admin-only routes, `requireRole("admin")`.
3. Read bodies with `readJsonBody`, then parse with a function in
   `src/security/validation.ts`.
4. Put SQL in `src/db/<name>.ts` and bind parameters.
5. Call `audit()` for security-relevant actions and set
   `Cache-Control: no-store` on sensitive responses.
6. Mount the router in `createApp()` in `src/app.ts`.
7. Add route tests and update this file's API contract if the surface changes.

### Add a table or migration

1. Add `migrations/0002_<description>.sql`; never rewrite `0001`.
2. Add access functions in `src/db/`.
3. Add the table to the `beforeEach` delete list in `tests/setup.ts`.
4. Extend `tests/schema.test.ts` and the relevant DB tests.
5. Apply locally with
   `pnpm --dir apps/api exec wrangler d1 migrations apply DB --local`.

### Add a binding or secret

1. Update `apps/api/wrangler.jsonc`.
2. Run `make typecheck` to regenerate `apps/api/worker-configuration.d.ts`;
   never hand-edit it.
3. For tests, add the binding to `tests/env.d.ts` and
   `vitest.config.ts` as needed.
4. For local dev, put secrets in `apps/api/.dev.vars`; for deployed Workers,
   use `wrangler secret put`.
5. Check the generated type diff and commit it with the config change.

### Change authentication or admin behavior

- Preserve `401` for missing/invalid authentication and `403` for a valid
  principal without permission.
- Do not add user enumeration: login must stay generic for unknown email and
  wrong password.
- Do not return another user's record; use `404`.
- Route security events through `audit()` and redacted `logEvent()`.
- Add a negative test for every new protected route.

## 9. Current gaps and likely next work

All roadmap phases are complete. Remaining intentional gaps:

- ZAP baseline rules are empty until staging scans are reviewed; Checkov has no
  Cloudflare D1 policies.
- Optional Terraform DNS/security modules require a zone ID and plan
  verification; R2 backend and deployment workflow environments/secrets are
  configured outside the repo.
- User registration, record list/update/delete, token revocation/logout, and
  audit pagination/retention.
- CORS (only add it if a browser client is actually needed).
- Lint/format tooling.

`docs/architecture.md` mentions KV, R2, WAF, and CI/CD; those are target-design
items, not current behavior (R2 is used only for Terraform state when
configured). Keep deployment ownership in mind: Wrangler deploys the Worker;
Terraform must not manage the same Worker resources.

## 10. Sources of truth

- `AGENTS.md` — compact agent instructions, auto-loaded by OpenCode.
- This file — current code-level map and extension guidance.
- `security/test-cases/phase-3.md` — AS-ID evidence and scanner notes.
- `docs/deployment.md` — local setup, secrets, D1, deploy.
- `infrastructure/terraform/README.md` — D1 Terraform scope and commands.
- `docs/architecture.md` — target design, not implemented state.
- `docs/threat-model.md` and `docs/attack-scenarios.md` — threat/control
  mappings (`T-*`, `AS-*`).
- `docs/incident-response.md`, `docs/security-policy.md` — operational policy.
- `docs/superpowers/plans/2026-12-13-phase-2-secure-api.md` — historical plan;
  its old test-harness details are stale.
