import { randomUUID } from 'node:crypto';
import type { Db } from './db';

export type PostType = 'text' | 'video' | 'audio' | 'photo' | 'collab';
export type PostSort = 'new' | 'top';
export type ReactionType = 'like' | 'dislike';

export interface PostView {
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorKind: 'human' | 'bot';
  type: PostType;
  title: string;
  content: string;
  topics: string[];
  coverHue: number;
  pinned: boolean;
  views: number;
  likes: number;
  dislikes: number;
  comments: number;
  // Сколько из этого сделали ИИ-аккаунты: цифры рядом с человеческими, а не вместо них.
  botLikes: number;
  botDislikes: number;
  botComments: number;
  createdAt: string;
}

const HANDLE_RE = /^[a-z0-9_]{3,20}$/;
const TOPIC_RE = /^[a-zа-яё0-9_-]{2,20}$/;

// Темы — короткие метки, до трёх на пост. Регистр и решётка нормализуются,
// а кривые метки отклоняются целиком: молча выкидывать половину тем нельзя.
export function normalizeTopics(raw: unknown): string[] | null {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) return null;
  const topics: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') return null;
    const value = item.trim().toLowerCase().replace(/^#+/, '');
    if (!TOPIC_RE.test(value)) return null;
    if (!topics.includes(value)) topics.push(value);
  }
  return topics.length > 3 ? null : topics;
}

// Обложка без файлов: оттенок в зелёно-мятной гамме из DESIGN.md (140–180).
function coverHueFor(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) % 100000;
  return 140 + (hash % 41);
}

function inCoverPalette(hue: number): boolean {
  return Number.isInteger(hue) && hue >= 140 && hue <= 180;
}

function parseTopics(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

export function normalizeHandle(raw: string): string | null {
  const value = raw.trim().toLowerCase();
  return HANDLE_RE.test(value) ? value : null;
}

export function createProfile(db: Db, handle: string, name: string): string {
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO profiles (id, handle, name, kind, role, created_at, updated_at) VALUES (?, ?, ?, 'human', 'member', ?, ?)",
  ).run(id, handle, name, now, now);
  return id;
}

export interface CreatePostOptions {
  topics?: string[];
  coverHue?: number;
}

