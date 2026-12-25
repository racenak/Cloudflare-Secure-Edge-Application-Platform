# AGENTS.md

## Project shape

Free-tier-first Cloudflare DevSecOps portfolio. The only working application is `apps/api`: a TypeScript/Hono Worker backed by D1. Terraform provisioned the three D1 databases for dev/staging/production and `0001_init.sql` is applied to all three; state uses the optional R2 S3-compatible backend (`backend.tf` + gitignored `backend.hcl`). Optional Terraform DNS/security modules are gated by `cloudflare_zone_id`. `security/` has scanner configs (Gitleaks, Semgrep, Trivy, Checkov, ZAP). `.github/workflows/devsecops.yml` runs tests, scanners, and Terraform validation; manual deploy workflows exist for staging (ZAP baseline) and production (protected environment). `monitoring/` has the audit event schema and tested detection SQL. See `docs/roadmap.md` (all phases complete).

## Commands

Run from the repository root:

```bash
make install      # pnpm --dir apps/api install
make dev          # wrangler dev (from apps/api)
make test         # vitest run (includes Phase 1-3 E2E)
make e2e          # vitest run tests/e2e.test.ts
make typecheck    # wrangler types && tsc --noEmit; no lint/format script
make scan         # configured Gitleaks, Semgrep, Trivy, Checkov (binaries installed globally)
```

Single test file:

```bash
pnpm --dir apps/api exec vitest run tests/auth.test.ts
```

Terraform (D1 + optional zone modules; Worker stays with Wrangler; see `infrastructure/terraform/README.md`):

```bash
export CLOUDFLARE_API_TOKEN=...
export TF_VAR_cloudflare_account_id="$CLOUDFLARE_ACCOUNT_ID"
export AWS_ACCESS_KEY_ID=... AWS_SECRET_ACCESS_KEY=...
terraform -chdir=infrastructure/terraform init -backend-config=backend.hcl
terraform -chdir=infrastructure/terraform validate
terraform -chdir=infrastructure/terraform plan
```

CI validates with `terraform -chdir=infrastructure/terraform init -backend=false`.

There is no root `package.json`; dependencies, lockfile, and the pnpm workspace live in `apps/api`. Use pnpm (pinned `pnpm@12.3.4`), not npm.

## Testing quirks

- Harness is Vitest 4 + `@cloudflare/vitest-plugin`, not `@cloudflare/vitest-pool-workers` (older plans under `docs/superpowers/` are stale on this).
- Tests run inside workerd with the real D1 migrations. `vitest.config.ts` loads `migrations/` into `TEST_MIGRATIONS`; `tests/setup.ts` applies them once and deletes all rows before each test because storage resets per test file, not per test.
- When adding a table, add it to the delete list in `tests/setup.ts`.
- `JWT_SECRET` is fixed to `test-secret` for tests. Use `env` from `cloudflare:test`, and pass it as the third argument to `app.request(path, init, env)`.
- Test-only bindings are declared in `tests/env.d.ts` via the `Cloudflare.Env` namespace.
- Monitoring tests import schema/SQL files from `monitoring/` via Vite `?raw` (types in `tests/raw.d.ts`). Update detection-rule tests when changing SQL or event types.

## Architecture

- Entry: `src/index.ts` exports the Worker handler and calls `createApp()` from `src/app.ts`.
- Routes: `/health`, `/api/v1/auth/login`, `/api/v1/records` (POST and GET `/:id`), `/api/v1/admin/audit`. Add new routes in `src/routes/` and mount them in `createApp()`.
- Layers: `routes/` → `middleware/` → `security/` → `db/`. Keep SQL in `src/db/` and parameterized.
- Protected route groups use `auth`; admin routes use `auth, requireRole("admin")`. `auth` populates `c.get("auth")` as `{ userId, role }`.
- All errors are JSON `{ "error": "..." }`; preserve the existing 401/403 distinctions and generic `invalid_credentials` response. Login and record responses set `Cache-Control: no-store`.
- Global security headers are installed in `app.ts`; body reading goes through `readJsonBody` (32 KiB limit) and schema parsing in `src/security/validation.ts`.
- Use Web Crypto (`crypto.subtle`) in Worker code. Password hashes are `pbkdf2-sha256$<iterations>$<salt>$<hash>`; `scripts/hash-password.mjs` must stay in sync with `src/security/password.ts`.
- JWT is HS256 with issuer/audience `devsecops-api` and a 15-minute TTL. `JWT_SECRET` is supplied as a Worker secret/local `.dev.vars` value.
- Security events go through `audit()` (`src/security/audit.ts`) and structured `logEvent()`; logging redacts keys matching pass/secret/token/authorization/cookie/jwt. Do not bypass these when adding auth or admin behavior.

## Local development and deployment

- Local dev needs `apps/api/.dev.vars` containing `JWT_SECRET` (gitignored), plus applied migrations:
  `pnpm --dir apps/api exec wrangler d1 migrations apply DB --local`.
- Seed users with `node scripts/hash-password.mjs '<password>'` and `wrangler d1 execute`; full steps are in `docs/deployment.md` §8.
- Login is throttled to 5 failures per 15 minutes per email or IP. A local 429 means `login_attempts` has recent failures; wait or clear the table locally.
- Deploy locally with `pnpm --dir apps/api run deploy:staging` or `deploy:production`, or via the manual GitHub deployment workflows (staging runs ZAP; production is `main`-only with protected-environment approval). The D1 databases are Terraform-managed and their real IDs are in `wrangler.jsonc`; apply schema changes with Wrangler migrations. Never commit `backend.hcl`, `.env`, `.dev.vars`, Terraform state, or credentials. Deployment workflows require GitHub Environments `staging`/`production` with `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` secrets and `STAGING_URL`/`PRODUCTION_URL` variables; document setup in `docs/deployment.md` §11.
- Cloudflare credentials live in the root `.env` (gitignored). Terraform and Wrangler do not load it automatically; export only `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and `TF_VAR_cloudflare_account_id` when needed.
- Worker build/deploy stays in Wrangler; Terraform must not manage the same Worker resources (see `docs/deployment.md` §10).
- `make typecheck` regenerates the checked-in `apps/api/worker-configuration.d.ts`. Do not hand-edit it; rerun typecheck after changing `wrangler.jsonc` bindings.

## References

- `docs/codebase.md` — current code-level map, API contract, tests, and extension recipes.
- `security/test-cases/phase-3.md` — AS-01–AS-10 evidence map and scanner notes.
- `.github/workflows/devsecops.yml` — PR/push CI: tests, scanners, Terraform validate.
- `.github/workflows/deploy-staging.yml` — manual staging deploy + ZAP baseline.
- `.github/workflows/deploy-production.yml` — manual `main` production deploy gated by the protected `production` environment.
- `.github/dependabot.yml` — weekly npm, GitHub Actions, and Terraform updates.
- `infrastructure/terraform/README.md` — Terraform state backend, D1, and optional DNS/security modules.
- `monitoring/` — audit event schema, tested D1 detection SQL, and optional dashboard notes.
- `docs/deployment.md` — setup, local run, secrets, deploy, troubleshooting.
- `docs/architecture.md` — target design, not current implemented state; `docs/threat-model.md` — STRIDE/AS-* mappings.
- `docs/superpowers/plans/` — historical implementation plans; verify details against current code/config before following.
