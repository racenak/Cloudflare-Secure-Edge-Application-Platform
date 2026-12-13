import { Hono } from "hono";
import type { AppEnv } from "../types";
import { readJsonBody } from "../middleware/validate";
import { parseLoginBody } from "../security/validation";
import { findUserByEmail } from "../db/users";
import { verifyPassword } from "../security/password";
import {
  clearLoginFailures, isLoginBlocked, recordFailedLogin, LOGIN_WINDOW_SECONDS,
} from "../security/rate-limit";
import { audit } from "../security/audit";
import { issueToken } from "../security/jwt";

export const authRoutes = new Hono<AppEnv>();

authRoutes.post("/login", async (c) => {
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  const nowSec = Math.floor(Date.now() / 1000);

  const body = await readJsonBody(c);
  if (!body.ok) {
    return body.error === "payload_too_large"
      ? c.json({ error: "payload_too_large" }, 413)
      : c.json({ error: "invalid_json" }, 400);
  }

  const parsed = parseLoginBody(body.value);
  if (!parsed.ok) {
    const error = parsed.error === "invalid_body" ? "invalid_json" : parsed.error;
    return c.json({ error }, 400);
  }
  const { email, password } = parsed.value;

  if (await isLoginBlocked(c.env.DB, email, ip, nowSec)) {
    await audit(c, {
      eventType: "login_blocked",
      outcome: "denied",
      targetId: email,
      detail: { email },
    });
    c.header("Retry-After", String(LOGIN_WINDOW_SECONDS));
    return c.json({ error: "too_many_attempts" }, 429);
  }

  const user = await findUserByEmail(c.env.DB, email);
  const valid = user !== null && (await verifyPassword(password, user.passwordHash));

  if (!valid) {
    await recordFailedLogin(c.env.DB, email, ip, nowSec);
    await audit(c, {
      eventType: "login_failed",
      outcome: "failure",
      actorId: user?.id ?? null,
      targetId: email,
      detail: { email },
    });
    return c.json({ error: "invalid_credentials" }, 401);
  }

  await clearLoginFailures(c.env.DB, email);
  await audit(c, {
    eventType: "login_success",
    outcome: "success",
    actorId: user.id,
    targetId: email,
  });

  const token = await issueToken({ id: user.id, role: user.role }, c.env.JWT_SECRET);
  c.header("Cache-Control", "no-store");
  return c.json({ token });
});
