import { env } from "cloudflare:test";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { readJsonBody } from "../src/middleware/validate";
import { parseLoginBody, parseRecordBody } from "../src/security/validation";
import type { AppEnv } from "../src/types";

describe("parseLoginBody", () => {
  it("normalizes email and accepts a valid body", () => {
    expect(parseLoginBody({ email: " User@Example.INVALID ", password: "correct-horse" }))
      .toEqual({ ok: true, value: { email: "user@example.invalid", password: "correct-horse" } });
  });

  it("rejects wrong shapes and lengths", () => {
    expect(parseLoginBody(null)).toEqual({ ok: false, error: "invalid_body" });
    expect(parseLoginBody({ email: "nope", password: "correct-horse" }))
      .toEqual({ ok: false, error: "invalid_email" });
    expect(parseLoginBody({ email: "a@b.co", password: "short" }))
      .toEqual({ ok: false, error: "invalid_password" });
    expect(parseLoginBody({ email: "a@b.co", password: "x".repeat(129) }))
      .toEqual({ ok: false, error: "invalid_password" });
  });
});

describe("parseRecordBody", () => {
  it("trims the title and accepts a valid body", () => {
    expect(parseRecordBody({ title: "  Hello  ", body: "text" }))
      .toEqual({ ok: true, value: { title: "Hello", body: "text" } });
  });

  it("rejects bad titles and bodies", () => {
    expect(parseRecordBody({ title: "", body: "text" }))
      .toEqual({ ok: false, error: "invalid_title" });
    expect(parseRecordBody({ title: "x".repeat(201), body: "text" }))
      .toEqual({ ok: false, error: "invalid_title" });
    expect(parseRecordBody({ title: "x", body: 42 }))
      .toEqual({ ok: false, error: "invalid_body" });
    expect(parseRecordBody({ title: "x", body: "y".repeat(10_001) }))
      .toEqual({ ok: false, error: "invalid_body" });
  });
});

describe("readJsonBody", () => {
  it("caps the body at 32 KiB", async () => {
    const app = new Hono<AppEnv>();
    app.post("/echo", async (c) => {
      const body = await readJsonBody(c);
      return c.json(body, body.ok ? 200 : body.error === "payload_too_large" ? 413 : 400);
    });
    const big = await app.request("/echo", {
      method: "POST",
      body: JSON.stringify({ padding: "x".repeat(33 * 1024) }),
    }, env);
    expect(big.status).toBe(413);
  });
});
