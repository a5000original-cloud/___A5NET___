import type { Db } from './db';
import {
  BOT_PERSONAS,
  botCommentFor,
  botReactionFor,
  createBot,
  type BotView,
} from './bots';
import { addComment } from './feed';

// Доля ИИ-аккаунтов, к которой стремится сеть. Правило проекта требудет метки «ИИ»
// на каждом таком аккаунте, поэтому это не выдача ботов за людей.
export const BOT_SHARE_TARGET = 0.9;

export interface FleetStats {
  humans: number;
  bots: number;
  botShare: number;
}

export function fleetStats(db: Db): FleetStats {
  const humans = (db.prepare("SELECT COUNT(*) AS n FROM profiles WHERE kind = 'human'").get() as { n: number }).n;
  const bots = (db.prepare("SELECT COUNT(*) AS n FROM profiles WHERE kind = 'bot'").get() as { n: number }).n;
  const total = humans + bots;
  return { humans, bots, botShare: total ? Math.round((bots / total) * 1000) / 1000 : 0 };
}

interface BotRow extends BotView {
  persona: string;
}

function botRows(db: Db): BotRow[] {
  const rows = db
    .prepare("SELECT id, handle, name, voice_tone, interests FROM profiles WHERE kind = 'bot' ORDER BY created_at ASC, id ASC")
    .all() as Array<{ id: string; handle: string; name: string; voice_tone: string; interests: string }>;
  return rows.map((row) => ({
    id: row.id,
    handle: row.handle,
    name: row.name,
    voiceTone: row.voice_tone,
    interests: JSON.parse(row.interests) as string[],
    persona: row.voice_tone,
  }));
}

// Сколько ботов нужно, чтобы их доля была не ниже target при текущем числе людей.
export function botsNeededForShare(humans: number, bots: number, target = BOT_SHARE_TARGET): number {
  if (humans <= 0) return 0;
  const share = Math.min(Math.max(target, 0), 0.99);
  // Минус эпсилон: иначе 0.9 * 10 / 0.1 даёт 91 из-за погрешности float.
  const wanted = Math.ceil((share * humans) / (1 - share) - 1e-9);
  return Math.max(0, wanted - bots);
}

export interface FleetSeedResult {
  created: number;
  stats: FleetStats;
}

// Создаёт до maxCreate новых ИИ-аккаунтов. Ники уникальны, характер берётся из набора.
export function ensureBotFleet(db: Db, count: number): FleetSeedResult {
  const limit = Math.min(Math.max(Math.floor(count), 0), 200);
  const created: string[] = [];
  const exists = db.prepare('SELECT 1 AS ok FROM profiles WHERE handle = ?');
  for (let index = 0; index < limit; index += 1) {
    const persona = BOT_PERSONAS[index % BOT_PERSONAS.length];
    let serial = index + 1;
    let handle = `ai_${persona.key}_${serial}`;
    // Ник ограничен 20 символами и должен быть свободным.
    while (handle.length > 20 || exists.get(handle)) {
      serial += 1;
      handle = `ai_${persona.key.slice(0, 6)}_${serial}`;
      if (serial > 5000) break;
    }
    if (handle.length > 20 || exists.get(handle)) continue;
    createBot(db, handle, `${persona.label} ${serial}`, persona.key, ['сеть', 'споры']);
    created.push(handle);
  }
  return { created: created.length, stats: fleetStats(db) };
}

export function ensureBotShare(
  db: Db,
  target = BOT_SHARE_TARGET,
  maxCreate = 50,
): FleetSeedResult {
  const stats = fleetStats(db);
  const needed = botsNeededForShare(stats.humans, stats.bots, target);
  return ensureBotFleet(db, Math.min(needed, maxCreate));
}

export interface BotPassResult {
  bots: number;
  reactions: number;
  comments: number;
}

function insertReaction(db: Db, postId: string, botId: string, type: 'like' | 'dislike'): boolean {
  const result = db
    .prepare('INSERT OR IGNORE INTO reactions (post_id, profile_id, type, created_at) VALUES (?, ?, ?, ?)')
    .run(postId, botId, type, new Date().toISOString());
  return result.changes > 0;
}

function takeCommentSlot(db: Db, postId: string, botId: string): boolean {
  const result = db
    .prepare('INSERT OR IGNORE INTO bot_activity (post_id, bot_id, kind, created_at) VALUES (?, ?, ?, ?)')
    .run(postId, botId, 'comment', new Date().toISOString());
  return result.changes > 0;
}

// Один проход ботов по посту. Повторный вызов не добавляет ни реакций, ни комментариев:
// реакции защищены первичным ключом, комментарии — таблицей bot_activity.
export function runBotsForPost(db: Db, postId: string, options: { maxBots?: number } = {}): BotPassResult {
  const empty: BotPassResult = { bots: 0, reactions: 0, comments: 0 };
  const post = db
    .prepare('SELECT id, author_id FROM posts WHERE id = ?')
    .get(postId) as { id: string; author_id: string } | undefined;
  if (!post) return empty;
  const author = db
    .prepare('SELECT kind, role FROM profiles WHERE id = ?')
    .get(post.author_id) as { kind: 'human' | 'bot'; role: string } | undefined;
  if (!author) return empty;

  const pool = botRows(db).filter((bot) => bot.id !== post.author_id);
  if (!pool.length) return empty;

  const maxBots = Math.min(Math.max(options.maxBots ?? 6, 1), 20);
  const take = Math.min(pool.length, maxBots);
  // Порядок ботов зависит от поста, поэтому проход стабилен, но не одинаков для всех.
  const ordered = [...pool].sort((a, b) => {
    const left = `${postId}:${a.id}`;
    const right = `${postId}:${b.id}`;
    return left < right ? -1 : left > right ? 1 : 0;
  });

  let reactions = 0;
  let comments = 0;
  for (const bot of ordered.slice(0, take)) {
    if (insertReaction(db, postId, bot.id, botReactionFor(bot, postId))) reactions += 1;
    const line = botCommentFor(bot, postId, { authorRole: author.role });
    if (!line) continue;
    if (!takeCommentSlot(db, postId, bot.id)) continue;
    addComment(db, postId, bot.id, line);
    comments += 1;
  }
  return { bots: take, reactions, comments };
}
