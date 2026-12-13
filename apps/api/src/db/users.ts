import type { Role } from "../types";

export type UserRow = { id: string; email: string; passwordHash: string; role: Role };

export async function findUserByEmail(db: D1Database, email: string): Promise<UserRow | null> {
  return db
    .prepare("SELECT id, email, password_hash AS passwordHash, role FROM users WHERE email = ?")
    .bind(email)
    .first<UserRow>();
}

export async function findUserById(db: D1Database, id: string): Promise<UserRow | null> {
  return db
    .prepare("SELECT id, email, password_hash AS passwordHash, role FROM users WHERE id = ?")
    .bind(id)
    .first<UserRow>();
}

export async function createUser(
  db: D1Database,
  user: UserRow & { createdAt: number }
): Promise<void> {
  await db
    .prepare("INSERT INTO users (id, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(user.id, user.email, user.passwordHash, user.role, user.createdAt)
    .run();
}
