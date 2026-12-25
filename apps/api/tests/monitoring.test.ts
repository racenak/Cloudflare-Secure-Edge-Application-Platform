import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { insertAuditEvent, type AuditEventRow } from "../src/db/audit";
import { issueToken } from "../src/security/jwt";
import schemaText from "../../../monitoring/event-schema/audit-event.schema.json?raw";
import loginFailuresByIp from "../../../monitoring/detection-rules/login-failures-by-ip.sql?raw";
import loginFailuresByTarget from "../../../monitoring/detection-rules/login-failures-by-target.sql?raw";
import loginBlockedBurst from "../../../monitoring/detection-rules/login-blocked-burst.sql?raw";
import authzDeniedBurst from "../../../monitoring/detection-rules/authz-denied-burst.sql?raw";
import loginSuccessAfterFailures from "../../../monitoring/detection-rules/login-success-after-failures.sql?raw";

const app = createApp();
const now = () => Math.floor(Date.now() / 1000);
let seq = 0;

beforeEach(() => {
  seq = 0;
});

const addEvent = async (overrides: Partial<AuditEventRow> = {}) => {
  seq += 1;
  await insertAuditEvent(env.DB, {
    id: `evt-${seq}`,
    eventType: "login_failed",
    actorId: null,
    actorIp: "203.0.113.10",
    targetId: "user@example.invalid",
    outcome: "failure",
    detail: null,
    createdAt: now(),
    ...overrides,
  });
};

const rows = async (sql: string) =>
  (await env.DB.prepare(sql).all()).results as Array<Record<string, unknown>>;

describe("monitoring event schema", () => {
  it("matches events emitted by the API", async () => {
    const schema = JSON.parse(schemaText) as {
      additionalProperties: boolean;
      required: string[];
      properties: { eventType: { enum: string[] }; outcome: { enum: string[] } };
    };

    const login = await app.request(
      "/api/v1/auth/login",
      {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.50" },
        body: JSON.stringify({ email: "nobody@example.invalid", password: "wrong-password" }),
      },
      env,
    );
    expect(login.status).toBe(401);

    const token = await issueToken({ id: "admin-test", role: "admin" }, env.JWT_SECRET);
    const res = await app.request(
      "/api/v1/admin/audit",
      { headers: { authorization: `Bearer ${token}` } },
      env,
    );
    expect(res.status).toBe(200);
    const { events } = await res.json() as { events: Array<Record<string, unknown>> };
    expect(events).toHaveLength(1);
    const event = events[0];

    expect(schema.additionalProperties).toBe(false);
    for (const field of schema.required) expect(event).toHaveProperty(field);
    for (const key of Object.keys(event)) {
      expect(schema.properties).toHaveProperty(key);
    }
    expect(schema.properties.eventType.enum).toContain(event.eventType);
    expect(schema.properties.outcome.enum).toContain(event.outcome);
    expect(event).not.toHaveProperty("detail");
  });
});

describe("monitoring detection rules", () => {
  it("flags repeated failures per IP and per target within the window", async () => {
    for (let i = 0; i < 5; i++) {
      await addEvent({ createdAt: now() - 60 });
    }
    await addEvent({ createdAt: now() - 1200 });

    const byIp = await rows(loginFailuresByIp);
    expect(byIp).toHaveLength(1);
    expect(byIp[0]).toMatchObject({ actor_ip: "203.0.113.10", failures: 5 });

    const byTarget = await rows(loginFailuresByTarget);
    expect(byTarget).toHaveLength(1);
    expect(byTarget[0]).toMatchObject({ email: "user@example.invalid", failures: 5 });
  });

  it("flags throttled login bursts and authorization probing", async () => {
    for (let i = 0; i < 3; i++) {
      await addEvent({
        eventType: "login_blocked",
        outcome: "denied",
        actorIp: "198.51.100.20",
        createdAt: now() - 30,
      });
      await addEvent({
        eventType: "authz_denied",
        outcome: "denied",
        actorId: "u-probe",
        targetId: "/api/v1/admin/audit",
        createdAt: now() - 30,
      });
    }

    const blocked = await rows(loginBlockedBurst);
    expect(blocked).toHaveLength(1);
    expect(blocked[0]).toMatchObject({ actor_ip: "198.51.100.20", blocked_attempts: 3 });

    const denied = await rows(authzDeniedBurst);
    expect(denied).toHaveLength(1);
    expect(denied[0]).toMatchObject({ actor_id: "u-probe", denied_attempts: 3 });
  });

  it("flags a success after repeated failures for one account", async () => {
    for (let i = 0; i < 3; i++) {
      await addEvent({
        actorIp: `203.0.113.${i + 1}`,
        targetId: "target@example.invalid",
        createdAt: now() - 120,
      });
    }
    await addEvent({
      eventType: "login_success",
      outcome: "success",
      actorId: "u-target",
      actorIp: "198.51.100.99",
      targetId: "target@example.invalid",
      createdAt: now() - 10,
    });

    const suspicious = await rows(loginSuccessAfterFailures);
    expect(suspicious).toHaveLength(1);
    expect(suspicious[0]).toMatchObject({
      actor_id: "u-target",
      email: "target@example.invalid",
      prior_failures: 3,
    });
  });

  it("does not alert on stale events", async () => {
    for (let i = 0; i < 6; i++) {
      await addEvent({ createdAt: now() - 1200 });
      await addEvent({
        eventType: "login_blocked",
        outcome: "denied",
        createdAt: now() - 1200,
      });
      await addEvent({
        eventType: "authz_denied",
        outcome: "denied",
        actorId: "u-old",
        targetId: "/api/v1/admin/audit",
        createdAt: now() - 600,
      });
    }

    expect(await rows(loginFailuresByIp)).toHaveLength(0);
    expect(await rows(loginBlockedBurst)).toHaveLength(0);
    expect(await rows(authzDeniedBurst)).toHaveLength(0);
  });
});
