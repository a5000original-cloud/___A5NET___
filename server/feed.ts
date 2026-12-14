import { randomUUID } from 'node:crypto';
import type { Db } from './db';

export type PostType = 'text' | 'video' | 'audio' | 'photo' | 'collab';
export type ReactionType = 'like' | 'dislike';

export interface PostView {
  id: string;
  authorId: string;
  authorName: string;
  authorKind: 'human' | 'bot';
  type: PostType;
  title: string;
  content: string;
  likes: number;
  dislikes: number;
  comments: number;
  createdAt: string;
}

const HANDLE_RE = /^[a-z0-9_]{3,20}$/;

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

export function createPost(db: Db, authorId: string, type: PostType, title: string, content: string): string {
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO posts (id, author_id, type, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(id, authorId, type, title, content, now, now);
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

export function listPosts(db: Db, limit = 50): PostView[] {
  const rows = db
    .prepare(
      `SELECT p.id, p.author_id, a.name AS author_name, a.kind AS author_kind, p.type, p.title, p.content, p.created_at,
        (SELECT COUNT(*) FROM reactions r WHERE r.post_id = p.id AND r.type = 'like') AS likes,
        (SELECT COUNT(*) FROM reactions r WHERE r.post_id = p.id AND r.type = 'dislike') AS dislikes,
        (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comments
       FROM posts p JOIN profiles a ON a.id = p.author_id
       ORDER BY p.created_at DESC LIMIT ?`,
    )
    .all(limit) as Array<{
    id: string;
    author_id: string;
    author_name: string;
    author_kind: 'human' | 'bot';
    type: PostType;
    title: string;
    content: string;
    created_at: string;
    likes: number;
    dislikes: number;
    comments: number;
  }>;
  return rows.map((r) => ({
    id: r.id,
    authorId: r.author_id,
    authorName: r.author_name,
    authorKind: r.author_kind,
    type: r.type,
    title: r.title,
    content: r.content,
    likes: r.likes,
    dislikes: r.dislikes,
    comments: r.comments,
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
