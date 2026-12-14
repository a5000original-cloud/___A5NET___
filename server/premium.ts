import { randomUUID } from 'node:crypto';
import type { Db } from './db';

export type ItemType = 'seal' | 'frame' | 'effect' | 'shard';
export type Rarity = 'rare' | 'epic' | 'legendary' | 'founder';

export const ITEM_TYPES: ItemType[] = ['seal', 'frame', 'effect', 'shard'];
export const RARITIES: Rarity[] = ['rare', 'epic', 'legendary', 'founder'];

export interface PremiumItemView {
  id: string;
  name: string;
  type: ItemType;
  rarity: Rarity;
  description: string;
}

export function createItem(
  db: Db,
  name: string,
  type: ItemType,
  rarity: Rarity,
  description = '',
): string {
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO premium_items (id, name, type, rarity, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(id, name, type, rarity, description, now, now);
  return id;
}

export function listItems(db: Db): PremiumItemView[] {
  const rows = db
    .prepare('SELECT id, name, type, rarity, description FROM premium_items ORDER BY created_at ASC')
    .all() as PremiumItemView[];
  return rows;
}

export function itemExists(db: Db, itemId: string): boolean {
  return !!db.prepare('SELECT 1 FROM premium_items WHERE id = ?').get(itemId);
}

export function findProfileIdByHandle(db: Db, handle: string): string | null {
  const row = db.prepare('SELECT id FROM profiles WHERE handle = ?').get(handle) as
    | { id: string }
    | undefined;
  return row?.id ?? null;
}

// Выдачу делает владелец. Повторная выдача не дублирует награду, а возвращает её в активные.
export function awardItem(db: Db, profileId: string, itemId: string): void {
  db.prepare(
    `INSERT INTO premium_awards (profile_id, item_id, is_active, created_at) VALUES (?, ?, 1, ?)
     ON CONFLICT(profile_id, item_id) DO UPDATE SET is_active = 1`,
  ).run(profileId, itemId, new Date().toISOString());
}

export function listActiveAwards(db: Db, profileId: string): PremiumItemView[] {
  return db
    .prepare(
      `SELECT i.id, i.name, i.type, i.rarity, i.description
       FROM premium_awards a JOIN premium_items i ON i.id = a.item_id
       WHERE a.profile_id = ? AND a.is_active = 1
       ORDER BY a.created_at ASC`,
    )
    .all(profileId) as PremiumItemView[];
}
