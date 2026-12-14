import { createHash, randomUUID } from 'node:crypto';
import type { Db } from './db';

// В базе хранится только SHA-256 хэш кода: сам код не сохраняется.
export function hashInviteCode(code: string): string {
  return createHash('sha256').update(code.trim()).digest('hex');
}

export function createInvite(db: Db, code: string, maxUses = 1): string {
  const now = new Date().toISOString();
  const id = randomUUID();
  db.prepare(
    'INSERT INTO invites (id, code_hash, max_uses, uses, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)',
  ).run(id, hashInviteCode(code), maxUses, now, now);
  return id;
}

// Возвращает true, если код существует и ещё не исчерпан.
export function consumeInvite(db: Db, code: string): boolean {
  const hash = hashInviteCode(code);
  const row = db
    .prepare('SELECT id, max_uses, uses FROM invites WHERE code_hash = ?')
    .get(hash) as { id: string; max_uses: number; uses: number } | undefined;
  if (!row || row.uses >= row.max_uses) return false;
  db.prepare('UPDATE invites SET uses = uses + 1, updated_at = ? WHERE id = ?').run(
    new Date().toISOString(),
    row.id,
  );
  return true;
}
