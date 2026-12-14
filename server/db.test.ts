import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from './db';
import { consumeInvite, createInvite, ensureInvite, hashInviteCode } from './invites';

test('схема создаётся и содержит все таблицы', () => {
  const db = openDb();
  const names = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[])
    .map((r) => r.name)
    .sort();
  const expected = [
    'bot_activity',
    'bot_memories',
    'comments',
    'follows',
    'invites',
    'premium_awards',
    'premium_items',
    'post_views',
    'posts',
    'profiles',
    'reactions',
  ];
  assert.deepEqual(names, [...expected].sort());
  db.close();
});

test('в базе хранится хэш кода, а не сам код', () => {
  const db = openDb();
  createInvite(db, 'SECRET-123');
  const rows = db.prepare('SELECT code_hash FROM invites').all() as { code_hash: string }[];
  assert.equal(rows.length, 1);
  assert.equal(rows[0].code_hash, hashInviteCode('SECRET-123'));
  assert.notEqual(rows[0].code_hash, 'SECRET-123');
  db.close();
});

test('инвайт действует только до лимита использований', () => {
  const db = openDb();
  createInvite(db, 'ONE-TIME', 1);
  assert.equal(consumeInvite(db, 'ONE-TIME'), true);
  assert.equal(consumeInvite(db, 'ONE-TIME'), false);
  assert.equal(consumeInvite(db, 'UNKNOWN'), false);
  db.close();
});

test('роли и типы ограничены CHECK-правилами', () => {
  const db = openDb();
  assert.throws(() =>
    db
      .prepare(
        "INSERT INTO profiles (id, handle, role, created_at, updated_at) VALUES ('1', 'x', 'superuser', 'now', 'now')",
      )
      .run(),
  );
  db.close();
});

test('ensureInvite не создаёт дубль и не падает на повторе', () => {
  const db = openDb();
  assert.equal(ensureInvite(db, 'BOOT-X'), true);
  assert.equal(ensureInvite(db, 'BOOT-X'), false);
  const rows = db.prepare('SELECT code_hash FROM invites').all() as { code_hash: string }[];
  assert.equal(rows.length, 1);
  assert.equal(rows[0].code_hash, hashInviteCode('BOOT-X'));
  db.close();
});
