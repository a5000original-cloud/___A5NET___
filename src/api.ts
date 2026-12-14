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

// Карточка профиля на странице человека: счётчики и признак подписки.
export interface ProfileCard extends Profile {
  bio: string;
  city: string;
  avatarUrl: string;
  postsCount: number;
  followersCount: number;
  followingCount: number;
  isFollowing: boolean;
  isSelf: boolean;
}

export interface FleetStats {
  humans: number;
  bots: number;
  botShare: number;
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
  authorHandle: string;
  authorKind: 'human' | 'bot';
  type: string;
  title: string;
  content: string;
  topics: string[];
  coverHue: number;
  pinned: boolean;
  views: number;
  likes: number;
  dislikes: number;
  comments: number;
  botLikes: number;
  botDislikes: number;
  botComments: number;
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

// Страница профиля вместе с постами автора.
export async function loadProfile(handle: string): Promise<{ profile: ProfileCard; posts: Post[] }> {
  return api<{ profile: ProfileCard; posts: Post[] }>('GET', `/api/profiles/${encodeURIComponent(handle)}`);
}

// Подписка и отписка: сервер идемпотентен, повторное нажатие безопасно.
export async function setFollow(handle: string, follow: boolean): Promise<void> {
  const path = `/api/profiles/${encodeURIComponent(handle)}/follow`;
  await api(follow ? 'POST' : 'DELETE', path);
}

export interface MiniApp {
  slug: string;
  title: string;
  subtitle: string;
  kind: 'internal' | 'external';
  glyph: string;
  accent: number;
  url?: string;
}

// Каталог мини-приложений доступен только вошедшим.
export async function loadApps(): Promise<MiniApp[]> {
  const res = await api<{ apps: MiniApp[] }>('GET', '/api/apps');
  return res.apps;
}

export async function loadApp(slug: string): Promise<MiniApp> {
  const res = await api<{ app: MiniApp }>('GET', `/api/apps/${encodeURIComponent(slug)}`);
  return res.app;
}

export interface ThemeInfo {
  key: string;
  label: string;
  kind: 'season' | 'holiday';
  season: 'winter' | 'spring' | 'summer' | 'autumn';
  daysLeft: number | null;
}

// Текущее оформление считает сервер: часы устройства могут врать.
export async function loadTheme(): Promise<ThemeInfo> {
  const res = await api<{ theme: ThemeInfo }>('GET', '/api/theme');
  return res.theme;
}
