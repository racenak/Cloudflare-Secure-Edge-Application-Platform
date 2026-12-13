export type LoginInput = { email: string; password: string };
export type RecordInput = { title: string; body: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function parseLoginBody(
  raw: unknown
): { ok: true; value: LoginInput } | { ok: false; error: "invalid_body" | "invalid_email" | "invalid_password" } {
  if (!isObject(raw)) return { ok: false, error: "invalid_body" };

  const { email, password } = raw;
  if (typeof email !== "string") return { ok: false, error: "invalid_email" };
  const normalized = email.trim().toLowerCase();
  if (normalized.length > 254 || !EMAIL_PATTERN.test(normalized)) {
    return { ok: false, error: "invalid_email" };
  }

  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    return { ok: false, error: "invalid_password" };
  }

  return { ok: true, value: { email: normalized, password } };
}

export function parseRecordBody(
  raw: unknown
): { ok: true; value: RecordInput } | { ok: false; error: "invalid_body" | "invalid_title" } {
  if (!isObject(raw)) return { ok: false, error: "invalid_body" };

  const { title, body } = raw;
  const trimmed = typeof title === "string" ? title.trim() : "";
  if (trimmed.length < 1 || trimmed.length > 200) return { ok: false, error: "invalid_title" };
  if (typeof body !== "string" || body.length > 10_000) return { ok: false, error: "invalid_body" };

  return { ok: true, value: { title: trimmed, body } };
}
