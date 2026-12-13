# Phase 3 Security Evidence

Current as of 2026-12-14. Run `make test` and `make scan` to refresh.

| ID | Control | Test or command | Expected |
|---|---|---|---|
| AS-01 | Anonymous admin access | `apps/api/tests/security.test.ts` → AS-01 | 401 anonymous, 403 regular user, no event data |
| AS-02 | Horizontal privilege escalation | `apps/api/tests/security.test.ts` → AS-02 | Cross-user read is 404 `not_found` |
| AS-03 | SQL injection | `apps/api/tests/security.test.ts` → AS-03 | Payload stored literally; injected ID is 404 |
| AS-04 | Cross-site scripting | `apps/api/tests/security.test.ts` → AS-04 | Script body returned as JSON with `nosniff` |
| AS-05 | Login brute force | `apps/api/tests/security.test.ts` → AS-05 | Sixth failure from one IP is 429 with `Retry-After: 900` |
| AS-06 | Committed secret | `gitleaks git` + `gitleaks dir` via `make scan` | No leaks; local `.env` allowlisted |
| AS-07 | Vulnerable dependency | `trivy fs` via `make scan` | No HIGH/CRITICAL vulnerabilities |
| AS-08 | Insecure Terraform | `checkov` via `make scan` | Zero failed checks |
| AS-09 | Missing security headers | `apps/api/tests/security.test.ts` → AS-09 | CSP, nosniff, DENY, no-referrer present |
| AS-10 | Oversized request | `apps/api/tests/security.test.ts` → AS-10 | 413 and zero records stored |

## Scanner notes

- Gitleaks scans git history and the working tree. `.env`, `.dev.vars`,
  Terraform state, `.terraform/`, `.wrangler/`, and `node_modules/` are
  allowlisted locally; history scanning still catches a committed secret.
- Trivy skips local secrets/state through `security/trivy/trivy.yaml`.
- Checkov has no Cloudflare D1 policies in the installed policy set, so it
  reports zero resources for the current Terraform. The config is ready for
  future Terraform resources; Trivy misconfiguration scanning is the current
  Terraform check.
- Semgrep runs `security/semgrep/rules.yml` plus `p/default`. The project rules
  block SQL string-building, dynamic code execution, and HTML responses.
