const TOKEN_KEY = 'a5net.token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function saveToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `Ошибка ${res.status}`);
  return json as T;
}

export interface Profile {
  id: string;
  handle: string;
  name: string;
  kind: 'human' | 'bot';
  role: 'owner' | 'admin' | 'member';
}

export interface SiteStats {
  profiles: number;
  posts: number;
  comments: number;
  invites: number;
}

// Текущий профиль: роль нужна, чтобы показывать пульт только владельцу.
export async function loadMe(): Promise<Profile> {
  const res = await api<{ profile: Profile }>('GET', '/api/me');
  return res.profile;
}

export interface Post {
  id: string;
  authorId: string;
  authorName: string;
  authorKind: 'human' | 'bot';
  type: string;
  title: string;
  content: string;
  likes: number;
  dislikes: number;
  comments: number;
  createdAt: string;
}

export interface Comment {
  id: string;
  authorId: string;
  authorName: string;
  authorKind: 'human' | 'bot';
  content: string;
  createdAt: string;
}

export interface PremiumItem {
  id: string;
  name: string;
  type: string;
  rarity: string;
  description: string;
}
