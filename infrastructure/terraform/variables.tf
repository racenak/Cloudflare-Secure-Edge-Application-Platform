variable "cloudflare_zone_id" {
  description = "Optional Cloudflare zone ID for DNS and security modules; null skips both modules."
  type        = string
  default     = null
}

variable "dns_records" {
  description = "Optional DNS records keyed by logical name, applied only when cloudflare_zone_id is set."
  type = map(object({
    name     = string
    type     = string
    content  = optional(string)
    ttl      = optional(number, 1)
    proxied  = optional(bool)
    priority = optional(number)
    comment  = optional(string)
  }))
  default = {}
}

variable "zone_security_settings" {
  description = "Optional zone security setting ID to value map, applied only when cloudflare_zone_id is set."
  type        = map(string)
  default = {
    always_use_https         = "on"
    automatic_https_rewrites = "on"
    min_tls_version          = "1.2"
    tls_1_3                  = "on"
  }
}

variable "cloudflare_account_id" {
  description = "Cloudflare account ID that owns the D1 databases."
  type        = string
  nullable    = false

  validation {
    condition     = length(trimspace(var.cloudflare_account_id)) > 0
    error_message = "Set TF_VAR_cloudflare_account_id or pass -var=\"cloudflare_account_id=...\"."
  }
}
