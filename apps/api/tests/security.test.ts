import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { createUser } from "../src/db/users";
import { issueToken } from "../src/security/jwt";
import { hashPassword } from "../src/security/password";

const app = createApp();
const user = { id: "sec-u1", email: "sec-u1@example.invalid", passwordHash: "h", role: "user" as const, createdAt: 0 };
const other = { id: "sec-u2", email: "sec-u2@example.invalid", passwordHash: "h", role: "user" as const, createdAt: 0 };
const tokenFor = (id: string, role: "user" | "admin" = "user") =>
  issueToken({ id, role }, env.JWT_SECRET);

const createRecord = (token: string, body: unknown) =>
  app.request("/api/v1/records", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  }, env);

const readRecord = (token: string, id: string) =>
  app.request(`/api/v1/records/${encodeURIComponent(id)}`, {
    headers: { authorization: `Bearer ${token}` },
  }, env);

describe("AS-01 unauthenticated admin access", () => {
  it("rejects anonymous and regular-user callers without returning audit data", async () => {
    const anonymous = await app.request("/api/v1/admin/audit", undefined, env);
    expect(anonymous.status).toBe(401);
    expect(await anonymous.json()).toEqual({ error: "unauthorized" });

    const regular = await app.request("/api/v1/admin/audit", {
      headers: { authorization: `Bearer ${await tokenFor("sec-u1")}` },
    }, env);
    expect(regular.status).toBe(403);
    const body = await regular.json() as { error: string; events?: unknown };
    expect(body).toEqual({ error: "forbidden" });
    expect(body.events).toBeUndefined();
  });
});

describe("AS-02 horizontal privilege escalation", () => {
  it("returns 404 instead of another user's record", async () => {
    await createUser(env.DB, user);
    await createUser(env.DB, other);
    const created = await (await createRecord(await tokenFor("sec-u1"), { title: "owner-only", body: "secret" })).json() as { id: string };

    const res = await readRecord(await tokenFor("sec-u2"), created.id);
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body).toEqual({ error: "not_found" });
    expect(JSON.stringify(body)).not.toContain("owner-only");
  });
});

describe("AS-03 SQL injection", () => {
  it("stores a SQL payload literally and does not use it as a query", async () => {
    await createUser(env.DB, user);
    const payload = "x' OR '1'='1";
    const created = await createRecord(await tokenFor("sec-u1"), { title: payload, body: "b" });
    expect(created.status).toBe(201);
    const record = await created.json() as { id: string; title: string };
    expect(record.title).toBe(payload);

    const found = await readRecord(await tokenFor("sec-u1"), record.id);
    expect(found.status).toBe(200);
    expect(await found.json()).toMatchObject({ id: record.id, title: payload });

    const injected = await readRecord(await tokenFor("sec-u1"), payload);
    expect(injected.status).toBe(404);
    expect(await injected.json()).toEqual({ error: "not_found" });
  });
});

describe("AS-04 cross-site scripting", () => {
  it("returns script payloads as JSON data, not HTML", async () => {
    await createUser(env.DB, user);
    const payload = "<script>alert(1)</script>";
    const created = await createRecord(await tokenFor("sec-u1"), { title: "xss", body: payload });
    expect(created.status).toBe(201);
    const record = await created.json() as { id: string; body: string };
    expect(record.body).toBe(payload);

    const res = await readRecord(await tokenFor("sec-u1"), record.id);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")?.startsWith("application/json")).toBe(true);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await res.json()).toMatchObject({ id: record.id, body: payload });
  });
});

describe("AS-05 login brute force", () => {
  it("blocks the sixth attempt when five emails fail from one IP", async () => {
    const ip = "198.51.100.99";
    for (let i = 0; i < 5; i++) {
      const res = await app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": ip },
        body: JSON.stringify({ email: `attacker-${i}@example.invalid`, password: "wrong-password" }),
      }, env);
      expect(res.status).toBe(401);
    }

    const blocked = await app.request("/api/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": ip },
      body: JSON.stringify({ email: "new-email@example.invalid", password: "wrong-password" }),
    }, env);
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBe("900");
    expect(await blocked.json()).toEqual({ error: "too_many_attempts" });
  });
});

describe("AS-09 security headers", () => {
  it("sets the baseline headers on the public health endpoint", async () => {
    const res = await app.request("/health", undefined, env);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    const csp = res.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
  });
});

describe("AS-10 oversized request", () => {
  it("rejects an oversized record body before storage", async () => {
    await createUser(env.DB, user);
    const res = await createRecord(await tokenFor("sec-u1"), {
      title: "too-large",
      body: "x".repeat(33 * 1024),
    });
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "payload_too_large" });

    const row = await env.DB.prepare("SELECT COUNT(*) AS count FROM records").first<{ count: number }>();
    expect(row?.count).toBe(0);
  });
});
