-- Detection: repeated login failures against one email/account.
-- Severity: medium/high. Rotate the password if a success follows these
-- failures, and check the source IPs before blocking the account.
SELECT
  target_id AS email,
  COUNT(*) AS failures,
  COUNT(DISTINCT actor_ip) AS distinct_ips,
  MIN(created_at) AS first_seen,
  MAX(created_at) AS last_seen
FROM audit_events
WHERE event_type = 'login_failed'
  AND outcome = 'failure'
  AND target_id IS NOT NULL
  AND created_at >= CAST(strftime('%s', 'now') AS INTEGER) - 900
GROUP BY target_id
HAVING COUNT(*) >= 5
ORDER BY failures DESC;
