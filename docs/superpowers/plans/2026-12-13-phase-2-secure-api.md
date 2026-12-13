# Phase 2 — Secure Worker API & D1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the Phase 2 secure Worker API: D1 schema, password hashing, JWT auth, deny-by-default RBAC, input validation, body limits, security headers, login throttling, records, and admin audit.

**Architecture:** One Hono app built by `createApp()` (`src/app.ts`). Global middleware sets security headers and JSON error shapes. Pure security modules live in `src/security/`, SQL lives in `src/db/` and is always parameterized, and route modules wire auth per route group. Tests run inside workerd through `@cloudflare/vitest-pool-workers` against the real migrations.

**Tech Stack:** TypeScript, Hono 4 (`hono/jwt`, `hono/secure-headers`), Cloudflare Workers, D1, Vitest 3, `@cloudflare/vitest-pool-workers@^0.23.0`.

**Spec:** `docs/roadmap.md` Phase 2, `docs/architecture.md` §6, `docs/threat-model.md` §8-§9, `docs/attack-scenarios.md` AS-01–AS-05, AS-09, AS-10, `docs/security-policy.md` §3.

## Global Constraints

- No new runtime dependencies. Use `hono/jwt` and `hono/secure-headers` from the installed Hono. Only new dev dependency: `@cloudflare/vitest-pool-workers@^0.23.0`.
- Every SQL statement is parameterized with `.bind(...)`. Never concatenate user input into SQL.
- Never log, return, or write to `audit_events`: passwords, tokens, cookies, or `password_hash`.
- JSON request bodies are capped at 32 KiB (`MAX_BODY_BYTES = 32 * 1024`). Larger requests return 413 before JSON parsing.
- JWT: HS256, `iss` and `aud` = `"devsecops-api"`, TTL 900 s, secret from `env.JWT_SECRET`.
- Password format: `pbkdf2-sha256$100000$<salt-base64>$<hash-base64>`, PBKDF2-SHA-256, 16-byte random salt, 32-byte derived key. `shortcut: 100k iterations fits Workers free-tier CPU; raise it before real accounts exist.`
- Login throttle: 5 failures per email-or-IP in a 900 s window → 429 with `Retry-After: 900`.
- Roles are `"user"` and `"admin"`. Admin routes deny by default.
- Protected routes return 401 for a missing/bad token and 403 for a wrong role.
- Errors are JSON `{ "error": "code" }` with no stack traces.
- pnpm is pinned to `12.3.4`. Tests must pass on a clean checkout with `pnpm --dir apps/api test`.
- The workers test pool isolates storage per test: each test starts from the migrated, empty schema. Every test creates the rows it needs; never rely on a previous test's writes.

## Review Focus

These are the failure modes most likely to bite, each pinned to a test in the task that owns the code:

- A token with `alg: none` or a tampered signature must be rejected (Task 4, Task 9).
- A validly signed token with the wrong `aud`/`iss`, or an expired token, must be rejected (Task 4).
- A record ID owned by another user must return 404 and no row (Task 12).
- SQL metacharacters in email, title, and body must be stored and matched as data (Task 7, Task 12).
- The sixth failed login in the window must return 429 and write a `login_blocked` audit row (Task 11).

## File Structure

```
apps/api/
  migrations/0001_init.sql          users, records, audit_events, login_attempts
  vitest.config.ts                  workers pool + D1 migrations binding
  src/
    app.ts                          createApp(): middleware + routes + error shape
    index.ts                        Worker entry: export app and default fetch
    types.ts                        Role, AuthUser, AppEnv, AppContext
    db/users.ts                     findUserByEmail, findUserById, createUser
    db/records.ts                   createRecord, findRecordForUser
    db/audit.ts                     insertAuditEvent, listAuditEvents
    security/password.ts            hashPassword, verifyPassword
    security/jwt.ts                 issueToken, verifyToken
    security/logger.ts              logEvent, redact
    security/validation.ts          parseLoginBody, parseRecordBody
    security/rate-limit.ts          login failure window
    security/audit.ts               audit(): log + D1 row
    middleware/validate.ts          readJsonBody with size cap
    middleware/auth.ts              auth, requireRole
    middleware/security.ts          securityHeaders
    routes/health.ts                GET /
    routes/auth.ts                  POST /login
    routes/records.ts               POST /, GET /:id
    routes/admin.ts                 GET /audit
  tests/
    setup.ts                        apply D1 migrations once per worker
    env.d.ts                        cloudflare:test bindings
    helpers.ts                      seedUser, authHeaders
    schema.test.ts                  migrations run, constraints hold
    password.test.ts | jwt.test.ts | logger.test.ts | validation.test.ts
    db.test.ts | rate-limit.test.ts | auth.test.ts | app.test.ts
    auth-routes.test.ts | records-routes.test.ts | admin-routes.test.ts
scripts/hash-password.mjs           prints a seed hash for local/staging users
```

---

### Task 1: Baseline hardening from the repo audit

**Files:**
- Modify: `.gitignore`
- Modify: `apps/api/package.json`
- Modify: `apps/api/wrangler.jsonc`
- Move: `.claude/settings.json` → `.claude/settings.local.json`

**Interfaces:**
- Produces: clean ignore rules, pinned pnpm, regenerated types in `typecheck`, one set of observability settings. No application behavior changes.

