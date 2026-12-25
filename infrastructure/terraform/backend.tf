terraform {
  # Partial S3-compatible backend for Cloudflare R2. Supply bucket, endpoint,
  # and R2 credentials via -backend-config and AWS_* environment variables; see
  # README.md. Never commit backend.hcl or credentials.
  backend "s3" {
    key                         = "cloudflare-secure-edge/terraform.tfstate"
    region                      = "auto"
    skip_credentials_validation = true
    skip_metadata_api_check     = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    use_path_style              = true
    use_lockfile                = true
  }
}
