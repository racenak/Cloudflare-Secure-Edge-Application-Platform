# Terraform

This baseline owns the three D1 databases only. The Worker stays under
Wrangler, matching the ownership rule in `docs/deployment.md`. The three
databases are provisioned in this workspace and `0001_init.sql` is applied;
the generated IDs are in `apps/api/wrangler.jsonc`.

| Environment | D1 database |
|---|---|
| dev | `devsecops-db-dev` |
| staging | `devsecops-db-staging` |
| production | `devsecops-db-production` |

State is local for now. `.gitignore` excludes `.terraform/`, `*.tfstate`, and
`*.tfvars`; never commit those.

## Prerequisites

- Terraform >= 1.5
- Cloudflare API token with account `D1: Edit`
- Cloudflare account ID

```bash
export CLOUDFLARE_API_TOKEN="..."
export CLOUDFLARE_ACCOUNT_ID="..."
export TF_VAR_cloudflare_account_id="$CLOUDFLARE_ACCOUNT_ID"
```

## Initialize and plan

```bash
cd infrastructure/terraform
terraform init
terraform fmt -check
terraform validate
terraform plan
```

Review the plan before applying. This creates three D1 databases, nothing else.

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

## Existing databases

If a database already exists, import it instead of creating a duplicate:

```bash
terraform import 'cloudflare_d1_database.this["dev"]' "$CLOUDFLARE_ACCOUNT_ID/<database-id>"
```

Import each environment before running `terraform plan`.

## Ownership

- Terraform: D1 databases.
- Wrangler: Worker build, deploy, secrets, and D1 migrations.
- Do not add a `cloudflare_workers_script` resource here without changing the
  deployment ownership rule first.
