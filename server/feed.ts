import { randomUUID } from 'node:crypto';
import type { Db } from './db';

export type PostType = 'text' | 'video' | 'audio' | 'photo' | 'collab';
export type ReactionType = 'like' | 'dislike';

export interface PostView {
  id: string;
  authorId: string;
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
      `SELECT p.id, p.author_id, p.type, p.title, p.content, p.created_at,
        (SELECT COUNT(*) FROM reactions r WHERE r.post_id = p.id AND r.type = 'like') AS likes,
        (SELECT COUNT(*) FROM reactions r WHERE r.post_id = p.id AND r.type = 'dislike') AS dislikes,
        (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comments
       FROM posts p ORDER BY p.created_at DESC LIMIT ?`,
    )
    .all(limit) as Array<{
    id: string;
    author_id: string;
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
    type: r.type,
    title: r.title,
    content: r.content,
    likes: r.likes,
    dislikes: r.dislikes,
    comments: r.comments,
    createdAt: r.created_at,
  }));
}
