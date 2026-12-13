import type { MiddlewareHandler } from "hono";
import type { AppEnv, Role } from "../types";
import { verifyToken } from "../security/jwt";
import { logEvent } from "../security/logger";
import { audit } from "../security/audit";

export const auth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const header = c.req.header("authorization") ?? "";
  const match = /^Bearer (.+)$/.exec(header);
  if (match) {
    try {
      c.set("auth", await verifyToken(match[1], c.env.JWT_SECRET));
      await next();
      return;
    } catch {
      // fall through to the single 401 path below
    }
  }
  logEvent("warn", "auth_failed", { path: c.req.path });
  return c.json({ error: "unauthorized" }, 401);
};

export function requireRole(role: Role): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const current = c.get("auth");
    if (current.role !== role) {
      await audit(c, {
        eventType: "authz_denied",
        outcome: "denied",
        actorId: current.userId,
        targetId: c.req.path,
      });
      return c.json({ error: "forbidden" }, 403);
    }
    await next();
  };
}
