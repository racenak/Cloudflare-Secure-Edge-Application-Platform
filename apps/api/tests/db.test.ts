import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createUser, findUserByEmail } from "../src/db/users";
import { createRecord, findRecordForUser } from "../src/db/records";
import { insertAuditEvent, listAuditEvents } from "../src/db/audit";

const user = { id: "u1", email: "Case@Example.invalid", passwordHash: "h", role: "user" as const, createdAt: 0 };

describe("users", () => {
  it("creates and finds a user by email, case-insensitively", async () => {
    await createUser(env.DB, user);
    expect(await findUserByEmail(env.DB, "case@example.invalid")).toMatchObject({ id: "u1", role: "user" });
    expect(await findUserByEmail(env.DB, "missing@example.invalid")).toBeNull();
  });

  it("rejects a duplicate email", async () => {
    await createUser(env.DB, user);
    await expect(createUser(env.DB, { ...user, id: "u2" })).rejects.toThrow();
  });
});

describe("records", () => {
  it("returns a record only to its owner", async () => {
    await createUser(env.DB, user);
    await createUser(env.DB, { ...user, id: "u2", email: "u2@example.invalid" });
    await createRecord(env.DB, { id: "r1", userId: "u1", title: "x' OR '1'='1", body: "b", createdAt: 0 });
    expect(await findRecordForUser(env.DB, "r1", "u1")).toMatchObject({ title: "x' OR '1'='1" });
    expect(await findRecordForUser(env.DB, "r1", "u2")).toBeNull();
    expect(await findRecordForUser(env.DB, "' OR '1'='1", "u1")).toBeNull();
  });
});

describe("audit events", () => {
  it("lists newest first and respects the limit", async () => {
    for (const [i, type] of ["a", "b", "c"].entries()) {
      await insertAuditEvent(env.DB, {
        id: `e${i}`, eventType: type, actorId: null, actorIp: null,
        targetId: null, outcome: "success", detail: null, createdAt: i,
      });
    }
    const events = await listAuditEvents(env.DB, 2);
    expect(events.map((e) => e.eventType)).toEqual(["c", "b"]);
  });
});
