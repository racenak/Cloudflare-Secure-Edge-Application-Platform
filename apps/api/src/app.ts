import { Hono } from "hono";
import type { AppEnv } from "./types";
import { logEvent } from "./security/logger";
import { securityHeaders } from "./middleware/security";
import { healthRoutes } from "./routes/health";
import { authRoutes } from "./routes/auth";
import { recordRoutes } from "./routes/records";
import { adminRoutes } from "./routes/admin";

export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use("*", securityHeaders);
  app.route("/health", healthRoutes);
  app.route("/api/v1/auth", authRoutes);
  app.route("/api/v1/records", recordRoutes);
  app.route("/api/v1/admin", adminRoutes);

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  app.onError((err, c) => {
    logEvent("error", "unhandled_error", { name: err.name });
    return c.json({ error: "internal_error" }, 500);
  });

  return app;
}
