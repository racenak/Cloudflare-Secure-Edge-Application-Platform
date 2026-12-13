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

## Phase 4 — Terraform Infrastructure (`infrastructure/terraform`) (In progress — D1 baseline complete)
- Provision dev/staging/production D1 databases with Terraform; apply `0001_init.sql` with Wrangler. (Complete)
- Define remaining modules (`dns`, optional `security`) and a remote state backend.
- Keep Worker deployment in Wrangler (`docs/deployment.md` §10).

## Phase 5 — CI/CD & Promotion Gates (`.github/`) (In progress — CI/security workflow added)
- `.github/workflows/devsecops.yml`: tests, Gitleaks/Semgrep/Trivy/Checkov, and Terraform format/init/validate on PRs and every branch push. (Complete)
- Remaining: separate deploy-staging (with OWASP ZAP baseline), deploy-production approval, and Dependabot workflows.

## Phase 6 — Observability, Evidence & Stretch Goals (`monitoring/`)
- Audit event JSON schema (`monitoring/event-schema/`) and detection queries (`monitoring/detection-rules/`).
- Optional dashboard or zone-level edge rules after verifying Free-tier limits.
