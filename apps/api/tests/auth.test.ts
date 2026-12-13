import { Hono } from "hono";
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { auth, requireRole } from "../src/middleware/auth";
import { issueToken } from "../src/security/jwt";
import type { AppEnv } from "../src/types";

const makeApp = () => {
  const app = new Hono<AppEnv>();
  app.use("/protected", auth);
  app.get("/protected", (c) => c.json(c.get("auth")));
  app.use("/admin", auth, requireRole("admin"));
  app.get("/admin", (c) => c.json({ ok: true }));
  return app;
};

describe("auth middleware", () => {
  it("rejects missing, malformed, and invalid tokens", async () => {
    const app = makeApp();
    expect((await app.request("/protected", undefined, env)).status).toBe(401);
    expect((await app.request("/protected", { headers: { authorization: "Basic x" } }, env)).status).toBe(401);
    expect((await app.request("/protected", { headers: { authorization: "Bearer garbage" } }, env)).status).toBe(401);
  });

  it("passes the identity to the handler", async () => {
    const app = makeApp();
    const token = await issueToken({ id: "u1", role: "user" }, env.JWT_SECRET);
    const res = await app.request("/protected", { headers: { authorization: `Bearer ${token}` } }, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ userId: "u1", role: "user" });
  });
});

describe("requireRole", () => {
  it("denies a user and records the denial", async () => {
    const app = makeApp();
    const token = await issueToken({ id: "u1", role: "user" }, env.JWT_SECRET);
    const res = await app.request("/admin", { headers: { authorization: `Bearer ${token}` } }, env);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
    const { results } = await env.DB.prepare(
      "SELECT event_type AS eventType, outcome FROM audit_events WHERE event_type = 'authz_denied'"
    ).all<{ eventType: string; outcome: string }>();
    expect(results).toEqual([{ eventType: "authz_denied", outcome: "denied" }]);
  });

  it("allows an admin", async () => {
    const app = makeApp();
    const token = await issueToken({ id: "a1", role: "admin" }, env.JWT_SECRET);
    const res = await app.request("/admin", { headers: { authorization: `Bearer ${token}` } }, env);
    expect(res.status).toBe(200);
  });
});
