export type RecordRow = {
  id: string;
  userId: string;
  title: string;
  body: string;
  createdAt: number;
};

export async function createRecord(db: D1Database, record: RecordRow): Promise<void> {
  await db
    .prepare("INSERT INTO records (id, user_id, title, body, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(record.id, record.userId, record.title, record.body, record.createdAt)
    .run();
}

export async function findRecordForUser(
  db: D1Database,
  id: string,
  userId: string
): Promise<RecordRow | null> {
  return db
    .prepare(
      "SELECT id, user_id AS userId, title, body, created_at AS createdAt FROM records WHERE id = ? AND user_id = ?"
    )
    .bind(id, userId)
    .first<RecordRow>();
}
