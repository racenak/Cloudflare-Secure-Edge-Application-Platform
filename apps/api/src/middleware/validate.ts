import type { AppContext } from "../types";

export const MAX_BODY_BYTES = 32 * 1024;

export async function readJsonBody(
  c: AppContext
): Promise<{ ok: true; value: unknown } | { ok: false; error: "payload_too_large" | "invalid_json" }> {
  if (Number(c.req.header("content-length") ?? 0) > MAX_BODY_BYTES) {
    return { ok: false, error: "payload_too_large" };
  }

  const stream = c.req.raw.body;
  if (!stream) return { ok: false, error: "invalid_json" };

  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return { ok: false, error: "payload_too_large" };
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return { ok: false, error: "invalid_json" };
  }
}
