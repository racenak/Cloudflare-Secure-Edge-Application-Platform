import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { issueToken } from "../src/security/jwt";
import { createUser } from "../src/db/users";

const app = createApp();
const user = { id: "u1", email: "u1@example.invalid", passwordHash: "h", role: "user" as const, createdAt: 0 };
const other = { id: "u2", email: "u2@example.invalid", passwordHash: "h", role: "user" as const, createdAt: 0 };
const tokenFor = (id: string) => issueToken({ id, role: "user" }, env.JWT_SECRET);

const create = (token: string, body: unknown) => app.request("/api/v1/records", {
  method: "POST",
  headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
  body: JSON.stringify(body),
}, env);

describe("records", () => {
  it("requires a token", async () => {
    expect((await app.request("/api/v1/records/any", undefined, env)).status).toBe(401);
  });

  it("creates a record for the token owner and returns it as data", async () => {
    await createUser(env.DB, user);
    const res = await create(await tokenFor("u1"), { title: "x' OR '1'='1", body: "<script>alert(1)</script>" });
    expect(res.status).toBe(201);
    const record = await res.json() as { id: string; title: string; body: string };
    expect(record.title).toBe("x' OR '1'='1");
    const read = await app.request(`/api/v1/records/${record.id}`, {
      headers: { authorization: `Bearer ${await tokenFor("u1")}` },
    }, env);
    expect(read.status).toBe(200);
    expect(await read.json()).toMatchObject({ id: record.id, title: "x' OR '1'='1" });
  });

  it("returns 404 for another user's record", async () => {
    await createUser(env.DB, user);
    await createUser(env.DB, other);
    const created = await (await create(await tokenFor("u1"), { title: "mine", body: "b" })).json() as { id: string };
    const res = await app.request(`/api/v1/records/${created.id}`, {
      headers: { authorization: `Bearer ${await tokenFor("u2")}` },
    }, env);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });

  it("rejects invalid bodies", async () => {
    expect((await create(await tokenFor("u1"), { title: "", body: "b" })).status).toBe(400);
    expect((await create(await tokenFor("u1"), { title: "t", body: 42 })).status).toBe(400);
  });
});
