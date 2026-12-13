import { sign } from "hono/jwt";
import { describe, expect, it } from "vitest";
import {
  issueToken, verifyToken, JWT_AUDIENCE, JWT_ISSUER, TOKEN_TTL_SECONDS,
} from "../src/security/jwt";

const SECRET = "test-secret";
const now = () => Math.floor(Date.now() / 1000);
const b64url = (value: string) => btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

describe("jwt", () => {
  it("round-trips a user token", async () => {
    const token = await issueToken({ id: "u1", role: "user" }, SECRET);
    expect(await verifyToken(token, SECRET)).toEqual({ userId: "u1", role: "user" });
  });

  it("rejects a tampered signature", async () => {
    const token = await issueToken({ id: "u1", role: "user" }, SECRET);
    const tampered = token.slice(0, -2) + (token.endsWith("A") ? "BB" : "AA");
    await expect(verifyToken(tampered, SECRET)).rejects.toThrow();
  });

  it("rejects an expired token", async () => {
    const token = await issueToken({ id: "u1", role: "user" }, SECRET, now() - TOKEN_TTL_SECONDS - 1);
    await expect(verifyToken(token, SECRET)).rejects.toThrow();
  });

  it("rejects the wrong audience or issuer", async () => {
    const payload = { sub: "u1", role: "user", iat: now(), exp: now() + 60 };
    const wrongAud = await sign({ ...payload, iss: JWT_ISSUER, aud: "someone-else" }, SECRET);
    const wrongIss = await sign({ ...payload, iss: "someone-else", aud: JWT_AUDIENCE }, SECRET);
    await expect(verifyToken(wrongAud, SECRET)).rejects.toThrow();
    await expect(verifyToken(wrongIss, SECRET)).rejects.toThrow();
  });

  it("rejects alg none", async () => {
    const header = b64url(JSON.stringify({ alg: "none", typ: "JWT" }));
    const payload = b64url(JSON.stringify({
      sub: "u1", role: "admin", iss: JWT_ISSUER, aud: JWT_AUDIENCE,
      iat: now(), exp: now() + 60,
    }));
    await expect(verifyToken(`${header}.${payload}.`, SECRET)).rejects.toThrow();
  });
});
