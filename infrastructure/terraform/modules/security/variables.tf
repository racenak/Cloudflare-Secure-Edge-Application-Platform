variable "zone_id" {
  description = "Cloudflare zone that owns the security settings."
  type        = string

  validation {
    condition     = length(trimspace(var.zone_id)) > 0
    error_message = "zone_id must not be empty."
  }
}

variable "settings" {
  description = "Cloudflare zone setting ID to value map; verify plan availability before applying."
  type        = map(string)
  default = {
    always_use_https         = "on"
    automatic_https_rewrites = "on"
    min_tls_version          = "1.2"
    tls_1_3                  = "on"
  }
}
