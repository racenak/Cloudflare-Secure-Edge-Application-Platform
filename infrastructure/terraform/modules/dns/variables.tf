variable "zone_id" {
  description = "Cloudflare zone that owns the DNS records."
  type        = string

  validation {
    condition     = length(trimspace(var.zone_id)) > 0
    error_message = "zone_id must not be empty."
  }
}

variable "records" {
  description = "Map of logical record name to Cloudflare DNS record fields. ttl=1 means automatic."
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
