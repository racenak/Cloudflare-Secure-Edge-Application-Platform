variable "cloudflare_account_id" {
  description = "Cloudflare account ID that owns the D1 databases."
  type        = string
  nullable    = false

  validation {
    condition     = length(trimspace(var.cloudflare_account_id)) > 0
    error_message = "Set TF_VAR_cloudflare_account_id or pass -var=\"cloudflare_account_id=...\"."
  }
}
