-- Detection: successful login shortly after repeated failures for the same
-- email. Severity: high when failures came from other IPs; treat as possible
-- account takeover and review the actor's subsequent requests.
SELECT
  s.id AS success_event_id,
  s.actor_id,
  s.target_id AS email,
  s.actor_ip,
  s.created_at AS success_at,
  COUNT(f.id) AS prior_failures
FROM audit_events AS s
JOIN audit_events AS f
  ON f.event_type = 'login_failed'
 AND f.outcome = 'failure'
 AND f.target_id = s.target_id
 AND f.created_at BETWEEN s.created_at - 900 AND s.created_at
WHERE s.event_type = 'login_success'
  AND s.outcome = 'success'
  AND s.created_at >= CAST(strftime('%s', 'now') AS INTEGER) - 900
GROUP BY s.id, s.actor_id, s.target_id, s.actor_ip, s.created_at
HAVING COUNT(f.id) >= 3
ORDER BY prior_failures DESC, s.created_at DESC;
