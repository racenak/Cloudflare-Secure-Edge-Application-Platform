# Deployment Guide

> This guide describes a free-tier-first deployment. Cloudflare product availability, quotas, and billing terms can change; verify them in your account before enabling optional services.

## 1. Prerequisites

- Git and a GitHub account.
- Node.js LTS and pnpm.
- Cloudflare account.
- Wrangler CLI.
- Terraform.
- Optional local tools: Docker, Semgrep, Gitleaks, Trivy, Checkov, OWASP ZAP.

Verify the tools:

```bash
node --version
npm --version
pnpm --version
git --version
terraform version
```

## 2. Create the repository

```bash
git clone YOUR_REPOSITORY_URL
cd Cloudflare-Secure-Edge-Application-Platform
```

Install API dependencies:

```bash
cd apps/api
pnpm install
```

Create a local environment file only if the application requires one. Ensure `.env*` and `.dev.vars*` are ignored by Git. Never commit real secrets.

## 3. Authenticate Wrangler

```bash
npx wrangler login
npx wrangler whoami
```

Use an account dedicated to the project where practical.

## 4. D1 databases

The dev/staging/production D1 databases are managed by Terraform; see §10 for
provisioning or recreating them. Apply the checked-in migrations with Wrangler
after the database IDs are in `apps/api/wrangler.jsonc`:

```bash
pnpm --dir apps/api exec wrangler d1 migrations apply DB --local
pnpm --dir apps/api exec wrangler d1 migrations apply DB --remote
```

Use the correct environment configuration and verify the target database before running remote migrations.

## 5. Create KV (optional)

```bash
npx wrangler kv namespace create CACHE
```

Copy the returned namespace ID into the appropriate Worker environment configuration. Do not store sensitive authentication state in KV without an explicit design for consistency, expiry, and access control.

## 6. Configure Worker bindings

Example `wrangler.jsonc`:

```jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "devsecops-api-dev",
  "main": "src/index.ts",
  "compatibility_date": "2026-12-12",
  "observability": {
    "enabled": true
  },
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "devsecops-db-dev",
      "database_id": "REPLACE_WITH_REAL_DATABASE_ID"
    }
  ]
}
```

Add KV/R2/Queues bindings only when those modules are implemented and their billing implications have been reviewed.

## 7. Configure secrets

Use Wrangler secrets for runtime credentials:

```bash
npx wrangler secret put JWT_SECRET
```

Enter the value interactively. Never put secrets in `vars`, source files, command-line arguments that may be recorded, or committed configuration.

For local development, use `.dev.vars` with fake/local-only values and ensure the file is ignored by Git.

## 8. Run locally

Apply migrations first, then set up local credentials. `.dev.vars` is never committed:

```bash
# .dev.vars (never commit): JWT_SECRET=local-dev-only-not-a-real-secret
node scripts/hash-password.mjs 'LocalDevPassw0rd!'
npx wrangler d1 execute DB --local --command "INSERT INTO users (id, email, password_hash, role, created_at) VALUES ('11111111-1111-1111-1111-111111111111','admin@example.invalid','<paste-hash>','admin',0)"
```

Then start the server:

```bash
pnpm test
npx wrangler dev
```

Smoke test:

```bash
curl -i -X POST http://localhost:8787/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.invalid","password":"LocalDevPassw0rd!"}'
```

In another terminal:

```bash
curl -i http://localhost:8787/health
```

Confirm:
- Health endpoint responds.
- Invalid request bodies are rejected.
- Anonymous users cannot access protected endpoints.
- Regular users cannot access admin endpoints.
- Logs do not contain credentials or tokens.

## 9. Deploy staging

Configure a separate staging Worker and separate D1 database. The deployment
workflow deploys staging after tests, then runs the ZAP baseline scan (see §11):

```bash
# Manual local deploy equivalent:
pnpm --dir apps/api run deploy:staging
```

The exact environment names and bindings must match the repository's Wrangler configuration.

## 10. Configure Terraform

Terraform owns the three D1 databases plus optional zone DNS records and zone
security settings. It does not create or deploy the Worker. These databases and
`0001_init.sql` are already provisioned in this workspace; the commands below
are for recreating, extending, or continuing to manage them.

State uses the Cloudflare R2 S3-compatible backend in
`infrastructure/terraform/backend.tf`; `backend.hcl` is gitignored. Bootstrap
the bucket once and create an R2 API token scoped to it:

```bash
pnpm --dir apps/api exec wrangler r2 bucket create devsecops-terraform-state
cp infrastructure/terraform/backend.hcl.example infrastructure/terraform/backend.hcl
# edit backend.hcl with the bucket and https://<account-id>.r2.cloudflarestorage.com endpoint
export AWS_ACCESS_KEY_ID="<R2 access key id>"
export AWS_SECRET_ACCESS_KEY="<R2 secret access key>"
```

Set a scoped Cloudflare token with account `D1: Edit` (and zone DNS/security
edit only if using the optional modules) plus the account ID:

```bash
export CLOUDFLARE_API_TOKEN="YOUR_SCOPED_TOKEN"
export CLOUDFLARE_ACCOUNT_ID="YOUR_ACCOUNT_ID"
export TF_VAR_cloudflare_account_id="$CLOUDFLARE_ACCOUNT_ID"
```

Initialize and validate (if migrating the earlier local state, use
`-migrate-state` once):

```bash
cd infrastructure/terraform
terraform init -backend-config=backend.hcl
terraform fmt -check -recursive
terraform validate
terraform plan
```

Review the plan before applying. With no `cloudflare_zone_id` set, it should
show only three D1 databases and no Worker resources:

