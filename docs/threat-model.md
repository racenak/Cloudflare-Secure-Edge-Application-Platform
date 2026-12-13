# Threat Model — Cloudflare DevSecOps Platform

> Method: STRIDE  
> Scope: GitHub source repository, CI/CD, Cloudflare infrastructure, Worker API, D1, secrets, and security telemetry.

## 1. Purpose

This threat model identifies important assets, trust boundaries, threat actors, abuse cases, and mitigations. It is a living document and must be updated when architecture or dependencies change.

## 2. Scope

### In scope

- GitHub repository, branches, pull requests, and Actions workflows.
- CI/CD secrets and Cloudflare API tokens.
- Terraform configuration and state.
- Cloudflare Workers and public API endpoints.
- D1 database and optional KV/R2 bindings.
- Authentication, authorization, and administrative routes.
- Application audit events and runtime logs.
- Edge security configuration where available.

### Out of scope

- Attacks against Cloudflare's internal infrastructure.
- Testing third-party systems without explicit authorization.
- Real customer or personal data.
- Production-scale load or denial-of-service testing.

## 3. Assets

| ID | Asset | Security property | Impact if compromised |
|---|---|---|---|
| A-01 | Cloudflare API token | Confidentiality | Account/resource takeover |
| A-02 | GitHub Actions secrets | Confidentiality | Unauthorized deployment |
| A-03 | Source repository | Integrity | Malicious code changes |
| A-04 | Terraform state | Confidentiality and integrity | Infrastructure disclosure or takeover |
| A-05 | Worker secrets | Confidentiality | Authentication or signing compromise |
| A-06 | D1 data | Confidentiality and integrity | Data exposure or tampering |
| A-07 | Admin API | Authorization | Privilege escalation |
| A-08 | Audit/security logs | Integrity and confidentiality | Loss of investigation evidence |
| A-09 | Deployment artifacts | Integrity | Supply-chain compromise |

## 4. Trust boundaries

1. External client to Cloudflare edge.
2. Cloudflare edge to Worker application.
3. Worker application to D1/KV/R2.
4. Developer workstation to GitHub.
5. GitHub Actions runner to Cloudflare API.
6. Terraform process to Cloudflare control plane.
7. Application runtime to logging/monitoring systems.

## 5. Threat actors

- Opportunistic internet attacker.
- Malicious or compromised dependency maintainer.
- Attacker with a leaked developer credential.
- Malicious contributor or compromised GitHub account.
- Authenticated low-privilege user attempting privilege escalation.
- Bot or automated client abusing public endpoints.

## 6. STRIDE analysis

| STRIDE | Example threat | Primary mitigation |
|---|---|---|
| Spoofing | Stolen credentials used to impersonate a user | Strong password hashing, token validation, MFA for operators |
| Tampering | Unauthorized modification of user or infrastructure data | Parameterized SQL, authorization, protected branches, reviewed IaC |
| Repudiation | Admin denies performing a sensitive action | Append-oriented audit events, timestamps, actor identity |
| Information disclosure | Secrets or private records exposed through API/logs | Secret management, response filtering, access control, log redaction |
| Denial of service | Login or API request flooding | Edge controls where available, application throttling, quotas |
| Elevation of privilege | Regular user invokes admin operation | Server-side RBAC and deny-by-default authorization |

## 7. Risk register

Use a 1–5 scale for likelihood and impact. Risk score = likelihood × impact. Scores are initial estimates and must be revisited after testing.

| ID | Threat | Likelihood | Impact | Score | Treatment |
|---|---|---:|---:|---:|---|
| T-01 | Cloudflare token committed to Git | 3 | 5 | 15 | Prevent, detect, rotate |
| T-02 | Malicious dependency introduced | 3 | 4 | 12 | Pin, scan, review |
| T-03 | SQL injection in API | 3 | 4 | 12 | Parameterized queries, validation, tests |
| T-04 | Broken access control | 3 | 5 | 15 | RBAC middleware and negative tests |
| T-05 | Brute-force login attempts | 4 | 3 | 12 | Rate controls and monitoring |
| T-06 | Terraform state exposed | 2 | 5 | 10 | Keep state out of Git; restrict access |
| T-07 | Sensitive values written to logs | 3 | 4 | 12 | Structured logging and redaction |
| T-08 | Unreviewed production deployment | 2 | 5 | 10 | Protected environment and approval |

## 8. Required security controls

### Identity and access

- Use scoped Cloudflare API tokens, not Global API Keys.
- Separate credentials for staging and production.
- Enable MFA on GitHub and Cloudflare accounts.
- Protect the default branch and require pull-request review.
- Apply least-privilege GitHub Actions permissions.
- Do not expose secrets to workflows triggered by untrusted fork pull requests.

### Application

- Hash passwords with a suitable password-hashing algorithm.
- Validate JWT signature, issuer, audience, and expiry.
- Enforce authorization on the server for every privileged operation.
- Use parameterized SQL.
- Validate request bodies and impose payload size limits.
- Redact credentials and sensitive fields from logs.

### Supply chain

- Scan dependencies and lockfiles.
- Pin third-party GitHub Actions to reviewed commit SHAs.
- Review dependency update pull requests.
- Generate and retain scan reports.
- Fail the pipeline for defined critical findings.

### Infrastructure

- Keep Terraform state out of the repository.
- Review `terraform plan` before applying changes.
- Separate environment resources.
- Avoid wildcard permissions in API tokens.
- Use synthetic data only.

## 9. Abuse cases and security tests

| Abuse case | Test | Expected result |
|---|---|---|
| Anonymous user accesses admin API | Request admin endpoint without token | 401/403 |
| User accesses another user's record | Change resource identifier | 403 or safe 404 |
| Malformed request body | Send invalid JSON/schema | 400 |
| SQL injection payload | Submit payload to search/input fields | No SQL execution |
| Secret committed | Add a synthetic test secret | Gitleaks fails |
| Vulnerable dependency | Add a controlled vulnerable test dependency in a branch | SCA policy blocks |
| Terraform misconfiguration | Add a deliberately insecure test resource | Checkov reports finding |
| Excessive login failures | Repeat controlled staging requests | Throttling or alert |

## 10. Residual risks

- Free-tier edge security features may be limited.
- Workers Logs are not a full SIEM.
- Rate limiting based on in-memory state is not reliable across distributed Worker instances.
- A compromised Cloudflare account may bypass application-level controls.
- Scanner results can contain false positives and false negatives.
- A passing scan does not prove the application is secure.

## 11. Review cadence

Review this document:
- When a new endpoint or binding is added.
- When authentication or authorization changes.
- When a new third-party dependency is introduced.
- Before production deployment.
- After a security incident or significant finding.
