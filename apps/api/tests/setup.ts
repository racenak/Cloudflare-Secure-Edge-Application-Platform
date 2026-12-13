import { applyD1Migrations, env } from "cloudflare:test";
import { beforeEach } from "vitest";

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

// This harness resets storage per file, not per test, so clear rows before each test.
beforeEach(async () => {
  await env.DB.batch(
    ["records", "audit_events", "login_attempts", "users"].map((table) =>
      env.DB.prepare(`DELETE FROM ${table}`),
    ),
  );
});