```bash
terraform apply
terraform output -json d1_databases
```

Later plans may show in-place updates for `file_size`, `num_tables`, and
`version`. Those are provider-computed D1 metadata, not schema drift; applying
them only refreshes state. There should never be Worker resources in the plan.

The optional `modules/dns` and `modules/security` stay disabled unless
`cloudflare_zone_id` is supplied. They manage records from `dns_records` and
zone settings from `zone_security_settings`; verify Free-tier plan availability
before enabling them. Worker routes/custom domains remain Wrangler-owned.

Copy each database ID into the matching `database_id` in
`apps/api/wrangler.jsonc`, then apply migrations with Wrangler:

```bash
pnpm --dir apps/api exec wrangler d1 migrations apply DB --remote
pnpm --dir apps/api exec wrangler d1 migrations apply DB --remote --env staging
pnpm --dir apps/api exec wrangler d1 migrations apply DB --remote --env production
```

If a D1 database already exists, import it before planning:

```bash
terraform import 'cloudflare_d1_database.this["dev"]' "$CLOUDFLARE_ACCOUNT_ID/<database-id>"
```

Never commit `.terraform/`, state files, plan files containing sensitive
values, `backend.hcl`, or credentials. CI validates with
`terraform init -backend=false`, so it needs no R2 credentials.

Important ownership rule:
- Terraform manages the D1 databases declared in Terraform (plus optional zone
  DNS/security settings).
- Wrangler builds and deploys the Worker, manages secrets/routes, and applies
  D1 migrations.
- Do not manage the same resource with both tools.

## 11. Configure GitHub Actions

Create GitHub Environments `staging` and `production`. Add environment secrets
(not repository secrets) to each environment:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

Add environment variables `STAGING_URL` and `PRODUCTION_URL` (for example
`https://devsecops-api-staging.<subdomain>.workers.dev`). Configure required
reviewers on the `production` environment and restrict it to the `main`
branch. Apply Worker secrets separately with `wrangler secret put JWT_SECRET`
for each environment.

Workflows:

- `devsecops.yml`: tests, typecheck, scanners, and Terraform validation on PRs,
  every branch push, and manual dispatch.
- `deploy-staging.yml`: manual dispatch only; runs tests/typecheck, deploys
  `--env staging`, waits for `/health`, then runs the ZAP baseline scan. Reports
  are uploaded as the `zap-staging-baseline` artifact.
- `deploy-production.yml`: manual dispatch from `main` only; the protected
  `production` environment approval is required, then it runs tests/typecheck,
  deploys `--env production`, and verifies `/health`.
- `dependabot.yml`: weekly npm, GitHub Actions, and Terraform update PRs.

There is no automatic deploy on push. Dispatch staging after the feature commit
passes `devsecops.yml`, review the ZAP artifact, then dispatch production from
`main` with environment approval. Pin third-party actions to reviewed commit
SHAs before treating the pipeline as a secure release process.

## 12. Configure edge controls

If using a custom domain:
1. Add the domain to Cloudflare.
2. Configure DNS and TLS.
3. Review available WAF rules and plan limits.
4. Configure only the edge controls supported by the account.
5. Test the rules using harmless staging requests.

If using only `workers.dev`, do not claim that zone-level WAF or DNS controls are configured for the Worker hostname.

## 13. Run security scans

```bash
make scan
```

This runs Gitleaks history + working tree, Semgrep, Trivy, and Checkov with the
configs in `security/`.

Run ZAP baseline against staging (the same rules file used by CI):

```bash
docker run --rm -v "$PWD/security/zap:/zap/wrk:rw" \
  ghcr.io/zaproxy/zaproxy:stable \
  zap-baseline.py -t https://YOUR_STAGING_URL -c rules.tsv -I \
  -J report_json.json -r report_html.html -w report_md.md
```

Review and triage findings. A scan passing does not guarantee that the application is secure.

## 14. Production deployment

Before production:
- Verify staging tests, ZAP baseline artifact, and DAST results.
- Review the Terraform plan (`terraform plan` with `backend.hcl`).
- Verify secrets and token scopes; use separate staging and production values.
- Confirm production resources are separate.
- Require the protected `production` environment approval step.
- Record the deployed commit SHA.
- Have a rollback procedure (`wrangler rollback` or redeploy the previous
  reviewed commit via `wrangler deploy --env production`).

Dispatch `.github/workflows/deploy-production.yml` from `main`, approve in the
`production` environment, and confirm the `/health` verification step passes.

## 15. Cost controls

- Start with Workers and D1 only.
- Check the Cloudflare dashboard for usage and billing.
- Do not enable paid add-ons by assumption.
- Keep R2, Queues, Logpush, and advanced security features optional.
- Use synthetic data and bounded test traffic.
- Set a recurring reminder to review usage.

## 16. Troubleshooting

| Symptom | Check |
|---|---|
| Wrangler authentication fails | `wrangler whoami`, account selection, token permissions |
| D1 binding missing | Binding name and environment config |
| Migration fails | Target database, migration order, SQL compatibility |
| Worker deploy denied | API token scope and account ID |
| GitHub deployment fails | Environment secrets and workflow permissions |
| Terraform backend init fails | `backend.hcl` bucket/endpoints, R2 API token scope, `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` |
| Terraform wants to replace a resource | Review state, provider version, resource ownership |
| DAST cannot reach staging | URL, access policy, TLS, and staging availability |
| Login returns 429 immediately | `login_attempts` has 5+ recent failures for the email or IP; wait 15 minutes or clear the table locally |
