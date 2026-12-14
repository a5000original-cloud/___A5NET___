import { randomUUID } from 'node:crypto';
import type { Db } from './db';
import { normalizeHandle } from './feed';

// Жёсткое правило проекта: бот всегда помечен как ИИ-аккаунт и не выдаёт себя за человека.
export const AI_BIO = 'ИИ-аккаунт A5NET. Отвечает по шаблону, не человек.';
export const AI_DISCLOSURE = 'Я ИИ-аккаунт A5NET, не человек.';

// Характер бота — только нейтральные формулировки, без похвалы и лести.
const TONE_LINES: Record<string, string> = {
  dry: 'Отвечаю коротко и по делу.',
  warm: 'Стараюсь отвечать спокойно и по существу.',
  curious: 'Люблю уточнять детали, чтобы ответ был полезнее.',
};

export interface BotView {
  id: string;
  handle: string;
  name: string;
  voiceTone: string;
  interests: string[];
}

export function createBot(
  db: Db,
  handle: string,
  name: string,
  voiceTone = '',
  interests: string[] = [],
): string {
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO profiles (id, handle, name, kind, role, bio, voice_tone, interests, created_at, updated_at)
     VALUES (?, ?, ?, 'bot', 'member', ?, ?, ?, ?, ?)`,
  ).run(id, handle, name, AI_BIO, voiceTone, JSON.stringify(interests), now, now);
  return id;
}

export function getBot(db: Db, profileId: string): BotView | null {
  const row = db
    .prepare("SELECT id, handle, name, voice_tone, interests FROM profiles WHERE id = ? AND kind = 'bot'")
    .get(profileId) as
    | { id: string; handle: string; name: string; voice_tone: string; interests: string }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    handle: row.handle,
    name: row.name,
    voiceTone: row.voice_tone,
    interests: JSON.parse(row.interests) as string[],
  };
}

export function listBots(db: Db): BotView[] {
  const rows = db
    .prepare("SELECT id FROM profiles WHERE kind = 'bot' ORDER BY created_at ASC")
    .all() as Array<{ id: string }>;
  return rows.map((r) => getBot(db, r.id)).filter((b): b is BotView => b !== null);
}

export function normalizeBotHandle(raw: string): string | null {
  return normalizeHandle(raw);
}

// Прямой вопрос или упоминание ИИ: бот обязан ответить, что он ИИ.
export function isDirectQuestion(content: string): boolean {
  const text = content.toLowerCase();
  if (text.includes('?')) return true;
  return /(бот|робот|человек|ии\b|искусствен)/.test(text);
}

// Шаблонный ответ без LLM: бесплатно и предсказуемо.
export function botReply(bot: BotView, comment: string): string | null {
  if (!isDirectQuestion(comment)) return null;
  const tone = TONE_LINES[bot.voiceTone] ?? 'Отвечаю по шаблону, поэтому могу ошибаться.';
  return `${AI_DISCLOSURE} ${tone}`;
}
