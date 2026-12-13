# Attack Scenarios and Security Validation

> All tests in this document must be performed only against the local lab or a staging environment that you own or are explicitly authorized to test.

## 1. Testing rules

- Never run active scans against unrelated public services.
- Use synthetic accounts and data.
- Keep test traffic low and controlled.
- Do not perform denial-of-service testing.
- Do not use real credentials or secrets in test payloads.
- Capture the test date, environment, tool version, result, and evidence.

## 2. Scenario matrix

| ID | Scenario | Control | Expected outcome |
|---|---|---|---|
| AS-01 | Unauthenticated admin access | Authentication + RBAC | 401/403 |
| AS-02 | Horizontal privilege escalation | Object-level authorization | Access denied |
| AS-03 | SQL injection attempt | Parameterized SQL | No query manipulation |
| AS-04 | Reflected/stored XSS | Output encoding and validation | Input not executed |
| AS-05 | Brute-force login simulation | Rate controls | Requests throttled or alert raised |
| AS-06 | Secret committed to repository | Gitleaks | CI fails |
| AS-07 | Vulnerable dependency | Trivy/OSV-Scanner | Policy blocks release |
| AS-08 | Insecure Terraform configuration | Checkov | CI fails |
| AS-09 | Missing security headers | Security-header tests | CI reports failure |
| AS-10 | Oversized request | Payload limits | Request rejected safely |

## 3. Authentication and authorization

### Test: anonymous admin access

```bash
curl -i https://YOUR_STAGING_URL/api/v1/admin/audit
```

Expected:
- HTTP 401 or 403.
- No audit data returned.
- No stack trace or internal implementation detail disclosed.

### Test: low-privilege user accessing admin function

1. Create a synthetic account with role `user`.
2. Authenticate as that account.
3. Request an administrative endpoint.
4. Confirm the API rejects the request.
5. Confirm an appropriate security event is recorded without logging the token.

Expected:
- HTTP 403 or safe 404.
- No privileged action occurs.

## 4. Input validation and SQL injection

Use a harmless test string in a staging input field:

```text
' OR '1'='1
```

Expected:
- Input is treated as data, not executable SQL.
- The application uses parameterized statements.
- No additional records are returned.
- The response does not expose SQL statements or database errors.

Do not rely on WAF detection as the primary SQL injection defense.

## 5. XSS validation

Use a harmless marker in a staging text field:

```html
<script>alert(1)</script>
```

Expected:
- The application rejects or safely encodes the value.
- The browser does not execute the supplied script.
- Stored content is encoded at output.

Do not test against real users or production data.

## 6. Controlled login-abuse test

Use a dedicated synthetic account and a small number of requests. Do not create high-volume traffic.

```bash
for i in $(seq 1 6); do
  curl -s -o /dev/null -w "%{http_code}\n" \
    -X POST "https://YOUR_STAGING_URL/api/v1/auth/login" \
    -H "Content-Type: application/json" \
    -d '{"email":"lab-user@example.invalid","password":"incorrect-test-password"}'
done
```

Expected:
- Failed attempts are counted.
- The configured application-level control responds according to policy.
- An alert/event is emitted at the defined threshold.

The example assumes the API has an application-level rate-control implementation. It does not prove that Cloudflare edge Rate Limiting is enabled.

## 7. Secret scanning test

Create a disposable test file containing a clearly fake token-like string, run Gitleaks, verify that it reports a finding, then remove the file.

```bash
gitleaks detect --source . --no-git --redact
```

Do not place a real credential in the repository to test the scanner.

## 8. Dependency and IaC scanning

```bash
trivy fs --scanners vuln,misconfig,secret .
checkov -d infrastructure/terraform
```

Record:
- Tool version.
- Scan target and commit SHA.
- Finding ID and severity.
- Whether the finding is valid.
- Remediation or approved exception.

## 9. DAST against staging

Example passive baseline scan:

```bash
docker run --rm -t ghcr.io/zaproxy/zaproxy:stable \
  zap-baseline.py -t https://YOUR_STAGING_URL
```

Use active scanning only against an isolated staging environment with explicit authorization and a defined scope. Review the ZAP report manually; do not treat every alert as a confirmed vulnerability.

## 10. Evidence template

For each test, record:

| Field | Value |
|---|---|
| Test ID | AS-XX |
| Date/time | UTC timestamp |
| Environment | Local / Staging |
| Commit SHA | Git commit |
| Tool/version | Scanner and version |
| Preconditions | Test account and configuration |
| Steps | Reproducible steps |
| Expected result | Security requirement |
| Actual result | Observed behavior |
| Status | Pass / Fail / Inconclusive |
| Evidence | Redacted report or screenshot |
| Remediation | Issue or pull request |

## 11. Exit criteria

A release candidate is ready for review when:
- All required security tests have a recorded result.
- No unresolved Critical finding remains.
- High findings are fixed or have a documented, approved exception.
- Authentication and authorization negative tests pass.
- DAST has been run against staging.
- Evidence is attached to the release or pull request.