- [ ] **Step 1: Create the Phase 2 branch**

Run: `git switch -c feat/phase-2-secure-api`

- [ ] **Step 2: Harden ignore rules**

In `.gitignore`, replace the commented plan-file block (the `# Include tfplan files...` / `# example: *tfplan*` lines) with:

```gitignore
# Terraform plan files may contain plaintext sensitive values
*tfplan*
```

Add under the Node block:

```gitignore
.claude/settings.local.json
```

Then run: `mv .claude/settings.json .claude/settings.local.json`

- [ ] **Step 3: Pin pnpm, drop the unused types package, refresh types on typecheck**

In `apps/api/package.json`:
- Add `"packageManager": "pnpm@12.3.4"` after `"private": true`.
- Remove the `@cloudflare/workers-types` devDependency.
- Change the typecheck script to `"typecheck": "wrangler types && tsc --noEmit"`.

- [ ] **Step 4: Delete the duplicated environment observability blocks**

In `apps/api/wrangler.jsonc`, delete the `observability` objects inside `env.staging` and `env.production`. `observability` is inheritable, so the top-level block still applies.

- [ ] **Step 5: Verify**

Run: `pnpm --dir apps/api install && pnpm --dir apps/api typecheck && pnpm --dir apps/api test`
Expected: install succeeds, `tsc` exits 0, the existing health test passes.

Run: `git check-ignore -v infrastructure/terraform/tfplan .claude/settings.local.json`
Expected: both paths match a rule and print `.gitignore:<line>`.

- [ ] **Step 6: Commit**

```bash
git add .gitignore apps/api/package.json apps/api/pnpm-lock.yaml apps/api/wrangler.jsonc apps/api/worker-configuration.d.ts
git commit -m "chore: harden ignore rules and pin pnpm for phase 2"
```

---

### Task 2: D1 schema, app types, and the workers test harness

**Files:**
- Create: `apps/api/migrations/0001_init.sql`
- Create: `apps/api/src/types.ts`
- Create: `apps/api/vitest.config.ts`
- Create: `apps/api/tests/setup.ts`
- Create: `apps/api/tests/env.d.ts`
- Create: `apps/api/tests/schema.test.ts`
- Modify: `apps/api/package.json`, `apps/api/tsconfig.json`

**Interfaces:**
- Produces: tables and columns exactly as defined below. `Role = "user" | "admin"`, `AuthUser = { userId: string; role: Role }`, `AppEnv = { Bindings: Env & { JWT_SECRET: string }; Variables: { auth: AuthUser } }`, `AppContext = Context<AppEnv>`. Tests get `env.DB` (D1) and `env.JWT_SECRET = "test-secret"` from `cloudflare:test`.

- [ ] **Step 1: Install the workers test pool**

Run: `pnpm --dir apps/api add -D @cloudflare/vitest-pool-workers@^0.23.0`

- [ ] **Step 2: Write the failing schema test**

Create `apps/api/tests/schema.test.ts`:

```ts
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
```

- [ ] **Step 3: Run it and verify it fails**

Run: `pnpm --dir apps/api test`
Expected: FAIL — `@cloudflare/vitest-pool-workers` or `cloudflare:test` is not configured yet.

- [ ] **Step 4: Add the migration**

Create `apps/api/migrations/0001_init.sql`:

```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'admin')),
  created_at INTEGER NOT NULL
);

CREATE TABLE records (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_records_user_id ON records(user_id);

CREATE TABLE audit_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  actor_id TEXT,
  actor_ip TEXT,
  target_id TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('success', 'failure', 'denied')),
  detail TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_audit_events_created_at ON audit_events(created_at);

CREATE TABLE login_attempts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  ip TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);
CREATE INDEX idx_login_attempts_email ON login_attempts(email, attempted_at);
CREATE INDEX idx_login_attempts_ip ON login_attempts(ip, attempted_at);
```

- [ ] **Step 5: Add app types**

Create `apps/api/src/types.ts`:

```ts
import type { Context } from "hono";

export type Role = "user" | "admin";
export type AuthUser = { userId: string; role: Role };
export type AppEnv = {
  Bindings: Env & { JWT_SECRET: string };
  Variables: { auth: AuthUser };
};
export type AppContext = Context<AppEnv>;
```

- [ ] **Step 6: Configure the test pool**

Create `apps/api/vitest.config.ts`:

```ts
import { defineWorkersConfig, readD1Migrations } from "@cloudflare/vitest-pool-workers/config";

export default defineWorkersConfig(async () => {
  const migrations = await readD1Migrations("./migrations");
  return {
    test: {
      setupFiles: ["./tests/setup.ts"],
      poolOptions: {
        workers: {
          wrangler: { configPath: "./wrangler.jsonc" },
          miniflare: {
            bindings: { TEST_MIGRATIONS: migrations, JWT_SECRET: "test-secret" },
          },
        },
      },
    },
  };
});
```

Create `apps/api/tests/setup.ts`:

```ts
import { applyD1Migrations, env } from "cloudflare:test";

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
```

Create `apps/api/tests/env.d.ts`:

```ts
import type { D1Migration } from "@cloudflare/vitest-pool-workers/config";

declare module "cloudflare:test" {
  interface ProvidedEnv extends Env {
    TEST_MIGRATIONS: D1Migration[];
    JWT_SECRET: string;
  }
}
```

