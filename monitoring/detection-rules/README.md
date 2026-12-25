# Detection rules

SQL queries over D1 `audit_events` (Unix-second `created_at`). Run them from
the Cloudflare D1 console, `wrangler d1 execute`, or an approved read-only
reporting job. They are read-only and return only matching rows.

| File | Signal | Window | Threshold | Severity |
|---|---|---|---|---|
| `login-failures-by-ip.sql` | Failed logins per source IP | 15 min | 5 | High |
| `login-failures-by-target.sql` | Failed logins per email | 15 min | 5 | Medium/High |
| `login-blocked-burst.sql` | Throttled login attempts per IP | 15 min | 3 | High |
| `authz-denied-burst.sql` | Role denials per actor and path | 5 min | 3 | Medium |
| `login-success-after-failures.sql` | Success after failures for one email | 15 min | 3 failures | High |

Example:

```bash
pnpm --dir apps/api exec wrangler d1 execute DB --remote \
  --command "$(cat monitoring/detection-rules/login-failures-by-ip.sql)"
```

Triage with `docs/incident-response.md`; the application's own throttling
already blocks the login path after five failures per email or IP. Detection
rules add visibility, not prevention. SQL here is covered by
`apps/api/tests/monitoring.test.ts` against the real D1 schema; keep SQL
parameter-free and read-only, and add a test when adding a rule.
