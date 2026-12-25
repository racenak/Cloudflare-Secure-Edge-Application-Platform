-- Detection: repeated authorization denials for one principal and resource.
-- Severity: medium. A low-privilege user probing admin paths should be
-- reviewed; investigate the account and any recent role changes.
SELECT
  actor_id,
  target_id AS path,
  COUNT(*) AS denied_attempts,
  MIN(created_at) AS first_seen,
  MAX(created_at) AS last_seen
FROM audit_events
WHERE event_type = 'authz_denied'
  AND outcome = 'denied'
  AND actor_id IS NOT NULL
  AND created_at >= CAST(strftime('%s', 'now') AS INTEGER) - 300
GROUP BY actor_id, target_id
HAVING COUNT(*) >= 3
ORDER BY denied_attempts DESC;