In `apps/api/tsconfig.json`, set `"types": ["./worker-configuration.d.ts", "@cloudflare/vitest-pool-workers"]`.

- [ ] **Step 7: Run the test again**

Run: `pnpm --dir apps/api test`
Expected: PASS — 3 schema tests pass and the existing `tests/health.test.ts` still passes.

- [ ] **Step 8: Commit**

```bash
git add apps/api/migrations apps/api/src/types.ts apps/api/vitest.config.ts apps/api/tests apps/api/package.json apps/api/pnpm-lock.yaml apps/api/tsconfig.json
git commit -m "feat(db): add phase 2 schema and workers test harness"
```

---

### Task 3: Password hashing

**Files:**
- Create: `apps/api/src/security/password.ts`
- Test: `apps/api/tests/password.test.ts`

**Interfaces:**
- Produces: `PASSWORD_ITERATIONS = 100_000`, `hashPassword(password: string): Promise<string>`, `verifyPassword(password: string, stored: string): Promise<boolean>`. Hash format is `pbkdf2-sha256$100000$<salt-base64>$<hash-base64>`.

- [ ] **Step 1: Write the failing test**

Create `apps/api/tests/password.test.ts`:

```ts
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
```

- [ ] **Step 2: Run it and verify it fails**

Run: `pnpm --dir apps/api exec vitest run tests/password.test.ts`
Expected: FAIL — cannot resolve `../src/security/password`.

- [ ] **Step 3: Implement it**

Create `apps/api/src/security/password.ts` with the exported constants above. Use `crypto.subtle.importKey("raw", ..., "PBKDF2", false, ["deriveBits"])` and `deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100_000 }, key, 256)`. Base64 with `btoa(String.fromCharCode(...bytes))`. Compare with an XOR loop that never exits early. Return `false` on any malformed stored value. Add `// shortcut: 100k iterations fits Workers free-tier CPU; raise before real accounts.`

- [ ] **Step 4: Run the test**

Run: `pnpm --dir apps/api exec vitest run tests/password.test.ts`
Expected: PASS — 2 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/security/password.ts apps/api/tests/password.test.ts
git commit -m "feat(security): add pbkdf2 password hashing"
```

---

### Task 4: JWT issue and verify

**Files:**
- Create: `apps/api/src/security/jwt.ts`
- Test: `apps/api/tests/jwt.test.ts`

**Interfaces:**
- Consumes: `Role`, `AuthUser` from `../types`.
- Produces: `JWT_ISSUER = "devsecops-api"`, `JWT_AUDIENCE = "devsecops-api"`, `TOKEN_TTL_SECONDS = 900`, `issueToken(user: { id: string; role: Role }, secret: string, nowSec?: number): Promise<string>`, `verifyToken(token: string, secret: string): Promise<AuthUser>` (throws on any failure).

- [ ] **Step 1: Write the failing test**

Create `apps/api/tests/jwt.test.ts`:

```ts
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
```

- [ ] **Step 2: Run it and verify it fails**

Run: `pnpm --dir apps/api exec vitest run tests/jwt.test.ts`
Expected: FAIL — cannot resolve `../src/security/jwt`.

- [ ] **Step 3: Implement it**

Create `apps/api/src/security/jwt.ts`. `issueToken` calls `sign({ sub: user.id, role: user.role, iss, aud, iat, exp }, secret, "HS256")`. `verifyToken` calls `verify(token, secret, { alg: "HS256", iss: JWT_ISSUER, aud: JWT_AUDIENCE, exp: true, nbf: false, iat: false })`, then rejects anything where `payload.sub` is not a string or `payload.role` is not `"user"`/`"admin"`, and returns `{ userId: payload.sub, role }`.

- [ ] **Step 4: Run the test**

Run: `pnpm --dir apps/api exec vitest run tests/jwt.test.ts`
Expected: PASS — 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/security/jwt.ts apps/api/tests/jwt.test.ts
git commit -m "feat(security): add jwt issue and verify"
```

---

### Task 5: Redacting structured logger

**Files:**
- Create: `apps/api/src/security/logger.ts`
- Test: `apps/api/tests/logger.test.ts`

**Interfaces:**
- Produces: `redact(value: unknown, depth?: number): unknown`, `logEvent(level: "info" | "warn" | "error", event: string, fields?: Record<string, unknown>): void`. Output is one JSON line: `{ ts, level, event, ...fields }`.

- [ ] **Step 1: Write the failing test**

Create `apps/api/tests/logger.test.ts`:

```ts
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
```

- [ ] **Step 2: Run it and verify it fails**

Run: `pnpm --dir apps/api exec vitest run tests/logger.test.ts`
Expected: FAIL — cannot resolve `../src/security/logger`.

- [ ] **Step 3: Implement it**

Recurse through plain objects and arrays up to depth 4. Any key matching `/pass|secret|token|authorization|cookie|jwt/i` becomes `"[REDACTED]"`. Deeper values become `"[TRUNCATED]"`. `logEvent` builds `{ ts: new Date().toISOString(), level, event, ...(redacted fields) }` and calls `console.error` for `error`, `console.warn` for `warn`, `console.log` otherwise.

- [ ] **Step 4: Run the test**

