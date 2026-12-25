output "setting_ids" {
  description = "Zone setting IDs keyed by Cloudflare setting name."
  value       = { for key, setting in cloudflare_zone_setting.this : key => setting.id }
}
