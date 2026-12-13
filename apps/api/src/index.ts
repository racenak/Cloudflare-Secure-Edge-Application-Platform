import { createApp } from "./app";

export const app = createApp();

export default {
  fetch(request: Request, env: Env & { JWT_SECRET: string }, ctx: ExecutionContext): Promise<Response> | Response {
    return app.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env & { JWT_SECRET: string }>;
