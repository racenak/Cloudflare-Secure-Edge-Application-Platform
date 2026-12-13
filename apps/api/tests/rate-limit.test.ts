import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import {
  clearLoginFailures, isLoginBlocked, recordFailedLogin,
} from "../src/security/rate-limit";

const email = "a@example.invalid";
const ip = "1.1.1.1";
const seedFailures = async (count: number) => {
  for (let i = 0; i < count; i++) await recordFailedLogin(env.DB, email, ip, 1000);
};

describe("login rate limit", () => {
  it("blocks on the fifth recorded failure", async () => {
    await seedFailures(4);
    expect(await isLoginBlocked(env.DB, email, ip, 1000)).toBe(false);
    await seedFailures(1);
    expect(await isLoginBlocked(env.DB, email, ip, 1000)).toBe(true);
  });

  it("blocks by email and by ip", async () => {
    await seedFailures(5);
    expect(await isLoginBlocked(env.DB, email, "2.2.2.2", 1000)).toBe(true);
    expect(await isLoginBlocked(env.DB, "other@example.invalid", ip, 1000)).toBe(true);
    expect(await isLoginBlocked(env.DB, "other@example.invalid", "2.2.2.2", 1000)).toBe(false);
  });

  it("forgets failures outside the window", async () => {
    await seedFailures(5);
    expect(await isLoginBlocked(env.DB, email, ip, 1000 + 901)).toBe(false);
  });

  it("clears failures after a success", async () => {
    await seedFailures(5);
    await clearLoginFailures(env.DB, email);
    expect(await isLoginBlocked(env.DB, email, ip, 1000)).toBe(false);
  });
});