Run: `pnpm --dir apps/api exec vitest run tests/logger.test.ts`
Expected: PASS — 2 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/security/logger.ts apps/api/tests/logger.test.ts
git commit -m "feat(security): add redacting json logger"
```

---

### Task 6: Input validation and the size-capped JSON reader

**Files:**
- Create: `apps/api/src/security/validation.ts`
- Create: `apps/api/src/middleware/validate.ts`
- Test: `apps/api/tests/validation.test.ts`

**Interfaces:**
- Consumes: `AppContext` from `../types`.
- Produces:
  - `LoginInput = { email: string; password: string }`, `RecordInput = { title: string; body: string }`
  - `parseLoginBody(raw: unknown): { ok: true; value: LoginInput } | { ok: false; error: "invalid_body" | "invalid_email" | "invalid_password" }`
  - `parseRecordBody(raw: unknown): { ok: true; value: RecordInput } | { ok: false; error: "invalid_body" | "invalid_title" }`
  - `MAX_BODY_BYTES = 32 * 1024`
  - `readJsonBody(c: AppContext): Promise<{ ok: true; value: unknown } | { ok: false; error: "payload_too_large" | "invalid_json" }>`

- [ ] **Step 1: Write the failing test**

Create `apps/api/tests/validation.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { parseLoginBody, parseRecordBody } from "../src/security/validation";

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
```

- [ ] **Step 2: Run it and verify it fails**

Run: `pnpm --dir apps/api exec vitest run tests/validation.test.ts`
Expected: FAIL — cannot resolve `../src/security/validation`.

- [ ] **Step 3: Implement the validators**

Email: trim, lowercase, length ≤ 254, matches `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`. Password: string, 8–128 characters. Title: trimmed, 1–200. Body: string ≤ 10 000. Any non-object input is `invalid_body`. Extra keys are ignored.

- [ ] **Step 4: Add the size-capped JSON reader**

Create `apps/api/src/middleware/validate.ts`. Return `payload_too_large` when `content-length` exceeds `MAX_BODY_BYTES`. Otherwise read `c.req.raw.body` with a reader, summing `value.byteLength`, cancel the stream and return `payload_too_large` as soon as the total exceeds the cap. Parse the bytes with `JSON.parse(await new Blob(chunks).text())`; any parse error is `invalid_json`. An absent body is `invalid_json`.

- [ ] **Step 5: Add a reader test**

Merge `Hono`, `env`, `readJsonBody`, and `AppEnv` into the imports at the top of `tests/validation.test.ts`, then add this test:

```ts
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
```

Run: `pnpm --dir apps/api exec vitest run tests/validation.test.ts`
Expected: PASS — 5 tests pass.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/security/validation.ts apps/api/src/middleware/validate.ts apps/api/tests/validation.test.ts
git commit -m "feat(security): add body validation and size cap"
```

---

### Task 7: D1 access layer

**Files:**
- Create: `apps/api/src/db/users.ts`, `apps/api/src/db/records.ts`, `apps/api/src/db/audit.ts`
- Test: `apps/api/tests/db.test.ts`

**Interfaces:**
- Consumes: `Role` from `../types`.
- Produces:
  - `UserRow = { id: string; email: string; passwordHash: string; role: Role }`
  - `findUserByEmail(db: D1Database, email: string): Promise<UserRow | null>`
  - `findUserById(db: D1Database, id: string): Promise<UserRow | null>`
  - `createUser(db: D1Database, user: UserRow & { createdAt: number }): Promise<void>`
  - `RecordRow = { id: string; userId: string; title: string; body: string; createdAt: number }`
  - `createRecord(db: D1Database, record: RecordRow): Promise<void>`
  - `findRecordForUser(db: D1Database, id: string, userId: string): Promise<RecordRow | null>`
  - `AuditEventRow = { id: string; eventType: string; actorId: string | null; actorIp: string | null; targetId: string | null; outcome: "success" | "failure" | "denied"; detail: string | null; createdAt: number }`
  - `insertAuditEvent(db: D1Database, event: AuditEventRow): Promise<void>`
  - `listAuditEvents(db: D1Database, limit?: number): Promise<AuditEventRow[]>`

- [ ] **Step 1: Write the failing test**

Create `apps/api/tests/db.test.ts`:

```ts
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
```

- [ ] **Step 2: Run it and verify it fails**

Run: `pnpm --dir apps/api exec vitest run tests/db.test.ts`
Expected: FAIL — cannot resolve the `src/db/*` modules.

- [ ] **Step 3: Implement the three modules**

Every query uses `.bind(...)`. Alias snake_case columns to camelCase in SQL (`password_hash AS passwordHash`, `user_id AS userId`, `event_type AS eventType`, `actor_id AS actorId`, `actor_ip AS actorIp`, `target_id AS targetId`, `created_at AS createdAt`). `listAuditEvents` orders by `created_at DESC, id DESC` with `LIMIT ?` (default 100).

- [ ] **Step 4: Run the test**

