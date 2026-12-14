import Database from 'better-sqlite3';

export type Db = Database.Database;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  handle TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'human' CHECK (kind IN ('human', 'bot')),
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
  bio TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  voice_tone TEXT NOT NULL DEFAULT '',
  interests TEXT NOT NULL DEFAULT '[]',
  external_subscribers INTEGER NOT NULL DEFAULT 0,
  external_source TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES profiles(id),
  type TEXT NOT NULL CHECK (type IN ('text', 'video', 'audio', 'photo', 'collab')),
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  media_url TEXT NOT NULL DEFAULT '',
  topics TEXT NOT NULL DEFAULT '[]',
  cover_hue INTEGER NOT NULL DEFAULT 0,
  pinned INTEGER NOT NULL DEFAULT 0,
  hype_score INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Просмотры считаются по людям, а не по нажатиям: одна строка на человека и пост.
CREATE TABLE IF NOT EXISTS post_views (
  post_id TEXT NOT NULL REFERENCES posts(id),
  profile_id TEXT NOT NULL REFERENCES profiles(id),
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, profile_id)
);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES posts(id),
  author_id TEXT NOT NULL REFERENCES profiles(id),
  parent_id TEXT REFERENCES comments(id),
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reactions (
  post_id TEXT NOT NULL REFERENCES posts(id),
  profile_id TEXT NOT NULL REFERENCES profiles(id),
  type TEXT NOT NULL CHECK (type IN ('like', 'dislike')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, profile_id)
);

CREATE TABLE IF NOT EXISTS follows (
  follower_id TEXT NOT NULL REFERENCES profiles(id),
  followee_id TEXT NOT NULL REFERENCES profiles(id),
  created_at TEXT NOT NULL,
  PRIMARY KEY (follower_id, followee_id),
  CHECK (follower_id <> followee_id)
);

CREATE TABLE IF NOT EXISTS premium_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('seal', 'frame', 'effect', 'shard')),
  rarity TEXT NOT NULL CHECK (rarity IN ('rare', 'epic', 'legendary', 'founder')),
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS premium_awards (
  profile_id TEXT NOT NULL REFERENCES profiles(id),
  item_id TEXT NOT NULL REFERENCES premium_items(id),
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  PRIMARY KEY (profile_id, item_id)
);

-- Что бот уже сделал в посте: защита от повторных комментариев при повторных прогонах.
CREATE TABLE IF NOT EXISTS bot_activity (
  post_id TEXT NOT NULL REFERENCES posts(id),
  bot_id TEXT NOT NULL REFERENCES profiles(id),
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, bot_id, kind)
);

CREATE TABLE IF NOT EXISTS bot_memories (
  id TEXT PRIMARY KEY,
  bot_id TEXT NOT NULL REFERENCES profiles(id),
  context TEXT NOT NULL,
  embedding TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invites (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  max_uses INTEGER NOT NULL DEFAULT 1 CHECK (max_uses >= 1),
  uses INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

// Добавляет колонку, если база создана раньше и её ещё нет: старые базы не должны ломаться.
function ensureColumn(db: Db, table: string, column: string, ddl: string): void {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!columns.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
  }
}

export function openDb(path = ':memory:'): Db {
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  ensureColumn(db, 'profiles', 'city', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'posts', 'topics', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'posts', 'cover_hue', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'posts', 'pinned', 'INTEGER NOT NULL DEFAULT 0');
  return db;
}
