import { afterEach, describe, expect, it, vi } from "vitest";
import { logEvent, redact } from "../src/security/logger";

describe("redaction", () => {
  it("replaces sensitive keys at any depth", () => {
    expect(redact({
      email: "user@example.invalid",
      password: "hunter2",
      nested: { token: "abc", authorization: "Bearer x", keep: 1 },
    })).toEqual({
      email: "user@example.invalid",
      password: "[REDACTED]",
      nested: { token: "[REDACTED]", authorization: "[REDACTED]", keep: 1 },
    });
  });
});

describe("logEvent", () => {
  afterEach(() => vi.restoreAllMocks());

  it("writes one JSON line with no credentials", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    logEvent("info", "login_failed", { password: "hunter2", token: "abc", path: "/api/v1/auth/login" });
    const line = spy.mock.calls[0][0] as string;
    const parsed = JSON.parse(line);
    expect(parsed.event).toBe("login_failed");
    expect(parsed.level).toBe("info");
    expect(parsed.path).toBe("/api/v1/auth/login");
    expect(line).not.toContain("hunter2");
    expect(line).not.toContain('"abc"');
  });
});
