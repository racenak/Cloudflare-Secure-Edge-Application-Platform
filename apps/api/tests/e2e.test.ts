import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { createUser } from "../src/db/users";
import { hashPassword } from "../src/security/password";

const app = createApp();
const password = "correct-horse";
const ip = "203.0.113.60";

const login = (email: string, pass = password, from = ip) =>
  app.request("/api/v1/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": from },
    body: JSON.stringify({ email, password: pass }),
  }, env);

const recordRequest = (token: string, path = "", init: RequestInit = {}) =>
  app.request(`/api/v1/records${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      ...init.headers,
    },
  }, env);

describe("Phase 1-3 end-to-end", () => {
  it("walks the public API, ownership controls, audit trail, and security limits", async () => {
    // Phase 1: the Worker and its global security baseline are alive.
    const health = await app.request("/health", undefined, env);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok" });
    expect(health.headers.get("x-content-type-options")).toBe("nosniff");
    expect(health.headers.get("x-frame-options")).toBe("DENY");
    expect(health.headers.get("referrer-policy")).toBe("no-referrer");
    const csp = health.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");

    // Phase 2: seeded users authenticate, create owned data, and audit it.
    const passwordHash = await hashPassword(password);
    await createUser(env.DB, {
      id: "e2e-user", email: "user@example.invalid", passwordHash, role: "user", createdAt: 0,
    });
    await createUser(env.DB, {
      id: "e2e-admin", email: "admin@example.invalid", passwordHash, role: "admin", createdAt: 0,
    });

    const userLogin = await login("user@example.invalid");
    const adminLogin = await login("admin@example.invalid");
    expect(userLogin.status).toBe(200);
    expect(adminLogin.status).toBe(200);
    expect(userLogin.headers.get("cache-control")).toBe("no-store");
    const userToken = ((await userLogin.json()) as { token: string }).token;
    const adminToken = ((await adminLogin.json()) as { token: string }).token;

    const title = "x' OR '1'='1";
    const body = "<script>alert(1)</script>";
    const created = await recordRequest(userToken, "", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, body }),
    });
    expect(created.status).toBe(201);
    expect(created.headers.get("cache-control")).toBe("no-store");
    const record = await created.json() as { id: string; title: string; body: string };
    expect(record).toMatchObject({ title, body });

    const own = await recordRequest(userToken, `/${record.id}`);
    expect(own.status).toBe(200);
    expect(own.headers.get("content-type")?.startsWith("application/json")).toBe(true);
    expect(own.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await own.json()).toMatchObject({ id: record.id, title, body });

    const crossUser = await recordRequest(adminToken, `/${record.id}`);
    expect(crossUser.status).toBe(404);
    expect(await crossUser.json()).toEqual({ error: "not_found" });

    const injectedId = await recordRequest(userToken, `/${encodeURIComponent(title)}`);
    expect(injectedId.status).toBe(404);

    const anonymousAudit = await app.request("/api/v1/admin/audit", undefined, env);
    expect(anonymousAudit.status).toBe(401);

    const adminAudit = await app.request("/api/v1/admin/audit", {
      headers: { authorization: `Bearer ${adminToken}` },
    }, env);
    expect(adminAudit.status).toBe(200);
    const auditText = JSON.stringify(await adminAudit.json());
    expect(auditText).toContain("login_success");
    expect(auditText).not.toContain("detail");
    expect(auditText).not.toContain(password);

    // Phase 3: oversized input is rejected before storage, then login throttling.
    const oversized = await recordRequest(userToken, "", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "too-large", body: "x".repeat(33 * 1024) }),
    });
    expect(oversized.status).toBe(413);
    expect(await oversized.json()).toEqual({ error: "payload_too_large" });
    const stored = await env.DB.prepare("SELECT COUNT(*) AS count FROM records").first<{ count: number }>();
    expect(stored?.count).toBe(1);

    const throttleIp = "198.51.100.88";
    for (let i = 0; i < 5; i++) {
      expect((await login(`attacker-${i}@example.invalid`, "wrong-password", throttleIp)).status).toBe(401);
    }
    const blocked = await login("another@example.invalid", "wrong-password", throttleIp);
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBe("900");
    expect(await blocked.json()).toEqual({ error: "too_many_attempts" });
  });
});
