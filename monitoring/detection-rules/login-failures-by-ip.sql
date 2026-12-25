-- Detection: repeated login failures from one source IP.
-- Severity: high when the application rate-limit window (5 failures / 15 min)
-- is reached. Confirm the IP is not a shared staging/NAT egress before blocking.
SELECT
  actor_ip,
  COUNT(*) AS failures,
  MIN(created_at) AS first_seen,
  MAX(created_at) AS last_seen
FROM audit_events
WHERE event_type = 'login_failed'
  AND outcome = 'failure'
  AND actor_ip IS NOT NULL
  AND created_at >= CAST(strftime('%s', 'now') AS INTEGER) - 900
GROUP BY actor_ip
HAVING COUNT(*) >= 5
ORDER BY failures DESC;
