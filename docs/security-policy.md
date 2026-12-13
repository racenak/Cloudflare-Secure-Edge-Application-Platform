# Security Policy

## 1. Supported environments

Security testing is permitted only against:
- Local development instances.
- The project's own Cloudflare staging Worker.
- Cloudflare resources owned or administered by the project owner.
- Explicitly authorized test environments.

Do not test unrelated websites, Cloudflare tenants, or third-party infrastructure.

## 2. Vulnerability reporting

For this portfolio project, report findings through a private repository issue or the project owner's designated contact method. Do not publish sensitive exploit details before remediation.

A report should include:
- Affected component and version.
- Environment and timestamp.
- Reproduction steps using synthetic data.
- Expected and observed behavior.
- Potential impact.
- Suggested mitigation.
- Redacted evidence.

## 3. Secure development requirements

- No secrets or credentials in source control.
- No plaintext passwords.
- Parameterized SQL only.
- Server-side authorization on protected operations.
- Validate all untrusted input.
- Redact secrets and sensitive data from logs.
- Use supported and maintained dependencies.
- Review changes to workflows and infrastructure.
- Separate staging and production credentials and resources.

## 4. CI/CD requirements

The pipeline should fail for:
- Detected secrets.
- Critical vulnerabilities under the project's vulnerability policy.
- Critical SAST findings.
- Failed required tests.
- Disallowed Terraform misconfigurations.
- Missing required scan reports.

High-severity findings require remediation or a documented exception approved by the project owner. Every exception must include rationale, compensating controls, owner, and expiry date.

## 5. Credential management

- Use scoped Cloudflare API tokens.
- Never use the Global API Key in CI.
- Store deployment credentials in GitHub Secrets or an approved secret store.
- Rotate credentials after suspected exposure.
- Avoid printing secrets in workflow logs.
- Use separate credentials for staging and production.

## 6. Data handling

- Use synthetic data only.
- Do not collect unnecessary personal information.
- Do not store passwords, tokens, or session cookies in audit logs.
- Apply a defined retention policy to security events.
- Restrict access to logs and exported reports.

## 7. Responsible testing

- No denial-of-service testing.
- No destructive testing against production.
- No credential stuffing using real accounts.
- No exploitation of third-party services.
- Keep DAST and active testing scoped to staging.
- Stop testing if unexpected impact occurs.

## 8. Change management

Security-sensitive changes require:
1. A pull request.
2. Automated tests and scans.
3. Review of infrastructure plans.
4. Documentation updates.
5. Approval before production deployment.

## 9. Policy review

Review this policy when:
- New services or endpoints are introduced.
- Authentication or deployment workflows change.
- A security incident occurs.
- Cloudflare plan or product capabilities change.
