output "record_ids" {
  description = "DNS record IDs keyed by logical record name."
  value       = { for key, record in cloudflare_dns_record.this : key => record.id }
}
