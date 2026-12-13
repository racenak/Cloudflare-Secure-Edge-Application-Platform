export const LOGIN_WINDOW_SECONDS = 900;
export const LOGIN_MAX_FAILURES = 5;

// shortcut: failures are pruned only on write; a login-free day keeps stale rows until the next failure.
const PRUNE_AFTER_SECONDS = 86_400;

export async function isLoginBlocked(
  db: D1Database,
  email: string,
  ip: string,
  nowSec: number
): Promise<boolean> {
  const row = await db
    .prepare(
      "SELECT COUNT(*) AS count FROM login_attempts WHERE attempted_at > ? AND (email = ? OR ip = ?)"
    )
    .bind(nowSec - LOGIN_WINDOW_SECONDS, email, ip)
    .first<{ count: number }>();
  return (row?.count ?? 0) >= LOGIN_MAX_FAILURES;
}

export async function recordFailedLogin(
  db: D1Database,
  email: string,
  ip: string,
  nowSec: number
): Promise<void> {
  await db
    .prepare("INSERT INTO login_attempts (id, email, ip, attempted_at) VALUES (?, ?, ?, ?)")
    .bind(crypto.randomUUID(), email, ip, nowSec)
    .run();
  await db
    .prepare("DELETE FROM login_attempts WHERE attempted_at < ?")
    .bind(nowSec - PRUNE_AFTER_SECONDS)
    .run();
}

export async function clearLoginFailures(db: D1Database, email: string): Promise<void> {
  await db.prepare("DELETE FROM login_attempts WHERE email = ?").bind(email).run();
}
