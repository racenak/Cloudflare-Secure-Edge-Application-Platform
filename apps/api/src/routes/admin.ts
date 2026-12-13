import { Hono } from "hono";
import type { AppEnv } from "../types";
import { auth, requireRole } from "../middleware/auth";
import { listAuditEvents } from "../db/audit";

export const adminRoutes = new Hono<AppEnv>();

adminRoutes.use("*", auth, requireRole("admin"));

adminRoutes.get("/audit", async (c) => {
  const events = await listAuditEvents(c.env.DB, 100);
  c.header("Cache-Control", "no-store");
  return c.json({
    events: events.map(({ detail: _detail, ...event }) => event),
  });
});
