import { Hono } from "hono";
import type { AppEnv } from "../types";
import { auth } from "../middleware/auth";
import { readJsonBody } from "../middleware/validate";
import { parseRecordBody } from "../security/validation";
import { createRecord, findRecordForUser } from "../db/records";

export const recordRoutes = new Hono<AppEnv>();

recordRoutes.use("*", auth);

const toResponse = (record: { id: string; title: string; body: string; createdAt: number }) => ({
  id: record.id,
  title: record.title,
  body: record.body,
  createdAt: record.createdAt,
});

recordRoutes.post("/", async (c) => {
  const body = await readJsonBody(c);
  if (!body.ok) {
    return body.error === "payload_too_large"
      ? c.json({ error: "payload_too_large" }, 413)
      : c.json({ error: "invalid_json" }, 400);
  }

  const parsed = parseRecordBody(body.value);
  if (!parsed.ok) {
    const error = parsed.error === "invalid_body" ? "invalid_json" : parsed.error;
    return c.json({ error }, 400);
  }

  const record = {
    id: crypto.randomUUID(),
    userId: c.get("auth").userId,
    title: parsed.value.title,
    body: parsed.value.body,
    createdAt: Math.floor(Date.now() / 1000),
  };
  await createRecord(c.env.DB, record);

  c.header("Cache-Control", "no-store");
  return c.json(toResponse(record), 201);
});

recordRoutes.get("/:id", async (c) => {
  const record = await findRecordForUser(c.env.DB, c.req.param("id"), c.get("auth").userId);
  if (!record) return c.json({ error: "not_found" }, 404);

  c.header("Cache-Control", "no-store");
  return c.json(toResponse(record));
});
