output "d1_databases" {
  description = "D1 database names and IDs to copy into apps/api/wrangler.jsonc."
  value = {
    for environment, database in cloudflare_d1_database.this : environment => {
      name = database.name
      id   = database.id
    }
  }
}

output "dns_record_ids" {
  description = "DNS record IDs keyed by logical name; empty when cloudflare_zone_id is not set."
  value       = try(module.dns[0].record_ids, {})
}

output "zone_security_setting_ids" {
  description = "Zone security setting IDs keyed by setting name; empty when cloudflare_zone_id is not set."
  value       = try(module.security[0].setting_ids, {})
}
