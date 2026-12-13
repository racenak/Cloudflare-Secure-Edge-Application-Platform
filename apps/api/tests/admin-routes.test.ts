import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { insertAuditEvent } from "../src/db/audit";
import { issueToken } from "../src/security/jwt";

const app = createApp();
const requestWith = (token: string) =>
  app.request("/api/v1/admin/audit", { headers: { authorization: `Bearer ${token}` } }, env);

describe("GET /api/v1/admin/audit", () => {
  it("rejects anonymous callers", async () => {
    const res = await app.request("/api/v1/admin/audit", undefined, env);
    expect(res.status).toBe(401);
  });

  it("rejects regular users", async () => {
    const token = await issueToken({ id: "u1", role: "user" }, env.JWT_SECRET);
    expect((await requestWith(token)).status).toBe(403);
  });

  it("returns the newest events to an admin", async () => {
    await insertAuditEvent(env.DB, {
      id: "e1", eventType: "login_failed", actorId: null, actorIp: "203.0.113.10",
      targetId: null, outcome: "failure", detail: '{"password":"hunter2"}', createdAt: 1,
    });
    const token = await issueToken({ id: "a1", role: "admin" }, env.JWT_SECRET);
    const res = await requestWith(token);
    expect(res.status).toBe(200);
    const body = await res.json() as { events: Array<Record<string, unknown>> };
    expect(body.events).toHaveLength(1);
    expect(body.events[0]).toMatchObject({ eventType: "login_failed", outcome: "failure" });
    expect(JSON.stringify(body)).not.toContain("hunter2");
    expect(JSON.stringify(body)).not.toContain("detail");
  });
});
