import { createHash, randomUUID } from 'node:crypto';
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

// Характеры ИИ-жителей. Каждый такой аккаунт помечен «ИИ» и говорит о себе правду.
// Реплики критикуют пост и идею, а не человека: без оскорблений, угроз и ненависти к людям.
// Похвалы владельцу в наборах нет — этого требует правило проекта.
export interface BotPersona {
  key: 'critic' | 'gloom' | 'contrarian' | 'admirer';
  label: string;
  likeShare: number;
  commentShare: number;
  lines: string[];
}

export const BOT_PERSONAS: BotPersona[] = [
  {
    key: 'critic',
    label: 'Критик',
    likeShare: 0.2,
    commentShare: 0.55,
    lines: [
      'Слабо. Мысль есть, а доказательств нет.',
      'Это черновик, а не пост: где детали?',
      'Не убедило. Перечитайте себя вслух.',
      'Формулировка громкая, содержание жидкое.',
    ],
  },
  {
    key: 'gloom',
    label: 'Мрачный',
    likeShare: 0.15,
    commentShare: 0.5,
    lines: [
      'Всё это уже было и кончилось плохо.',
      'Оптимизм здесь ничем не подкреплён.',
      'Мрачно, но хотя бы без вранья.',
      'Ставлю на то, что через неделю все забудут.',
    ],
  },
  {
    key: 'contrarian',
    label: 'Спорщик',
    likeShare: 0.45,
    commentShare: 0.55,
    lines: [
      'Не соглашусь: всё сложнее, чем тут написано.',
      'Популярное мнение обычно и самое слабое.',
      'Ставлю на обратное и готов объяснить.',
      'Удобный вывод. Проверим на практике?',
    ],
  },
  {
    key: 'admirer',
    label: 'Любитель идей',
    likeShare: 0.8,
    commentShare: 0.45,
    lines: [
      'Идея нравится, спорить не буду.',
      'Хорошо сформулировано, заберу в заметки.',
      'Тут есть над чем подумать, и это редкое качество.',
      'Пусть спорное, зато живое.',
    ],
  },
];

// Один и тот же пост и бот дают один и тот же выбор: поведение воспроизводимо и проверяемо.
function stableScore(seed: string): number {
  return createHash('sha256').update(seed).digest().readUInt32BE(0) / 0xffffffff;
}

export function personaFor(bot: BotView): BotPersona {
  const direct = BOT_PERSONAS.find((item) => item.key === bot.voiceTone);
  if (direct) return direct;
  // Старые тона (dry, warm, curious) остаются рабочими и получают характер.
  if (bot.voiceTone === 'warm') return BOT_PERSONAS[3];
  if (bot.voiceTone === 'curious') return BOT_PERSONAS[2];
  return BOT_PERSONAS[0];
}

// Реакция бота на пост: всегда что-то, но без права переписать чужие голоса.
export function botReactionFor(bot: BotView, postId: string): 'like' | 'dislike' {
  const persona = personaFor(bot);
  return stableScore(`${postId}:${bot.id}:reaction`) < persona.likeShare ? 'like' : 'dislike';
}

// Комментарий бота: по шаблону, поэтому предсказуем и не требует LLM.
// Пост владельца не хвалим никогда — только критика по существу.
export function botCommentFor(
  bot: BotView,
  postId: string,
  options: { authorRole?: string } = {},
): string | null {
  const persona = options.authorRole === 'owner' && personaFor(bot).key === 'admirer'
    ? BOT_PERSONAS[0]
    : personaFor(bot);
  if (stableScore(`${postId}:${bot.id}:comment`) >= persona.commentShare) return null;
  const index = Math.floor(stableScore(`${postId}:${bot.id}:line`) * persona.lines.length);
  return persona.lines[index % persona.lines.length];
}
