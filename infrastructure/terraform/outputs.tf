output "d1_databases" {
  description = "D1 database names and IDs to copy into apps/api/wrangler.jsonc."
  value = {
    for environment, database in cloudflare_d1_database.this : environment => {
      name = database.name
      id   = database.id
    }
  }
}
