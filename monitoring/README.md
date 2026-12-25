# Observability

Free-tier-first monitoring for the Worker API:

- `monitoring/event-schema/` — JSON Schema and field contract for audit events.
- `monitoring/detection-rules/` — tested SQL queries over D1 `audit_events` for
  brute-force, throttling, authorization-probing, and takeover signals.
- `monitoring/dashboard/` — optional Workers Logs saved-query notes. No paid
  SIEM, Logpush, or custom dashboard resource is provisioned; Workers Logs and
  D1 are the current evidence sources.