Run: `pnpm --dir apps/api exec vitest run tests/db.test.ts`
Expected: PASS — 4 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/db apps/api/tests/db.test.ts
git commit -m "feat(db): add parameterized d1 access layer"
```

---

### Task 8: Login rate limit

**Files:**
- Create: `apps/api/src/security/rate-limit.ts`
- Test: `apps/api/tests/rate-limit.test.ts`

**Interfaces:**
- Produces: `LOGIN_WINDOW_SECONDS = 900`, `LOGIN_MAX_FAILURES = 5`, `isLoginBlocked(db, email, ip, nowSec): Promise<boolean>`, `recordFailedLogin(db, email, ip, nowSec): Promise<void>`, `clearLoginFailures(db, email): Promise<void>`.

- [ ] **Step 1: Write the failing test**

Create `apps/api/tests/rate-limit.test.ts`:

```ts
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
```

- [ ] **Step 2: Run it and verify it fails**

Run: `pnpm --dir apps/api exec vitest run tests/rate-limit.test.ts`
Expected: FAIL — cannot resolve `../src/security/rate-limit`.

- [ ] **Step 3: Implement it**

`isLoginBlocked` runs `SELECT COUNT(*) AS count FROM login_attempts WHERE attempted_at > ? AND (email = ? OR ip = ?)` with `nowSec - LOGIN_WINDOW_SECONDS`. `recordFailedLogin` inserts a row with `crypto.randomUUID()` and then deletes rows older than 86 400 s. `clearLoginFailures` deletes by email. All bound.

- [ ] **Step 4: Run the test**

Run: `pnpm --dir apps/api exec vitest run tests/rate-limit.test.ts`
Expected: PASS — 3 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/security/rate-limit.ts apps/api/tests/rate-limit.test.ts
git commit -m "feat(security): add d1-backed login rate limit"
```

---

### Task 9: Auth middleware, RBAC, and the audit helper

**Files:**
- Create: `apps/api/src/middleware/auth.ts`
- Create: `apps/api/src/security/audit.ts`
- Test: `apps/api/tests/auth.test.ts`

**Interfaces:**
- Consumes: `verifyToken`, `insertAuditEvent`, `logEvent`, `redact`, `AppEnv`.
- Produces:
  - `auth: MiddlewareHandler<AppEnv>` — sets `c.var.auth`, else 401 `{ error: "unauthorized" }`.
  - `requireRole(role: Role): MiddlewareHandler<AppEnv>` — 403 `{ error: "forbidden" }` and writes an `authz_denied` audit row.
  - `AuditInput = { eventType: string; outcome: "success" | "failure" | "denied"; actorId?: string | null; targetId?: string | null; detail?: Record<string, unknown> }`
  - `audit(c: AppContext, input: AuditInput): Promise<void>` — logs the event, then inserts the audit row with `CF-Connecting-IP` as `actorIp` and redacted detail.

- [ ] **Step 1: Write the failing test**

Create `apps/api/tests/auth.test.ts`:

```ts
import { Hono } from "hono";
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { auth, requireRole } from "../src/middleware/auth";
import { issueToken } from "../src/security/jwt";
import type { AppEnv } from "../src/types";

const makeApp = () => {
  const app = new Hono<AppEnv>();
  app.use("/protected", auth);
  app.get("/protected", (c) => c.json(c.get("auth")));
  app.use("/admin", auth, requireRole("admin"));
  app.get("/admin", (c) => c.json({ ok: true }));
  return app;
};

describe("auth middleware", () => {
  it("rejects missing, malformed, and invalid tokens", async () => {
    const app = makeApp();
    expect((await app.request("/protected", undefined, env)).status).toBe(401);
    expect((await app.request("/protected", { headers: { authorization: "Basic x" } }, env)).status).toBe(401);
    expect((await app.request("/protected", { headers: { authorization: "Bearer garbage" } }, env)).status).toBe(401);
  });

  it("passes the identity to the handler", async () => {
    const app = makeApp();
    const token = await issueToken({ id: "u1", role: "user" }, env.JWT_SECRET);
    const res = await app.request("/protected", { headers: { authorization: `Bearer ${token}` } }, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ userId: "u1", role: "user" });
  });
});

describe("requireRole", () => {
  it("denies a user and records the denial", async () => {
    const app = makeApp();
    const token = await issueToken({ id: "u1", role: "user" }, env.JWT_SECRET);
    const res = await app.request("/admin", { headers: { authorization: `Bearer ${token}` } }, env);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
    const { results } = await env.DB.prepare(
      "SELECT event_type AS eventType, outcome FROM audit_events WHERE event_type = 'authz_denied'"
    ).all<{ eventType: string; outcome: string }>();
    expect(results).toEqual([{ eventType: "authz_denied", outcome: "denied" }]);
  });

  it("allows an admin", async () => {
    const app = makeApp();
    const token = await issueToken({ id: "a1", role: "admin" }, env.JWT_SECRET);
    const res = await app.request("/admin", { headers: { authorization: `Bearer ${token}` } }, env);
    expect(res.status).toBe(200);
  });
});
```

- [ ] **Step 2: Run it and verify it fails**

Run: `pnpm --dir apps/api exec vitest run tests/auth.test.ts`
Expected: FAIL — cannot resolve `../src/middleware/auth`.

- [ ] **Step 3: Implement the modules**

`auth` matches `^Bearer (.+)$` against `Authorization`, calls `verifyToken(..., c.env.JWT_SECRET)`, sets `c.set("auth", user)`, and returns 401 on any throw. On failure it calls `logEvent("warn", "auth_failed", { path: c.req.path })` — never the token.

`requireRole(role)` compares `c.get("auth").role`, calls `audit(c, { eventType: "authz_denied", outcome: "denied", actorId: c.get("auth").userId, targetId: c.req.path })`, and returns 403.

