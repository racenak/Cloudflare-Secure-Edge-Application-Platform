import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { createUser } from "../src/db/users";
import { hashPassword } from "../src/security/password";
import { verifyToken } from "../src/security/jwt";

const app = createApp();
const ip = "203.0.113.10";
const post = (body: unknown, headers: Record<string, string> = {}) =>
  app.request("/api/v1/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": ip, ...headers },
    body: JSON.stringify(body),
  }, env);

const seedUser = async (password = "correct-horse") => createUser(env.DB, {
  id: "u1", email: "user@example.invalid",
  passwordHash: await hashPassword(password), role: "user", createdAt: 0,
});

describe("POST /api/v1/auth/login", () => {
  it("issues a token for valid credentials", async () => {
    await seedUser();
    const res = await post({ email: "user@example.invalid", password: "correct-horse" });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { token } = await res.json() as { token: string };
    expect(await verifyToken(token, env.JWT_SECRET)).toEqual({ userId: "u1", role: "user" });
  });

  it("returns the same 401 for a bad password and an unknown email", async () => {
    await seedUser();
    const badPassword = await post({ email: "user@example.invalid", password: "wrong-password" });
    const unknown = await post({ email: "nobody@example.invalid", password: "wrong-password" });
    expect(badPassword.status).toBe(401);
    expect(await badPassword.json()).toEqual({ error: "invalid_credentials" });
    expect(unknown.status).toBe(401);
    expect(await unknown.json()).toEqual({ error: "invalid_credentials" });
  });

  it("rejects invalid input before touching the database", async () => {
    expect((await post({ email: "nope", password: "correct-horse" })).status).toBe(400);
    expect((await post({ email: "a@b.co", password: "short" })).status).toBe(400);
    const raw = await app.request("/api/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": ip },
      body: "{not json",
    }, env);
    expect(raw.status).toBe(400);
  });

  it("rejects a body over 32 KiB with 413", async () => {
    const res = await post({ email: "a@b.co", password: "correct-horse", padding: "x".repeat(33 * 1024) });
    expect(res.status).toBe(413);
  });

  it("throttles the sixth failure and records it", async () => {
    for (let i = 0; i < 5; i++) {
      expect((await post({ email: "blocked@example.invalid", password: "wrong-password" }, { "cf-connecting-ip": "198.51.100.7" })).status).toBe(401);
    }
    const blocked = await post({ email: "blocked@example.invalid", password: "wrong-password" }, { "cf-connecting-ip": "198.51.100.7" });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBe("900");
    expect(await blocked.json()).toEqual({ error: "too_many_attempts" });
    const { results } = await env.DB.prepare(
      "SELECT event_type AS eventType FROM audit_events WHERE event_type = 'login_blocked'"
    ).all();
    expect(results).toHaveLength(1);
  });
});
