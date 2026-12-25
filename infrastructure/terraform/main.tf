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

module "dns" {
  source = "./modules/dns"
  count  = var.cloudflare_zone_id == null ? 0 : 1

  zone_id = var.cloudflare_zone_id
  records = var.dns_records
}

module "security" {
  source = "./modules/security"
  count  = var.cloudflare_zone_id == null ? 0 : 1

  zone_id  = var.cloudflare_zone_id
  settings = var.zone_security_settings
}
