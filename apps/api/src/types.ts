import type { Context } from "hono";

export type Role = "user" | "admin";
export type AuthUser = { userId: string; role: Role };
export type AppEnv = {
  Bindings: Env & { JWT_SECRET: string };
  Variables: { auth: AuthUser };
};
export type AppContext = Context<AppEnv>;
