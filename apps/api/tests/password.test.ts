import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../src/security/password";

describe("password hashing", () => {
  it("stores a salted pbkdf2 hash, never the password", async () => {
    const hash = await hashPassword("correct-horse");
    expect(hash).toMatch(/^pbkdf2-sha256\$100000\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(hash).not.toContain("correct-horse");
    expect(await hashPassword("correct-horse")).not.toBe(hash);
  });

  it("verifies the right password and rejects the rest", async () => {
    const hash = await hashPassword("correct-horse");
    expect(await verifyPassword("correct-horse", hash)).toBe(true);
    expect(await verifyPassword("wrong-password", hash)).toBe(false);
    expect(await verifyPassword("correct-horse", "not-a-hash")).toBe(false);
    expect(await verifyPassword("correct-horse", "pbkdf2-sha256$1$bad$bad")).toBe(false);
  });
});