`audit` builds `{ ts, ... }` through `logEvent` and then `insertAuditEvent` with `redact(input.detail)` serialized to JSON.

- [ ] **Step 4: Run the test**

Run: `pnpm --dir apps/api exec vitest run tests/auth.test.ts`
Expected: PASS — 4 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/middleware/auth.ts apps/api/src/security/audit.ts apps/api/tests/auth.test.ts
git commit -m "feat(security): add jwt auth, rbac, and audit helper"
```

---

### Task 10: App wiring, security headers, health route, error shapes

**Files:**
- Create: `apps/api/src/middleware/security.ts`
- Create: `apps/api/src/routes/health.ts`
- Create: `apps/api/src/app.ts`
- Modify: `apps/api/src/index.ts`
- Test: `apps/api/tests/app.test.ts`

**Interfaces:**
- Produces: `securityHeaders: MiddlewareHandler<AppEnv>` and `createApp(): Hono<AppEnv>`. `createApp` applies `securityHeaders` to `*`, mounts `GET /health` → `{ status: "ok" }`, returns JSON 404 `{ error: "not_found" }`, and maps uncaught errors to 500 `{ error: "internal_error" }`. `src/index.ts` exports `app = createApp()` and the default `fetch` handler.

- [ ] **Step 1: Write the failing test**

Create `apps/api/tests/app.test.ts`:

```ts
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
```

- [ ] **Step 2: Run it and verify it fails**

Run: `pnpm --dir apps/api exec vitest run tests/app.test.ts`
Expected: FAIL — cannot resolve `../src/app`.

- [ ] **Step 3: Implement the middleware and app**

`src/middleware/security.ts` exports `secureHeaders({ contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] }, xFrameOptions: "DENY", referrerPolicy: "no-referrer" })`.

`src/routes/health.ts` exports `healthRoutes` with `GET /` → `{ status: "ok" }`.

`src/app.ts` builds `new Hono<AppEnv>()`, applies the middleware, mounts health at `/health`, sets `notFound`, and sets `onError` logging `logEvent("error", "unhandled_error", { name: err.name })` — message not logged.

Update `src/index.ts` to export `app = createApp()` and `default { fetch }` with `satisfies ExportedHandler<Env & { JWT_SECRET: string }>`.

- [ ] **Step 4: Run the test**

Run: `pnpm --dir apps/api exec vitest run tests/app.test.ts`
Expected: PASS — 3 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/middleware/security.ts apps/api/src/routes/health.ts apps/api/src/app.ts apps/api/src/index.ts apps/api/tests/app.test.ts
git commit -m "feat(api): add app wiring, security headers, and error shapes"
```

---

### Task 11: Login route

**Files:**
- Create: `apps/api/src/routes/auth.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/auth-routes.test.ts`

**Interfaces:**
- Consumes: `readJsonBody`, `parseLoginBody`, `findUserByEmail`, `verifyPassword`, `isLoginBlocked`, `recordFailedLogin`, `clearLoginFailures`, `audit`, `issueToken`.
- Produces: `authRoutes: Hono<AppEnv>` with `POST /login`. Success: 200 `{ token }`, `Cache-Control: no-store`. Errors: 400 `invalid_json|invalid_email|invalid_password`, 401 `invalid_credentials`, 429 `too_many_attempts` + `Retry-After: 900`.

- [ ] **Step 1: Write the failing test**

Create `apps/api/tests/auth-routes.test.ts`:

