import { Hono } from "hono";
import type { AppEnv } from "./types";
import { logEvent } from "./security/logger";
import { securityHeaders } from "./middleware/security";
import { healthRoutes } from "./routes/health";
import { authRoutes } from "./routes/auth";

export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use("*", securityHeaders);
  app.route("/health", healthRoutes);
  app.route("/api/v1/auth", authRoutes);

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  app.onError((err, c) => {
    logEvent("error", "unhandled_error", { name: err.name });
    return c.json({ error: "internal_error" }, 500);
  });

  return app;
}
