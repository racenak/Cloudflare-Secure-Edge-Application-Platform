provider "cloudflare" {}

locals {
  d1_databases = {
    dev        = "devsecops-db-dev"
    staging    = "devsecops-db-staging"
    production = "devsecops-db-production"
  }
}

resource "cloudflare_d1_database" "this" {
  for_each = local.d1_databases

  account_id = var.cloudflare_account_id
  name       = each.value
}
