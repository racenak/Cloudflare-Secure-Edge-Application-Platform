# Terraform

This configuration owns the three D1 databases plus optional zone DNS records
and zone security settings. The Worker stays under Wrangler, matching the
ownership rule in `docs/deployment.md` §10. The three D1 databases are
provisioned and `0001_init.sql` is applied; the generated IDs are in
`apps/api/wrangler.jsonc`.

| Environment | D1 database |
|---|---|
| dev | `devsecops-db-dev` |
| staging | `devsecops-db-staging` |
| production | `devsecops-db-production` |

State is remote in a Cloudflare R2 bucket via the S3-compatible backend
declared in `backend.tf`. `.gitignore` excludes `.terraform/`, `*.tfstate`,
`*.tfvars`, plan files, and `backend.hcl`; never commit those or credentials.

## Prerequisites

- Terraform >= 1.10 (state locking uses S3 `use_lockfile`)
- Cloudflare API token with account `D1: Edit` (plus zone DNS/security read/edit
  only when applying the optional modules)
- Cloudflare account ID
- R2 state bucket (one-time bootstrap) and an R2 API token with Object Read &
  Write limited to that bucket

Bootstrap the state bucket once (dashboard or Wrangler; it is intentionally not
managed by this root configuration because it stores this configuration's
state):

```bash
pnpm --dir apps/api exec wrangler r2 bucket create devsecops-terraform-state
```

Create an R2 API token for that bucket, then configure the backend locally:

```bash
cp infrastructure/terraform/backend.hcl.example infrastructure/terraform/backend.hcl
# edit backend.hcl with your R2 endpoint (https://<account-id>.r2.cloudflarestorage.com)
export AWS_ACCESS_KEY_ID="<R2 access key id>"
export AWS_SECRET_ACCESS_KEY="<R2 secret access key>"
```

If this workspace still has local state from the earlier D1 run, migrate it
once with `terraform init -migrate-state -backend-config=backend.hcl`. Never
commit `backend.hcl` or R2 credentials.

## Initialize and plan

```bash
export CLOUDFLARE_API_TOKEN="..."
export CLOUDFLARE_ACCOUNT_ID="..."
export TF_VAR_cloudflare_account_id="$CLOUDFLARE_ACCOUNT_ID"
cd infrastructure/terraform
terraform init -backend-config=backend.hcl
terraform fmt -check -recursive
terraform validate
terraform plan
```

Review the plan before applying. With no zone variables set, it manages only
the three D1 databases.

```bash
terraform apply
terraform output -json d1_databases
```

> Known provider quirk: `terraform plan` may keep showing in-place updates for
> `file_size`, `num_tables`, and `version`. These are provider-computed D1
> metadata, not configuration changes; applying them only refreshes state. Do
> not treat that repeat diff as schema drift.

Copy each ID into the matching `database_id` in `apps/api/wrangler.jsonc`, then
apply migrations with Wrangler:

```bash
pnpm --dir apps/api exec wrangler d1 migrations apply DB --remote
pnpm --dir apps/api exec wrangler d1 migrations apply DB --remote --env staging
pnpm --dir apps/api exec wrangler d1 migrations apply DB --remote --env production
```

CI runs `terraform init -backend=false` and `terraform validate`, so it needs no
R2 credentials.

## Optional DNS and security modules

Both optional modules stay disabled while `cloudflare_zone_id` is `null` (the
default). When a zone ID is supplied, `modules/dns` manages the entries in
`dns_records` and `modules/security` manages the zone settings in
`zone_security_settings`. Set either map to `{}` to skip its resources, and
verify current Free-tier plan availability before applying. No Worker resources
are managed here; Worker routes/custom domains remain Wrangler-owned.

Example variables (use a tfvars file that stays gitignored):

```hcl
cloudflare_zone_id = "<zone-id>"
dns_records = {
  api = {
    name    = "api.example.com"
    type    = "AAAA"
    content = "100::"
    proxied = true
    comment = "Example proxied placeholder"
  }
}
```

The `dns` module supports record fields `name`, `type`, `content`, `ttl`
(default `1`, automatic), `proxied`, `priority`, and `comment`. The `security`
module takes a Cloudflare zone-setting ID to string value map; defaults are
`always_use_https = "on"`, `automatic_https_rewrites = "on"`,
`min_tls_version = "1.2"`, and `tls_1_3 = "on"`.

## Existing databases

If a D1 database already exists, import it instead of creating a duplicate:

```bash
terraform import 'cloudflare_d1_database.this["dev"]' "$CLOUDFLARE_ACCOUNT_ID/<database-id>"
```

Import each environment before running `terraform plan`.

## Ownership

- Terraform: D1 databases and optional zone DNS/security settings.
- Wrangler: Worker build, deploy, secrets, routes/custom domains, and D1
  migrations.
- Do not add a `cloudflare_workers_script` resource here without changing the
  deployment ownership rule first.
