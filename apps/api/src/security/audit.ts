import type { AppContext } from "../types";
import { insertAuditEvent } from "../db/audit";
import { logEvent, redact } from "./logger";

export type AuditInput = {
  eventType: string;
  outcome: "success" | "failure" | "denied";
  actorId?: string | null;
  targetId?: string | null;
  detail?: Record<string, unknown>;
};

export async function audit(c: AppContext, input: AuditInput): Promise<void> {
  const actorId = input.actorId ?? null;
  const targetId = input.targetId ?? null;
  const detail = input.detail === undefined ? null : JSON.stringify(redact(input.detail));

  logEvent(input.outcome === "success" ? "info" : "warn", input.eventType, {
    actorId,
    targetId,
    outcome: input.outcome,
    detail: input.detail === undefined ? null : redact(input.detail),
  });

  await insertAuditEvent(c.env.DB, {
    id: crypto.randomUUID(),
    eventType: input.eventType,
    actorId,
    actorIp: c.req.header("cf-connecting-ip") ?? null,
    targetId,
    outcome: input.outcome,
    detail,
    createdAt: Math.floor(Date.now() / 1000),
  });
}
