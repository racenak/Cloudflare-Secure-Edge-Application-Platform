# Audit event schema

`audit-event.schema.json` (JSON Schema 2020-12) describes the canonical
security audit event written by `audit()` in `apps/api/src/security/audit.ts`;
it matches D1 `audit_events` rows and the admin API response (which omits
`detail`). Structured Workers Logs lines use `ts`, `level`, and `event`, and
carry the same actor/target/outcome/detail fields with sensitive keys redacted.

Current event types:

| Event type | Outcome | Target | Meaning |
|---|---|---|---|
| `login_success` | `success` | email | Password verified; token issued |
| `login_failed` | `failure` | email | Unknown email or wrong password |
| `login_blocked` | `denied` | email | Login throttled (5 failures per 15 minutes) |
| `authz_denied` | `denied` | request path | Valid token lacked the required role |

`detail` is optional because the admin API deliberately removes it. In D1 it
is serialized JSON text or `null`; in `logEvent()` output it is an object with
credential-like keys replaced by `[REDACTED]`. Never add passwords, tokens,
cookies, authorization headers, or raw request bodies to event detail.