```ts
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { createUser } from "../src/db/users";
import { hashPassword } from "../src/security/password";
import { verifyToken } from "../src/security/jwt";

const app = createApp();
const ip = "203.0.113.10";
const post = (body: unknown, headers: Record<string, string> = {}) =>
  app.request("/api/v1/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": ip, ...headers },
    body: JSON.stringify(body),
  }, env);

const seedUser = async (password = "correct-horse") => createUser(env.DB, {
  id: "u1", email: "user@example.invalid",
  passwordHash: await hashPassword(password), role: "user", createdAt: 0,
});

describe("POST /api/v1/auth/login", () => {
  it("issues a token for valid credentials", async () => {
    await seedUser();
    const res = await post({ email: "user@example.invalid", password: "correct-horse" });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { token } = await res.json() as { token: string };
    expect(await verifyToken(token, env.JWT_SECRET)).toEqual({ userId: "u1", role: "user" });
  });

  it("returns the same 401 for a bad password and an unknown email", async () => {
    await seedUser();
    const badPassword = await post({ email: "user@example.invalid", password: "wrong-password" });
    const unknown = await post({ email: "nobody@example.invalid", password: "wrong-password" });
    expect(badPassword.status).toBe(401);
    expect(await badPassword.json()).toEqual({ error: "invalid_credentials" });
    expect(unknown.status).toBe(401);
    expect(await unknown.json()).toEqual({ error: "invalid_credentials" });
  });

  it("rejects invalid input before touching the database", async () => {
    expect((await post({ email: "nope", password: "correct-horse" })).status).toBe(400);
    expect((await post({ email: "a@b.co", password: "short" })).status).toBe(400);
    const raw = await app.request("/api/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": ip },
      body: "{not json",
    }, env);
    expect(raw.status).toBe(400);
  });

  it("rejects a body over 32 KiB with 413", async () => {
    const res = await post({ email: "a@b.co", password: "correct-horse", padding: "x".repeat(33 * 1024) });
    expect(res.status).toBe(413);
  });

  it("throttles the sixth failure and records it", async () => {
    for (let i = 0; i < 5; i++) {
      expect((await post({ email: "blocked@example.invalid", password: "wrong-password" }, { "cf-connecting-ip": "198.51.100.7" })).status).toBe(401);
    }
    const blocked = await post({ email: "blocked@example.invalid", password: "wrong-password" }, { "cf-connecting-ip": "198.51.100.7" });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBe("900");
    expect(await blocked.json()).toEqual({ error: "too_many_attempts" });
    const { results } = await env.DB.prepare(
      "SELECT event_type AS eventType FROM audit_events WHERE event_type = 'login_blocked'"
    ).all();
    expect(results).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run it and verify it fails**

Run: `pnpm --dir apps/api exec vitest run tests/auth-routes.test.ts`
Expected: FAIL — 404 because the route is not mounted.

- [ ] **Step 3: Implement the route**

Order: `readJsonBody` (413/400), `parseLoginBody` (400), `isLoginBlocked` (429 + `audit` `login_blocked` with outcome `denied`), `findUserByEmail`, `verifyPassword`. On failure: `recordFailedLogin`, `audit` `login_failed` with outcome `failure` and `actorId` set only when the user exists, return generic 401. On success: `clearLoginFailures`, `audit` `login_success` with outcome `success`, `c.header("Cache-Control", "no-store")`, return `{ token }`.

Mount in `src/app.ts`: `app.route("/api/v1/auth", authRoutes)`.

Use `const ip = c.req.header("CF-Connecting-IP") ?? "unknown"` and `Math.floor(Date.now() / 1000)` for `nowSec`.

- [ ] **Step 4: Run the test**

Run: `pnpm --dir apps/api exec vitest run tests/auth-routes.test.ts`
Expected: PASS — 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/routes/auth.ts apps/api/src/app.ts apps/api/tests/auth-routes.test.ts
git commit -m "feat(api): add throttled login route"
```

---

### Task 12: Records routes

**Files:**
- Create: `apps/api/src/routes/records.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/records-routes.test.ts`

**Interfaces:**
- Consumes: `auth`, `readJsonBody`, `parseRecordBody`, `createRecord`, `findRecordForUser`.
- Produces: `recordRoutes: Hono<AppEnv>` with `POST /` and `GET /:id`, both behind `auth`. Create: 201 `RecordRow` minus `userId`. Read: 200 same shape, or 404 `{ error: "not_found" }`.

- [ ] **Step 1: Write the failing test**

Create `apps/api/tests/records-routes.test.ts`:

```ts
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
```

- [ ] **Step 2: Run it and verify it fails**

Run: `pnpm --dir apps/api exec vitest run tests/records-routes.test.ts`
Expected: FAIL — 404 because the route is not mounted.

- [ ] **Step 3: Implement the route**

`recordRoutes.use("*", auth)`. `POST /` validates then inserts `{ id: crypto.randomUUID(), userId: c.get("auth").userId, title, body, createdAt }`, sets `Cache-Control: no-store`, returns 201 with `{ id, title, body, createdAt }`. `GET /:id` calls `findRecordForUser(env.DB, c.req.param("id"), c.get("auth").userId)`; `null` → 404 `not_found`, else 200 `{ id, title, body, createdAt }` with `Cache-Control: no-store`. Map `readJsonBody` errors to 413/400.

Mount in `src/app.ts`: `app.route("/api/v1/records", recordRoutes)`.

- [ ] **Step 4: Run the test**

Run: `pnpm --dir apps/api exec vitest run tests/records-routes.test.ts`
Expected: PASS — 4 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/routes/records.ts apps/api/src/app.ts apps/api/tests/records-routes.test.ts
git commit -m "feat(api): add user-scoped records routes"
```

---

### Task 13: Admin audit route

**Files:**
- Create: `apps/api/src/routes/admin.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/admin-routes.test.ts`

**Interfaces:**
- Consumes: `auth`, `requireRole`, `listAuditEvents`.
- Produces: `adminRoutes: Hono<AppEnv>` with `GET /audit` behind `auth` + `requireRole("admin")`. Returns 200 `{ events: Array<{ id, eventType, actorId, actorIp, targetId, outcome, createdAt }> }` — `detail` is not returned.

- [ ] **Step 1: Write the failing test**

Create `apps/api/tests/admin-routes.test.ts`:

```ts
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { insertAuditEvent } from "../src/db/audit";
import { issueToken } from "../src/security/jwt";

const app = createApp();
const requestWith = (token: string) =>
  app.request("/api/v1/admin/audit", { headers: { authorization: `Bearer ${token}` } }, env);

