import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

const tableNames = async () => {
  const { results } = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
  ).all<{ name: string }>();
  return results.map((row) => row.name);
};

describe("phase 2 schema", () => {
  it("creates the four tables", async () => {
    expect(await tableNames()).toEqual(
      expect.arrayContaining(["audit_events", "login_attempts", "records", "users"])
    );
  });

  it("rejects an unknown role", async () => {
    await expect(
      env.DB.prepare(
        "INSERT INTO users (id, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)"
      ).bind("u-bad", "bad@example.invalid", "h", "owner", 0).run()
    ).rejects.toThrow();
  });

  it("treats emails as case-insensitively unique", async () => {
    const insert = env.DB.prepare(
      "INSERT INTO users (id, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)"
    );
    await insert.bind("u1", "Case@Example.invalid", "h", "user", 0).run();
    await expect(insert.bind("u2", "case@example.invalid", "h", "user", 0).run()).rejects.toThrow();
  });
});
