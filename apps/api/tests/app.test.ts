import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

describe("global behavior", () => {
  it("sets security headers on every response", async () => {
    const res = await createApp().request("/health", undefined, env);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    const csp = res.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it("returns a JSON 404", async () => {
    const res = await createApp().request("/missing", undefined, env);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });

  it("returns a JSON 500 without a stack trace", async () => {
    const app = createApp();
    app.get("/boom", () => { throw new Error("internal detail"); });
    const res = await app.request("/boom", undefined, env);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "internal_error" });
  });
});
