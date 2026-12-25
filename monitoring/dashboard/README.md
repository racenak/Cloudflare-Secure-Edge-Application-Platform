# Dashboard (optional stretch)

No custom dashboard is provisioned to stay on the Free tier. Use Workers Logs
in the Cloudflare dashboard with the structured JSON events emitted by
`logEvent()` (`event`, `level`, `actorId`, `targetId`, `outcome`), and run the
queries in `../detection-rules/` against D1 `audit_events` when reviewing an
incident or a staging test run.

Suggested saved filters:

- `event = "login_blocked"` — throttled login traffic.
- `event = "authz_denied"` — non-admin principals hitting admin routes.
- `event = "auth_failed"` — invalid or missing bearer tokens.
- `level = "error"` — application errors.

Before enabling Logpush or paid observability add-ons, verify current
Cloudflare plan availability, quotas, and billing.
