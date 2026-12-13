# Incident Response Playbook

> Scope: Security incidents affecting the Cloudflare DevSecOps portfolio project.

## 1. Purpose

Provide a repeatable process to detect, triage, contain, eradicate, recover from, and learn from security incidents.

## 2. Severity levels

| Severity | Definition | Example | Initial action |
|---|---|---|---|
| Critical | Confirmed compromise of account, deployment credentials, or sensitive data | Cloudflare token exposed and used | Immediate containment |
| High | Likely unauthorized access or exploitable application weakness | Admin API accessible to ordinary user | Restrict access and investigate |
| Medium | Suspicious activity with limited confirmed impact | Repeated failed logins | Investigate and monitor |
| Low | Informational or blocked activity | Invalid request rejected | Record and review |

These are project triage categories, not a formal external SLA.

## 3. Response lifecycle

```mermaid
flowchart TD
    A[Alert or Report] --> B[Validate and Triage]
    B --> C[Preserve Evidence]
    C --> D[Contain]
    D --> E[Eradicate Root Cause]
    E --> F[Recover]
    F --> G[Validate Security]
    G --> H[Post-Incident Review]
```

## 4. Roles

For a solo portfolio project, one person may perform all roles, but record which responsibility is being performed.

| Role | Responsibility |
|---|---|
| Incident Lead | Owns decisions and timeline |
| Investigator | Reviews logs, commits, and events |
| Operator | Rotates credentials and deploys fixes |
| Reviewer | Checks remediation and approves recovery |

## 5. Scenario A — Cloudflare API token exposure

### Indicators

- Gitleaks reports a credential pattern.
- Unexpected Cloudflare resource changes.
- Unknown deployment activity.
- Token appears in a public commit, issue, log, or artifact.

### Response

1. Treat the token as compromised; do not wait for proof of misuse.
2. Revoke the exposed token in Cloudflare.
3. Create a replacement token with minimum required permissions.
4. Update GitHub secrets and local secret stores.
5. Review Cloudflare audit activity and GitHub Actions runs.
6. Inspect Worker deployments, DNS, bindings, and security settings for unexpected changes.
7. Remove the exposed value from repository history where appropriate, but do not treat history rewriting as a substitute for revocation.
8. Re-run secret scanning.
9. Document scope, timeline, and remediation.

## 6. Scenario B — Suspected account takeover

1. Disable or restrict the affected test account.
2. Revoke relevant sessions or tokens.
3. Preserve relevant authentication and audit events.
4. Review account changes and privileged actions.
5. Reset credentials through the approved process.
6. Verify MFA and operator account security.
7. Restore access only after validation.

## 7. Scenario C — Vulnerable dependency

1. Identify the package, version, advisory, and affected code path.
2. Determine whether the vulnerable code is reachable.
3. Upgrade to a fixed version where available.
4. Run unit, integration, and security tests.
5. Rebuild and deploy staging.
6. Run DAST and regression tests.
7. Deploy production only after approval.
8. Record any accepted residual risk and expiry date.

## 8. Scenario D — Suspicious API abuse

1. Identify the endpoint and event pattern.
2. Confirm whether requests were blocked or processed.
3. Apply available edge controls or application-level throttling.
4. Disable or restrict affected test credentials if necessary.
5. Review database changes and audit events.
6. Fix the underlying authorization or validation issue.
7. Re-test with controlled staging traffic.

Do not respond with broad IP blocking unless the evidence supports it; shared IPs can represent legitimate users.

## 9. Evidence handling

Record:
- Incident ID.
- UTC timestamps.
- Reporter and responder.
- Affected environment and resources.
- Relevant commit SHA and deployment ID.
- Redacted logs and scan reports.
- Actions performed and approvals.
- Data potentially affected.
- Recovery validation.

Never paste active tokens, passwords, session cookies, or private user data into the incident report.

## 10. Recovery checklist

- [ ] Root cause identified or documented as unknown.
- [ ] Compromised credentials revoked.
- [ ] Corrected code/configuration reviewed.
- [ ] Security scans rerun.
- [ ] Staging tests pass.
- [ ] Production state verified.
- [ ] Monitoring rules updated.
- [ ] Stakeholders informed where applicable.
- [ ] Post-incident review completed.

## 11. Post-incident review template

### Summary
What happened, when, and what was affected?

### Impact
Was confidentiality, integrity, or availability affected?

### Root cause
Which technical or process weakness enabled the incident?

### Detection
How was the incident discovered? Was detection timely?

### Response
What containment and recovery steps were taken?

### Corrective actions
| Action | Owner | Priority | Due date | Status |
|---|---|---|---|---|
| Example action | Project owner | High | YYYY-MM-DD | Open |

### Lessons learned
What should change in architecture, CI/CD, access control, or monitoring?
