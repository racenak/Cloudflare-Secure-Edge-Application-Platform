# Roadmap — Cloudflare DevSecOps Platform

## Phase 1 — Repository & Tooling Setup (Complete)
- Create directory layout across `apps/api`, `infrastructure/terraform`, `security/`, `monitoring/`, `.github/workflows/`, and `scripts/`.
- Initialize `apps/api` (`package.json`, `tsconfig.json`, `wrangler.jsonc`, `src/index.ts`, `tests/health.test.ts`).
- Add root `Makefile` for common local commands.

## Phase 2 — Secure Worker API & D1 Database (`apps/api`) (Complete)
- **D1 Migrations (`migrations/`):** Create `users`, `records` (user-owned resource), `audit_events`, and `login_attempts` tables.
- **Security Core (`src/security/`):** Web Crypto password hashing, JWT validation (`iss`, `aud`, `exp`), and structured JSON logging with credential redaction (`T-07`).
- **Middleware (`src/middleware/`):** Security headers (`AS-09`), request size limits (`AS-10`), schema validation, JWT authentication, deny-by-default RBAC (`AS-01`), and login rate limiting (`AS-05`).
- **Routes (`src/routes/`):** `GET /health`, `POST /api/v1/auth/login`, `GET/POST /api/v1/records/:id` (`AS-02`, `AS-03`, `AS-04`), and `GET /api/v1/admin/audit` (`AS-01`).

## Phase 3 — Security Tests & Scanner Configs (`apps/api/tests`, `security/`) (Complete)
- Negative security tests mapped to `AS-01`–`AS-05`, `AS-09`, and `AS-10` in `apps/api/tests/security.test.ts`; full Phase 1–3 flow in `tests/e2e.test.ts`.
- Rule and configuration files in `security/` for Gitleaks (`AS-06`), Semgrep, Trivy (`AS-07`), and Checkov (`AS-08`), wired into `make scan`.
- Evidence map in `security/test-cases/phase-3.md`. Checkov currently has no Cloudflare D1 policies; Trivy covers Terraform misconfiguration scanning.

## Phase 4 — Terraform Infrastructure (`infrastructure/terraform`) (Complete)
- Provision dev/staging/production D1 databases with Terraform; apply `0001_init.sql` with Wrangler. (Complete)
- Optional `modules/dns` and `modules/security` (zone DNS records and zone settings) gated by `cloudflare_zone_id`; R2 S3-compatible remote state backend in `backend.tf` with gitignored `backend.hcl`.
- Keep Worker deployment in Wrangler (`docs/deployment.md` §10).

## Phase 5 — CI/CD & Promotion Gates (`.github/`) (Complete)
- `.github/workflows/devsecops.yml`: tests, Gitleaks/Semgrep/Trivy/Checkov, and Terraform format/init/validate on PRs and every branch push. (Complete)
- Manual `deploy-staging.yml` runs tests, deploys staging, verifies health, and runs the ZAP baseline scan with `security/zap/rules.tsv`.
- Protected-environment `deploy-production.yml` runs from `main` with approval and health verification; `dependabot.yml` covers npm, GitHub Actions, and Terraform weekly.

## Phase 6 — Observability, Evidence & Stretch Goals (`monitoring/`) (Complete)
- Audit event JSON schema (`monitoring/event-schema/`) and detection queries (`monitoring/detection-rules/`) tested in `apps/api/tests/monitoring.test.ts`.
- Optional dashboard notes in `monitoring/dashboard/`; no paid observability or zone-level edge rules enabled pending Free-tier verification.