describe("GET /api/v1/admin/audit", () => {
  it("rejects anonymous callers", async () => {
    const res = await app.request("/api/v1/admin/audit", undefined, env);
    expect(res.status).toBe(401);
  });

  it("rejects regular users", async () => {
    const token = await issueToken({ id: "u1", role: "user" }, env.JWT_SECRET);
    expect((await requestWith(token)).status).toBe(403);
  });

  it("returns the newest events to an admin", async () => {
    await insertAuditEvent(env.DB, {
      id: "e1", eventType: "login_failed", actorId: null, actorIp: "203.0.113.10",
      targetId: null, outcome: "failure", detail: '{"password":"hunter2"}', createdAt: 1,
    });
    const token = await issueToken({ id: "a1", role: "admin" }, env.JWT_SECRET);
    const res = await requestWith(token);
    expect(res.status).toBe(200);
    const body = await res.json() as { events: Array<Record<string, unknown>> };
    expect(body.events).toHaveLength(1);
    expect(body.events[0]).toMatchObject({ eventType: "login_failed", outcome: "failure" });
    expect(JSON.stringify(body)).not.toContain("hunter2");
    expect(JSON.stringify(body)).not.toContain("detail");
  });
});
```

- [ ] **Step 2: Run it and verify it fails**

Run: `pnpm --dir apps/api exec vitest run tests/admin-routes.test.ts`
Expected: FAIL — 404 because the route is not mounted.

- [ ] **Step 3: Implement the route**

`adminRoutes.use("*", auth, requireRole("admin"))`. `GET /audit` returns `c.json({ events: await listAuditEvents(env.DB, 100) })` with `Cache-Control: no-store`, mapping each row to drop `detail`.

Mount in `src/app.ts`: `app.route("/api/v1/admin", adminRoutes)`.

- [ ] **Step 4: Run the test**

Run: `pnpm --dir apps/api exec vitest run tests/admin-routes.test.ts`
Expected: PASS — 3 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/routes/admin.ts apps/api/src/app.ts apps/api/tests/admin-routes.test.ts
git commit -m "feat(api): add admin audit route"
```

---

### Task 14: Seed helper, docs, and final verification

**Files:**
- Create: `scripts/hash-password.mjs`
- Modify: `docs/deployment.md` (§4, §8, §16), `README.md`, `docs/roadmap.md`

**Interfaces:**
- Produces: `node scripts/hash-password.mjs <password>` prints one hash line in the Task 3 format. Docs explain migrations, `.dev.vars`, seeding, and a login smoke test. README gets a 5-line entry point. Roadmap marks Phase 2 complete.

- [ ] **Step 1: Add the seed helper**

Create `scripts/hash-password.mjs` (Node 20+, no dependencies):

```js
const { webcrypto } = await import("node:crypto");

const password = process.argv[2];
if (!password) {
  console.error("usage: node scripts/hash-password.mjs <password>");
  process.exit(1);
}

// Keep in sync with apps/api/src/security/password.ts
const iterations = 100_000;
const salt = webcrypto.getRandomValues(new Uint8Array(16));
const key = await webcrypto.subtle.importKey(
  "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]
);
const bits = await webcrypto.subtle.deriveBits(
  { name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256
);
const b64 = (bytes) => Buffer.from(bytes).toString("base64");
console.log(`pbkdf2-sha256$${iterations}$${b64(salt)}$${b64(new Uint8Array(bits))}`);
```

- [ ] **Step 2: Update the deployment guide**

§4: note that `migrations/0001_init.sql` is checked in, and the apply commands are now only:

```bash
npx wrangler d1 migrations apply DB --local
npx wrangler d1 migrations apply DB --remote
```

§8: add local setup before starting the server:

```bash
# .dev.vars (never commit): JWT_SECRET=local-dev-only-not-a-real-secret
node scripts/hash-password.mjs 'LocalDevPassw0rd!'
npx wrangler d1 execute DB --local --command "INSERT INTO users (id, email, password_hash, role, created_at) VALUES ('11111111-1111-1111-1111-111111111111','admin@example.invalid','<paste-hash>','admin',0)"
```

Then the smoke test:

```bash
curl -i -X POST http://localhost:8787/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.invalid","password":"LocalDevPassw0rd!"}'
```

§16: add a row — `Login returns 429 immediately` → `login_attempts has 5+ recent failures for the email or IP; wait 15 minutes or clear the table locally`.

- [ ] **Step 3: Add the README entry point**

```markdown
# Cloudflare Secure Edge Application Platform

Free-tier-first DevSecOps portfolio project on Cloudflare Workers, D1, Terraform, and GitHub Actions.

- Roadmap: [docs/roadmap.md](docs/roadmap.md)
- Deploy and run locally: [docs/deployment.md](docs/deployment.md)
- Threat model: [docs/threat-model.md](docs/threat-model.md)

Quick check: `make install && make test`
```

- [ ] **Step 4: Verify the whole phase**

Run: `make typecheck && make test`
Expected: 0 type errors; all tests pass (schema, password, jwt, logger, validation, db, rate-limit, auth, app, auth routes, records routes, admin routes, health).

Run: `pnpm --dir apps/api exec wrangler deploy --dry-run`
Expected: bundle succeeds and the `DB` binding is recognized. Placeholder D1 IDs are fine for a dry run.

Manual smoke test (optional, needs network for Wrangler): apply migrations, seed, `pnpm --dir apps/api dev`, then the login curl above returns 200 with a token; the same token gets 200 on `/api/v1/admin/audit` and 403/401 for a user token or no token.

- [ ] **Step 5: Mark Phase 2 complete and commit**

Change the `## Phase 2 — Secure Worker API & D1 Database (\`apps/api\`)` heading in `docs/roadmap.md` to end with `(Complete)`.

```bash
git add scripts/hash-password.mjs docs/deployment.md README.md docs/roadmap.md
git commit -m "docs: document phase 2 setup and mark it complete"
```
