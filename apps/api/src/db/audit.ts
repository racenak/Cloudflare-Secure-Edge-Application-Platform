export type AuditEventRow = {
  id: string;
  eventType: string;
  actorId: string | null;
  actorIp: string | null;
  targetId: string | null;
  outcome: "success" | "failure" | "denied";
  detail: string | null;
  createdAt: number;
};

const INSERT_AUDIT_EVENT = `
INSERT INTO audit_events (id, event_type, actor_id, actor_ip, target_id, outcome, detail, created_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`;

const SELECT_AUDIT_EVENTS = `
SELECT id, event_type AS eventType, actor_id AS actorId, actor_ip AS actorIp,
       target_id AS targetId, outcome, detail, created_at AS createdAt
FROM audit_events
ORDER BY created_at DESC, id DESC
LIMIT ?
`;

export async function insertAuditEvent(db: D1Database, event: AuditEventRow): Promise<void> {
  await db
    .prepare(INSERT_AUDIT_EVENT)
    .bind(
      event.id,
      event.eventType,
      event.actorId,
      event.actorIp,
      event.targetId,
      event.outcome,
      event.detail,
      event.createdAt
    )
    .run();
}

export async function listAuditEvents(db: D1Database, limit = 100): Promise<AuditEventRow[]> {
  const { results } = await db
    .prepare(SELECT_AUDIT_EVENTS)
    .bind(limit)
    .all<AuditEventRow>();
  return results;
}
