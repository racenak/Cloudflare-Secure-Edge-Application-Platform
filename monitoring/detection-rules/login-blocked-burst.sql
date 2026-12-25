-- Detection: repeated throttled login attempts from one source IP.
-- Severity: high. Each login_blocked event is a request the API rejected with
-- 429; repeated blocks indicate an ongoing credential-stuffing attempt.
SELECT
  actor_ip,
  COUNT(*) AS blocked_attempts,
  MIN(created_at) AS first_seen,
  MAX(created_at) AS last_seen
FROM audit_events
WHERE event_type = 'login_blocked'
  AND outcome = 'denied'
  AND actor_ip IS NOT NULL
  AND created_at >= CAST(strftime('%s', 'now') AS INTEGER) - 900
GROUP BY actor_ip
HAVING COUNT(*) >= 3
ORDER BY blocked_attempts DESC;
