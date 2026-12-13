# Cloudflare DevSecOps Platform — Architecture

> Status: Target design, not current implemented state. See
> [codebase.md](codebase.md) for what exists now.
>
> Target: Cloudflare Free-tier-first portfolio project
> Runtime: Cloudflare Workers + TypeScript + Hono

## 1. Purpose

This project demonstrates a secure software delivery lifecycle for a serverless API hosted on Cloudflare. It combines application security, infrastructure as code, CI/CD security gates, edge protection, and security observability.

The design is intentionally modular. Optional services must remain disabled until their pricing, quotas, and account requirements have been verified.

## 2. Goals

- Deploy a TypeScript REST API to Cloudflare Workers.
- Store application data in Cloudflare D1.
- Manage supported Cloudflare resources with Terraform.
- Use Wrangler for Worker development and deployment.
- Run automated SAST, secret scanning, dependency scanning, IaC scanning, unit tests, and DAST.
- Apply authentication, authorization, input validation, and audit logging.
- Demonstrate edge security controls where the account plan and domain setup support them.
- Collect security events and document detection and incident-response procedures.

## 3. Non-goals

- Replacing a full SIEM or enterprise SOC.
- Providing a production-grade identity provider.
- Guaranteeing protection against every DDoS or application-layer attack.
- Assuming every Cloudflare product is available on the Free plan.
- Using production customer data.

## 4. Logical architecture

```mermaid
flowchart TD
    DEV[Developer] --> GH[GitHub Repository]
    GH --> CI[GitHub Actions]
    CI --> SAST[Semgrep]
    CI --> SECRET[Gitleaks]
    CI --> SCA[Trivy / OSV-Scanner]
    CI --> IAC[Checkov]
    CI --> TEST[Unit and Integration Tests]
    SAST --> GATE{Security gates pass?}
    SECRET --> GATE
    SCA --> GATE
    IAC --> GATE
    TEST --> GATE
    GATE -->|No| STOP[Block deployment]
    GATE -->|Yes| STAGE[Deploy staging]
    STAGE --> DAST[OWASP ZAP]
    DAST --> APPROVAL{Approved?}
    APPROVAL -->|No| STOP
    APPROVAL -->|Yes| PROD[Deploy production]

    USER[API Client] --> EDGE[Cloudflare Edge]
    EDGE --> WAF[WAF / Rate controls, if available]
    WAF --> WORKER[Cloudflare Worker API]
    WORKER --> AUTH[Authentication / RBAC]
    AUTH --> D1[(D1 Database)]
    WORKER --> EVENTS[Security and audit events]
    EVENTS --> LOGS[Workers Logs / D1]
```

## 5. Main components

| Component | Technology | Responsibility |
|---|---|---|
| API | TypeScript, Hono | REST endpoints and middleware |
| Runtime | Cloudflare Workers | Serverless execution |
| Relational data | Cloudflare D1 | Users, audit records, security events |
| Cache | Cloudflare KV | Non-sensitive cache or temporary values |
| Object storage | Cloudflare R2 (optional) | User-uploaded objects |
| CI/CD | GitHub Actions | Build, test, scan, deploy |
| SAST | Semgrep | Source-code security analysis |
| Secret scanning | Gitleaks | Detect committed credentials |
| SCA | Trivy, OSV-Scanner | Dependency vulnerability checks |
| IaC scanning | Checkov | Terraform misconfiguration checks |
| DAST | OWASP ZAP | Staging application testing |
| IaC | Terraform | Provision supported infrastructure |
| Worker deployment | Wrangler | Build and deploy Worker |
| Edge security | Cloudflare WAF, Turnstile, Access | Controls subject to plan and zone availability |
| Observability | Workers Logs and application events | Operational and security visibility |

## 6. Request flow

1. A client sends a request to the Worker endpoint.
2. Cloudflare's edge network receives the request.
3. Applicable edge security controls evaluate the request.
4. The Worker validates the request and applies authentication and authorization.
5. The Worker uses parameterized database queries to access D1.
6. Security-relevant actions produce structured audit events.
7. Logs and events are reviewed for errors and suspicious activity.

## 7. Environment strategy

| Environment | Purpose | Data |
|---|---|---|
| Local | Development and unit tests | Synthetic data |
| Staging | Integration and DAST | Synthetic test data |
| Production demo | Stable portfolio demonstration | Synthetic demo data only |

Use separate Worker names, D1 databases, KV namespaces, and secrets per environment. Never reuse production credentials in staging.

## 8. Trust boundaries

- GitHub repository and Actions runners are separate trust domains.
- Cloudflare account control plane is separate from Worker runtime.
- Public API clients are untrusted.
- Admin endpoints require explicit authorization.
- CI/CD credentials are highly sensitive and must be narrowly scoped.
- Logs are sensitive because they can contain identifiers and request metadata.

## 9. Security design principles

- Least privilege for Cloudflare API tokens and GitHub permissions.
- No secrets in source code, Terraform files, logs, or build artifacts.
- Parameterized SQL and schema-based input validation.
- Deny-by-default authorization for administrative functions.
- Security checks run on pull requests and before deployment.
- Separate staging and production resources.
- Document and approve security exceptions.
- Do not treat WAF as a replacement for secure application code.

## 10. Free-tier constraints

The project is designed to start on free plans, but availability and quotas can change. Before enabling a service, verify the current Cloudflare plan, account eligibility, quotas, and billing requirements.

The initial baseline should work with Workers, D1, Wrangler, GitHub Actions free allowance, and open-source scanners. WAF zone rules may require a domain/zone managed by the account. Optional R2, Queues, advanced API security, Logpush, and other features should be enabled only after reviewing current pricing.

## 11. Architecture decisions

| Decision | Rationale |
|---|---|
| Hono on Workers | Small TypeScript API suited to the Workers runtime |
| D1 for initial database | Simple serverless SQL persistence |
| Terraform + Wrangler | Terraform manages supported infrastructure; Wrangler handles Worker build/deploy |
| GitHub Actions | Common CI/CD platform with auditable workflows |
| DAST against staging only | Prevent accidental impact on production |
| Structured event schema | Enables consistent filtering and detection |

## 12. References

- Cloudflare Workers: https://developers.cloudflare.com/workers/
- Wrangler: https://developers.cloudflare.com/workers/wrangler/
- D1: https://developers.cloudflare.com/d1/
- Cloudflare Terraform: https://developers.cloudflare.com/terraform/
- Hono: https://hono.dev/docs/getting-started/cloudflare-workers/
