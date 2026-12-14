import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from './db';
import { createPost, createProfile, setRoleByHandle } from './feed';
import { BOT_PERSONAS, botCommentFor, getBot } from './bots';
import {
  botsNeededForShare,
  ensureBotFleet,
  ensureBotShare,
  fleetStats,
  runBotsForPost,
} from './bot-fleet';

test('доля ИИ считается от людей, а не от общего числа профилей', () => {
  assert.equal(botsNeededForShare(10, 0), 90);
  assert.equal(botsNeededForShare(1, 9), 0);
  assert.equal(botsNeededForShare(0, 0), 0);
  assert.equal(botsNeededForShare(4, 1, 0.5), 3);
  // Доля не может стать 100%: иначе люди из сети исчезают.
  assert.equal(botsNeededForShare(2, 98, 1), 100);
});

test('флот ботов доводит долю до 90% и не дублирует ники', () => {
  const db = openDb();
  createProfile(db, 'alina', 'Алина');
  createProfile(db, 'marat', 'Марат');
  const seeded = ensureBotShare(db, 0.9, 50);
  assert.ok(seeded.created >= 18);
  const stats = fleetStats(db);
  assert.ok(stats.botShare >= 0.9);
  assert.equal(stats.humans, 2);
  const rows = db.prepare("SELECT handle, name, bio FROM profiles WHERE kind = 'bot'").all() as Array<{
    handle: string;
    name: string;
    bio: string;
  }>;
  assert.equal(rows.length, stats.bots);
  assert.equal(new Set(rows.map((r) => r.handle)).size, rows.length);
  assert.ok(rows.every((r) => r.bio.includes('ИИ')));
  db.close();
});

test('флот не создаёт бесконечных ботов при повторном вызове', () => {
  const db = openDb();
  createProfile(db, 'olga', 'Ольга');
  ensureBotShare(db, 0.9, 50);
  const before = fleetStats(db).bots;
  const again = ensureBotShare(db, 0.9, 50);
  assert.equal(again.created, 0);
  assert.equal(fleetStats(db).bots, before);
  // Ручное добавление тоже уважает верхнюю границу.
  assert.ok(ensureBotFleet(db, 500).created <= 200);
  db.close();
});

test('боты реагируют на пост человека ровно один раз', () => {
  const db = openDb();
  const author = createProfile(db, 'vera', 'Вера');
  for (let index = 0; index < 5; index += 1) {
    ensureBotFleet(db, 1);
  }
  const postId = createPost(db, author, 'text', '', 'Пост человека');
  const first = runBotsForPost(db, postId);
  assert.ok(first.bots > 0);
  assert.ok(first.reactions > 0);
  const second = runBotsForPost(db, postId);
  assert.equal(second.reactions, 0);
  assert.equal(second.comments, 0);

  const comments = db
    .prepare('SELECT c.content, p.kind FROM comments c JOIN profiles p ON p.id = c.author_id WHERE c.post_id = ?')
    .all(postId) as Array<{ content: string; kind: string }>;
  assert.ok(comments.every((c) => c.kind === 'bot'));
  db.close();
});

test('пост владельца не получает восторженных реплик от ботов', () => {
  const db = openDb();
  const owner = createProfile(db, 'boss', 'Владелец');
  setRoleByHandle(db, 'boss', 'owner');
  const fans = BOT_PERSONAS.find((p) => p.key === 'admirer');
  assert.ok(fans);
  const admirerLines = new Set(fans.lines);
  const bots = [0, 1, 2].map(() => {
    const id = ensureBotFleet(db, 1);
    assert.ok(id.created >= 0);
    return db.prepare("SELECT id FROM profiles WHERE kind = 'bot' ORDER BY created_at DESC LIMIT 1").get() as { id: string };
  });
  let seen = 0;
  for (let index = 0; index < 200; index += 1) {
    for (const row of bots) {
      const bot = getBot(db, row.id);
      assert.ok(bot);
      const asOwner = botCommentFor(bot, `owner-post-${index}`, { authorRole: 'owner' });
      if (asOwner) {
        seen += 1;
        assert.equal(admirerLines.has(asOwner), false);
      }
    }
  }
  assert.ok(seen > 0);
  assert.ok(owner);
  db.close();
});