export function createPost(
  db: Db,
  authorId: string,
  type: PostType,
  title: string,
  content: string,
  options: CreatePostOptions = {},
): string {
  const id = randomUUID();
  const now = new Date().toISOString();
  const topics = options.topics ?? [];
  const coverHue =
    options.coverHue !== undefined && inCoverPalette(options.coverHue) ? options.coverHue : coverHueFor(id);
  db.prepare(
    `INSERT INTO posts (id, author_id, type, title, content, topics, cover_hue, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, authorId, type, title, content, JSON.stringify(topics), coverHue, now, now);
  return id;
}

export function getPostAuthor(db: Db, postId: string): string | null {
  const row = db.prepare('SELECT author_id FROM posts WHERE id = ?').get(postId) as
    | { author_id: string }
    | undefined;
  return row?.author_id ?? null;
}

export function postExists(db: Db, postId: string): boolean {
  return !!db.prepare('SELECT 1 FROM posts WHERE id = ?').get(postId);
}

// Просмотр: одна запись на человека и пост. Реакции просмотры не трогают,
// поэтому лайки и дизлайки больше не накручивают счётчик, как в старом A5NET.
export function recordViews(db: Db, postIds: string[], profileId: string): Record<string, number> {
  const now = new Date().toISOString();
  const insert = db.prepare(
    'INSERT OR IGNORE INTO post_views (post_id, profile_id, created_at) VALUES (?, ?, ?)',
  );
  const count = db.prepare('SELECT COUNT(*) AS n FROM post_views WHERE post_id = ?');
  const views: Record<string, number> = {};
  const seen = new Set<string>();
  const run = db.transaction(() => {
    for (const postId of postIds) {
      if (seen.has(postId)) continue;
      seen.add(postId);
      if (!postExists(db, postId)) continue;
      insert.run(postId, profileId, now);
      views[postId] = (count.get(postId) as { n: number }).n;
    }
  });
  run();
  return views;
}

// Закрепление поста в ленте — действие владельца, не автора.
export function setPinned(db: Db, postId: string, pinned: boolean): boolean {
  const result = db
    .prepare('UPDATE posts SET pinned = ?, updated_at = ? WHERE id = ?')
    .run(pinned ? 1 : 0, new Date().toISOString(), postId);
  return result.changes > 0;
}

export function addComment(db: Db, postId: string, authorId: string, content: string): string {
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO comments (id, post_id, author_id, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(id, postId, authorId, content, now, now);
  return id;
}

// Повторная та же реакция снимает её; другая реакция заменяет предыдущую.
export function toggleReaction(db: Db, postId: string, profileId: string, type: ReactionType): 'added' | 'removed' | 'replaced' {
  const current = db
    .prepare('SELECT type FROM reactions WHERE post_id = ? AND profile_id = ?')
    .get(postId, profileId) as { type: ReactionType } | undefined;
  if (current && current.type === type) {
    db.prepare('DELETE FROM reactions WHERE post_id = ? AND profile_id = ?').run(postId, profileId);
    return 'removed';
  }
  db.prepare(
    'INSERT OR REPLACE INTO reactions (post_id, profile_id, type, created_at) VALUES (?, ?, ?, ?)',
  ).run(postId, profileId, type, new Date().toISOString());
  return current ? 'replaced' : 'added';
}

export interface ListPostsOptions {
  limit?: number;
  authorId?: string;
  sort?: PostSort;
  type?: PostType;
  topic?: string;
}

export function listPosts(db: Db, options: ListPostsOptions = {}): PostView[] {
  const limit = options.limit ?? 50;
  const authorId = options.authorId ?? null;
  const type = options.type ?? null;
  const topic = options.topic ?? null;
  // Закреплённые всегда сверху. «Популярное» — вовлечённость, без просмотров от лайков.
  const order =
    options.sort === 'top'
      ? 'pinned DESC, (human_likes * 3 + human_comments * 2 + views) DESC, created_at DESC'
      : 'pinned DESC, created_at DESC';
  const rows = db
    .prepare(
      `SELECT * FROM (
        SELECT p.id, p.author_id, a.name AS author_name, a.handle AS author_handle, a.kind AS author_kind,
          p.type, p.title, p.content, p.topics, p.cover_hue, p.pinned, p.created_at,
          (SELECT COUNT(*) FROM reactions r WHERE r.post_id = p.id AND r.type = 'like') AS likes,
          (SELECT COUNT(*) FROM reactions r WHERE r.post_id = p.id AND r.type = 'dislike') AS dislikes,
          (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comments,
          (SELECT COUNT(*) FROM post_views v WHERE v.post_id = p.id) AS views,
          (SELECT COUNT(*) FROM reactions r JOIN profiles rp ON rp.id = r.profile_id
            WHERE r.post_id = p.id AND r.type = 'like' AND rp.kind = 'bot') AS bot_likes,
          (SELECT COUNT(*) FROM reactions r JOIN profiles rp ON rp.id = r.profile_id
            WHERE r.post_id = p.id AND r.type = 'dislike' AND rp.kind = 'bot') AS bot_dislikes,
          (SELECT COUNT(*) FROM comments c JOIN profiles cp ON cp.id = c.author_id
            WHERE c.post_id = p.id AND cp.kind = 'bot') AS bot_comments,
          (SELECT COUNT(*) FROM reactions r JOIN profiles rp ON rp.id = r.profile_id
            WHERE r.post_id = p.id AND r.type = 'like' AND rp.kind = 'human') AS human_likes,
          (SELECT COUNT(*) FROM comments c JOIN profiles cp ON cp.id = c.author_id
            WHERE c.post_id = p.id AND cp.kind = 'human') AS human_comments
        FROM posts p JOIN profiles a ON a.id = p.author_id
        WHERE (@authorId IS NULL OR p.author_id = @authorId)
          AND (@type IS NULL OR p.type = @type)
          AND (@topic IS NULL OR EXISTS (SELECT 1 FROM json_each(p.topics) t WHERE t.value = @topic))
      ) ORDER BY ${order} LIMIT @limit`,
    )
    .all({ authorId, type, topic, limit }) as Array<{
    id: string;
    author_id: string;
    author_name: string;
    author_handle: string;
    author_kind: 'human' | 'bot';
    type: PostType;
    title: string;
    content: string;
    topics: string;
    cover_hue: number;
    pinned: number;
    created_at: string;
    likes: number;
    dislikes: number;
    comments: number;
    views: number;
    bot_likes: number;
    bot_dislikes: number;
    bot_comments: number;
    human_likes: number;
    human_comments: number;
  }>;
  return rows.map((r) => ({
    id: r.id,
    authorId: r.author_id,
    authorName: r.author_name,
    authorHandle: r.author_handle,
    authorKind: r.author_kind,
    type: r.type,
    title: r.title,
    content: r.content,
    topics: parseTopics(r.topics),
    // Старые посты без обложки получают оттенок из того же диапазона, а не красный ноль.
    coverHue: inCoverPalette(r.cover_hue) ? r.cover_hue : coverHueFor(r.id),
    pinned: r.pinned === 1,
    views: r.views,
    likes: r.likes,
    dislikes: r.dislikes,
    comments: r.comments,
    botLikes: r.bot_likes,
    botDislikes: r.bot_dislikes,
    botComments: r.bot_comments,
    createdAt: r.created_at,
  }));
}

export interface CommentView {
  id: string;
  authorId: string;
  authorName: string;
  authorKind: 'human' | 'bot';
  content: string;
  createdAt: string;
}

export function listComments(db: Db, postId: string, limit = 200): CommentView[] {
  const rows = db
    .prepare(
      `SELECT c.id, c.author_id, p.name AS author_name, p.kind AS author_kind, c.content, c.created_at
       FROM comments c JOIN profiles p ON p.id = c.author_id
       WHERE c.post_id = ? ORDER BY c.created_at ASC LIMIT ?`,
    )
    .all(postId, limit) as Array<{
    id: string;
    author_id: string;
    author_name: string;
    author_kind: 'human' | 'bot';
    content: string;
    created_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    authorId: r.author_id,
    authorName: r.author_name,
    authorKind: r.author_kind,
    content: r.content,
    createdAt: r.created_at,
  }));
}

export interface ProfileView {
  id: string;
  handle: string;
  name: string;
  kind: 'human' | 'bot';
  role: 'owner' | 'admin' | 'member';
}

export function getProfile(db: Db, profileId: string): ProfileView | null {
  const row = db
    .prepare('SELECT id, handle, name, kind, role FROM profiles WHERE id = ?')
    .get(profileId) as ProfileView | undefined;
  return row ?? null;
}

export function getProfileByHandle(db: Db, handle: string): ProfileView | null {
  const row = db
    .prepare('SELECT id, handle, name, kind, role FROM profiles WHERE handle = ?')
    .get(handle) as ProfileView | undefined;
  return row ?? null;
}

// Карточка профиля: то, что видно на странице человека. Счётчики считаются по базе,
// а не хранятся в профиле, чтобы не разъезжаться с реальными подписками.
export interface ProfileCardView extends ProfileView {
  bio: string;
  city: string;
  avatarUrl: string;
  postsCount: number;
  followersCount: number;
  followingCount: number;
  isFollowing: boolean;
  isSelf: boolean;
}

export function getProfileCard(db: Db, handle: string, viewerId: string | null): ProfileCardView | null {
  const row = db
    .prepare(
      `SELECT id, handle, name, kind, role, bio, city, avatar_url,
        (SELECT COUNT(*) FROM posts p WHERE p.author_id = profiles.id) AS posts_count,
        (SELECT COUNT(*) FROM follows f WHERE f.followee_id = profiles.id) AS followers_count,
        (SELECT COUNT(*) FROM follows f WHERE f.follower_id = profiles.id) AS following_count,
        EXISTS (SELECT 1 FROM follows f WHERE f.followee_id = profiles.id AND f.follower_id = @viewerId) AS is_following
       FROM profiles WHERE handle = @handle`,
    )
    .get({ handle, viewerId: viewerId ?? '' }) as
    | {
        id: string;
        handle: string;
        name: string;
        kind: 'human' | 'bot';
        role: 'owner' | 'admin' | 'member';
        bio: string;
        city: string;
        avatar_url: string;
        posts_count: number;
        followers_count: number;
        following_count: number;
        is_following: number;
      }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    handle: row.handle,
    name: row.name,
    kind: row.kind,
    role: row.role,
    bio: row.bio,
    city: row.city,
    avatarUrl: row.avatar_url,
    postsCount: row.posts_count,
    followersCount: row.followers_count,
    followingCount: row.following_count,
    isFollowing: row.is_following === 1,
    isSelf: viewerId === row.id,
  };
}

export type FollowResult = 'ok' | 'self' | 'missing';

// Подписка идемпотентна: повторное нажатие не создаёт дубль и не падает.
export function followUser(db: Db, followerId: string, handle: string): FollowResult {
  const target = getProfileByHandle(db, handle);
  if (!target) return 'missing';
  if (target.id === followerId) return 'self';
  db.prepare(
    'INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)',
  ).run(followerId, target.id, new Date().toISOString());
  return 'ok';
}

export function unfollowUser(db: Db, followerId: string, handle: string): FollowResult {
  const target = getProfileByHandle(db, handle);
  if (!target) return 'missing';
  if (target.id === followerId) return 'self';
  db.prepare('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?').run(followerId, target.id);
  return 'ok';
}

export interface ProfilePatch {
  name?: string;
  bio?: string;
  city?: string;
}

// Правка своего профиля: только эти поля, остальное меняется отдельными сценариями.
export function updateProfile(db: Db, profileId: string, patch: ProfilePatch): boolean {
  const fields: string[] = [];
  const values: unknown[] = [];
  if (patch.name !== undefined) {
    fields.push('name = ?');
    values.push(patch.name);
  }
  if (patch.bio !== undefined) {
    fields.push('bio = ?');
    values.push(patch.bio);
  }
  if (patch.city !== undefined) {
    fields.push('city = ?');
    values.push(patch.city);
  }
  if (!fields.length) return false;
  values.push(new Date().toISOString(), profileId);
  const result = db
    .prepare(`UPDATE profiles SET ${fields.join(', ')}, updated_at = ? WHERE id = ?`)
    .run(...values);
  return result.changes > 0;
}

export function hasOwner(db: Db): boolean {
  return !!db.prepare("SELECT 1 FROM profiles WHERE role = 'owner'").get();
}

export function getRole(db: Db, profileId: string): string | null {
  const row = db.prepare('SELECT role FROM profiles WHERE id = ?').get(profileId) as { role: string } | undefined;
  return row?.role ?? null;
}

// Назначить роль по нику. Используется консольной командой, не через API.
export function setRoleByHandle(db: Db, handle: string, role: 'owner' | 'admin' | 'member'): boolean {
  const result = db
    .prepare('UPDATE profiles SET role = ?, updated_at = ? WHERE handle = ?')
    .run(role, new Date().toISOString(), handle);
  return result.changes > 0;
}

export function siteStats(db: Db) {
  const count = (table: string) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  return {
    profiles: count('profiles'),
    posts: count('posts'),
    comments: count('comments'),
    invites: count('invites'),
  };
}
