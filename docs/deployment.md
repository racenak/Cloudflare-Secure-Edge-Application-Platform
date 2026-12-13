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

## 4. Create D1

```bash
npx wrangler d1 create devsecops-db-dev
```

Copy the returned database ID into the development Worker configuration. Do not copy an example ID from documentation.

`migrations/0001_init.sql` is checked in. Apply it:

```bash
npx wrangler d1 migrations apply DB --local
npx wrangler d1 migrations apply DB --remote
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

Configure a separate staging Worker and separate D1 database. Then:

```bash
npx wrangler deploy --env staging
```

The exact environment names and bindings must match the repository's Wrangler configuration.

## 10. Configure Terraform

Set a scoped Cloudflare API token in the environment:

```bash
export CLOUDFLARE_API_TOKEN="YOUR_SCOPED_TOKEN"
```

Initialize and validate:

```bash
cd infrastructure/terraform
terraform init
terraform fmt -check
terraform validate
terraform plan
```

Review the plan before applying:

```bash
terraform apply
```

Never commit `.terraform/`, state files, plan files containing sensitive values, or credentials.

Important ownership rule:
- Terraform manages resources declared in Terraform.
- Wrangler builds and deploys the Worker in the initial implementation.
- Do not manage the same resource with both tools.

## 11. Configure GitHub Actions

Create repository secrets only for the required deployment workflows:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

Use a narrowly scoped token. Prefer separate staging and production credentials. Configure GitHub Environments and required reviewers for production where available.

Set workflow permissions to the minimum required. Pin third-party actions to reviewed commit SHAs before treating the pipeline as a secure release process.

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
gitleaks detect --source . --no-git --redact
semgrep scan --config p/default .
trivy fs --scanners vuln,misconfig,secret .
checkov -d infrastructure/terraform
```

Run ZAP baseline against staging:

```bash
docker run --rm -t ghcr.io/zaproxy/zaproxy:stable \
  zap-baseline.py -t https://YOUR_STAGING_URL
```

Review and triage findings. A scan passing does not guarantee that the application is secure.

## 14. Production deployment

Before production:
- Verify staging tests and DAST results.
- Review Terraform plan.
- Verify secrets and token scopes.
- Confirm production resources are separate.
- Require an explicit approval step.
- Record the deployed commit SHA.
- Have a rollback procedure.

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
| Terraform wants to replace a resource | Review state, provider version, resource ownership |
| DAST cannot reach staging | URL, access policy, TLS, and staging availability |
| Login returns 429 immediately | `login_attempts` has 5+ recent failures for the email or IP; wait 15 minutes or clear the table locally |
