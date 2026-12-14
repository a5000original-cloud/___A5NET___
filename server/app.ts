import express from 'express';
import type { Db } from './db';
import { consumeInvite, createInviteCode, ensureInvite } from './invites';
import { signToken, verifyToken } from './auth';
import {
  botReply,
  createBot,
  getBot,
  listBots,
  normalizeBotHandle,
} from './bots';
import { ensureBotFleet, ensureBotShare, fleetStats, runBotsForPost } from './bot-fleet';
import { getMiniApp, listMiniApps } from './apps';
import { themeForDate } from './theme';
import {
  ITEM_TYPES,
  RARITIES,
  awardItem,
  createItem,
  findProfileIdByHandle,
  itemExists,
  listActiveAwards,
  listItems,
  type ItemType,
  type Rarity,
} from './premium';
import {
  addComment,
  followUser,
  getPostAuthor,
  getProfile,
  getProfileCard,
  hasOwner,
  getProfileByHandle,
  getRole,
  listComments,
  siteStats,
  createPost,
  createProfile,
  listPosts,
  normalizeHandle,
  normalizeTopics,
  postExists,
  recordViews,
  setPinned,
  setRoleByHandle,
  toggleReaction,
  unfollowUser,
  updateProfile,
  type PostSort,
  type PostType,
  type ReactionType,
} from './feed';

const POST_TYPES: PostType[] = ['text', 'video', 'audio', 'photo', 'collab'];

export interface AppOptions {
  // Первый запуск на чистом сервере: инвайт и владелец задаются окружением.
  bootstrapInvite?: string;
  ownerHandle?: string;
}

export function createApp(db: Db, secret: string, options: AppOptions = {}) {
  if (options.bootstrapInvite) ensureInvite(db, options.bootstrapInvite, 5);
  const app = express();
  app.use(express.json({ limit: '32kb' }));

  function currentProfileId(req: express.Request): string | null {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    return token ? verifyToken(token, secret) : null;
  }

  function requireOwner(req: express.Request, res: express.Response): string | null {
    const profileId = currentProfileId(req);
    if (!profileId) {
      res.status(401).json({ error: 'Нужен вход.' });
      return null;
    }
    if (getRole(db, profileId) !== 'owner') {
      res.status(403).json({ error: 'Только для владельца.' });
      return null;
    }
    return profileId;
  }

  // Вход по инвайту: создаём профиль и выдаём токен.
  app.post('/api/join', (req, res) => {
    const { code, handle, name } = req.body ?? {};
    if (typeof code !== 'string' || typeof handle !== 'string' || typeof name !== 'string') {
      return res.status(400).json({ error: 'Нужны code, handle и name.' });
    }
    const normalized = normalizeHandle(handle);
    if (!normalized) return res.status(400).json({ error: 'Ник: 3–20 латинских букв, цифр и _.' });
    // Инвайт и профиль в одной транзакции: если ник занят, использование инвайта откатывается.
    const join = db.transaction(() => {
      if (!consumeInvite(db, code)) return null;
      return createProfile(db, normalized, name.trim().slice(0, 60));
    });
    try {
      const profileId = join();
      if (!profileId) return res.status(403).json({ error: 'Код недействителен.' });
      // Владелец из окружения становится владельцем при первом входе.
      if (options.ownerHandle && normalized === options.ownerHandle && !hasOwner(db)) {
        setRoleByHandle(db, normalized, 'owner');
      }
      return res.status(201).json({ profileId, token: signToken(profileId, secret) });
    } catch {
      return res.status(409).json({ error: 'Ник уже занят.' });
    }
  });

  // Кто вошёл: роль нужна интерфейсу, чтобы показывать пульт только владельцу.
  app.get('/api/me', (req, res) => {
    const profileId = currentProfileId(req);
    if (!profileId) return res.status(401).json({ error: 'Нужен вход.' });
    const profile = getProfile(db, profileId);
    if (!profile) return res.status(401).json({ error: 'Профиль не найден.' });
    return res.json({ profile });
  });

  // Правка своего профиля: имя, био и город. Остальные поля меняются другими сценариями.
  app.patch('/api/me', (req, res) => {
    const profileId = currentProfileId(req);
    if (!profileId) return res.status(401).json({ error: 'Нужен вход.' });
    const body = req.body ?? {};
    const patch: { name?: string; bio?: string; city?: string } = {};
    if (body.name !== undefined) {
      if (typeof body.name !== 'string') return res.status(400).json({ error: 'Имя должно быть текстом.' });
      const name = body.name.trim();
      if (name.length < 1 || name.length > 60) return res.status(400).json({ error: 'Имя: от 1 до 60 символов.' });
      patch.name = name;
    }
    if (body.bio !== undefined) {
      if (typeof body.bio !== 'string') return res.status(400).json({ error: 'Био должно быть текстом.' });
      const bio = body.bio.trim();
      if (bio.length > 300) return res.status(400).json({ error: 'Био: до 300 символов.' });
      patch.bio = bio;
    }
    if (body.city !== undefined) {
      if (typeof body.city !== 'string') return res.status(400).json({ error: 'Город должен быть текстом.' });
      const city = body.city.trim();
      if (city.length > 60) return res.status(400).json({ error: 'Город: до 60 символов.' });
      patch.city = city;
    }
    if (!Object.keys(patch).length) return res.status(400).json({ error: 'Нечего менять.' });
    updateProfile(db, profileId, patch);
    const me = getProfile(db, profileId);
    const profile = me ? getProfileCard(db, me.handle, profileId) : null;
    return res.json({ profile });
  });

  // Страница профиля: карточка и посты автора. Видна только вошедшим.
  app.get('/api/profiles/:handle', (req, res) => {
    const viewerId = currentProfileId(req);
    if (!viewerId) return res.status(401).json({ error: 'Нужен вход.' });
    const handle = req.params.handle.trim().toLowerCase();
    const profile = getProfileCard(db, handle, viewerId);
    if (!profile) return res.status(404).json({ error: 'Профиль не найден.' });
    return res.json({ profile, posts: listPosts(db, { authorId: profile.id, limit: 30 }) });
  });

  // Подписка идемпотентна: повторное нажатие ничего не ломает.
  app.post('/api/profiles/:handle/follow', (req, res) => {
    const viewerId = currentProfileId(req);
    if (!viewerId) return res.status(401).json({ error: 'Нужен вход.' });
    const result = followUser(db, viewerId, req.params.handle.trim().toLowerCase());
    if (result === 'missing') return res.status(404).json({ error: 'Профиль не найден.' });
    if (result === 'self') return res.status(400).json({ error: 'На себя подписаться нельзя.' });
    return res.json({ following: true });
  });

  app.delete('/api/profiles/:handle/follow', (req, res) => {
    const viewerId = currentProfileId(req);
    if (!viewerId) return res.status(401).json({ error: 'Нужен вход.' });
    const result = unfollowUser(db, viewerId, req.params.handle.trim().toLowerCase());
    if (result === 'missing') return res.status(404).json({ error: 'Профиль не найден.' });
    if (result === 'self') return res.status(400).json({ error: 'Отписаться от себя нельзя.' });
    return res.json({ following: false });
  });

  // Лента: сортировка, фильтр по типу и теме. Закреплённые посты всегда сверху.
  app.get('/api/posts', (req, res) => {
    const sort: PostSort = req.query.sort === 'top' ? 'top' : 'new';
    const type = typeof req.query.type === 'string' && req.query.type ? req.query.type : undefined;
    if (type && !POST_TYPES.includes(type as PostType)) {
      return res.status(400).json({ error: 'Неизвестный тип поста.' });
    }
    const topic =
      typeof req.query.topic === 'string' ? req.query.topic.trim().toLowerCase().replace(/^#+/, '') : '';
    return res.json({ posts: listPosts(db, { sort, type: type as PostType | undefined, topic: topic || undefined }) });
  });

  app.post('/api/posts', (req, res) => {
    const profileId = currentProfileId(req);
    if (!profileId) return res.status(401).json({ error: 'Нужен вход.' });
    const { type, title, content, topics } = req.body ?? {};
    if (!POST_TYPES.includes(type)) return res.status(400).json({ error: 'Неизвестный тип поста.' });
    if (typeof content !== 'string' || content.trim().length === 0 || content.length > 5000) {
      return res.status(400).json({ error: 'Текст: от 1 до 5000 символов.' });
    }
    const normalizedTopics = normalizeTopics(topics);
    if (normalizedTopics === null) {
      return res.status(400).json({ error: 'Темы: до трёх меток по 2–20 символов, буквы, цифры, _ и -.' });
    }
    const id = createPost(db, profileId, type, typeof title === 'string' ? title.slice(0, 120) : '', content.trim(), {
      topics: normalizedTopics,
    });
    // Посты людей получают реакцию ИИ-жителей сразу. Они помечены «ИИ»,
    // а в ленте их голоса показаны отдельно от человеческих.
    if (getProfile(db, profileId)?.kind === 'human') runBotsForPost(db, id);
    return res.status(201).json({ id });
  });

  // Просмотры отмечаются пачкой после показа ленты. Повтор не добавляет просмотр,
  // а реакции к просмотрам не относятся — счётчик нельзя накрутить лайками.
  app.post('/api/posts/views', (req, res) => {
    const profileId = currentProfileId(req);
    if (!profileId) return res.status(401).json({ error: 'Нужен вход.' });
    const { ids } = req.body ?? {};
    if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) {
      return res.status(400).json({ error: 'Нужен список id постов.' });
    }
    if (ids.length > 50) return res.status(400).json({ error: 'Не больше 50 постов за раз.' });
    return res.json({ views: recordViews(db, ids as string[], profileId) });
  });

  app.post('/api/posts/:id/comments', (req, res) => {
    const profileId = currentProfileId(req);
    if (!profileId) return res.status(401).json({ error: 'Нужен вход.' });
    if (!postExists(db, req.params.id)) return res.status(404).json({ error: 'Пост не найден.' });
    const { content } = req.body ?? {};
    if (typeof content !== 'string' || content.trim().length === 0 || content.length > 1000) {
      return res.status(400).json({ error: 'Комментарий: от 1 до 1000 символов.' });
    }
    const id = addComment(db, req.params.id, profileId, content.trim());
    // Бот отвечает на прямой вопрос и всегда говорит, что он ИИ.
    const authorId = getPostAuthor(db, req.params.id);
    const bot = authorId ? getBot(db, authorId) : null;
    const reply = bot && bot.id !== profileId ? botReply(bot, content.trim()) : null;
    const botReplyId = reply ? addComment(db, req.params.id, bot!.id, reply) : null;
    return res.status(201).json({ id, botReplyId });
  });

  app.post('/api/posts/:id/reactions', (req, res) => {
    const profileId = currentProfileId(req);
    if (!profileId) return res.status(401).json({ error: 'Нужен вход.' });
    if (!postExists(db, req.params.id)) return res.status(404).json({ error: 'Пост не найден.' });
    const type = req.body?.type as ReactionType;
    if (type !== 'like' && type !== 'dislike') return res.status(400).json({ error: 'Реакция: like или dislike.' });
    const result = toggleReaction(db, req.params.id, profileId, type);
    return res.json({ result });
  });

  app.get('/api/posts/:id/comments', (req, res) => {
    if (!postExists(db, req.params.id)) return res.status(404).json({ error: 'Пост не найден.' });
    return res.json({ comments: listComments(db, req.params.id) });
  });

  app.post('/api/control/invites', (req, res) => {
    if (!requireOwner(req, res)) return;
    const maxUses = Number(req.body?.maxUses ?? 1);
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 50) {
      return res.status(400).json({ error: 'Лимит использований: от 1 до 50.' });
    }
    // Код показывается только в этом ответе: в базе хранится только хэш.
    return res.status(201).json({ code: createInviteCode(db, maxUses), maxUses });
  });

  // Закрепление поста в ленте — только владелец.
  app.post('/api/control/posts/:id/pin', (req, res) => {
    if (!requireOwner(req, res)) return;
    if (!setPinned(db, req.params.id, true)) return res.status(404).json({ error: 'Пост не найден.' });
    return res.json({ pinned: true });
  });

  app.delete('/api/control/posts/:id/pin', (req, res) => {
    if (!requireOwner(req, res)) return;
    if (!setPinned(db, req.params.id, false)) return res.status(404).json({ error: 'Пост не найден.' });
    return res.json({ pinned: false });
  });

  app.get('/api/control/stats', (req, res) => {
    if (!requireOwner(req, res)) return;
    return res.json({ stats: siteStats(db) });
  });

  // Создание ИИ-аккаунта — только владелец. Метка «ИИ» ставится автоматически.
  app.post('/api/control/bots', (req, res) => {
    if (!requireOwner(req, res)) return;
    const { handle, name, voiceTone, interests } = req.body ?? {};
    if (typeof handle !== 'string') return res.status(400).json({ error: 'Нужен ник.' });
    const normalized = normalizeBotHandle(handle);
    if (!normalized) return res.status(400).json({ error: 'Ник: 3–20 латинских букв, цифр и _.' });
    if (typeof name !== 'string' || name.trim().length === 0 || name.length > 60) {
      return res.status(400).json({ error: 'Имя: от 1 до 60 символов.' });
    }
    const tone = typeof voiceTone === 'string' ? voiceTone.slice(0, 40) : '';
    const list = Array.isArray(interests)
      ? interests.filter((i): i is string => typeof i === 'string').slice(0, 5).map((i) => i.slice(0, 40))
      : [];
    try {
      const id = createBot(db, normalized, name.trim(), tone, list);
      return res.status(201).json({ id });
    } catch {
      return res.status(409).json({ error: 'Ник уже занят.' });
    }
  });

  // ИИ-жители: список и доля в сети. Только владелец.
  app.get('/api/control/bots', (req, res) => {
    if (!requireOwner(req, res)) return;
    return res.json({ bots: listBots(db), stats: fleetStats(db) });
  });

  // Довести число ИИ-аккаунтов до цели (по умолчанию 90%). Боты остаются помеченными.
  app.post('/api/control/bots/fleet', (req, res) => {
    if (!requireOwner(req, res)) return;
    const raw = req.body?.count;
    if (raw !== undefined) {
      const count = Number(raw);
      if (!Number.isInteger(count) || count < 1 || count > 200) {
        return res.status(400).json({ error: 'Сколько ботов: от 1 до 200.' });
      }
      return res.status(201).json(ensureBotFleet(db, count));
    }
    return res.status(201).json(ensureBotShare(db));
  });

  // Ручной прогон ботов по конкретному посту: нужен, если пост старше самой сети ботов.
  app.post('/api/control/posts/:id/bots', (req, res) => {
    if (!requireOwner(req, res)) return;
    if (!postExists(db, req.params.id)) return res.status(404).json({ error: 'Пост не найден.' });
    return res.json(runBotsForPost(db, req.params.id));
  });

  // Оформление по сезону и праздникам. Открыто без входа: экран входа тоже тематический.
  app.get('/api/theme', (_req, res) => {
    return res.json({ theme: themeForDate(new Date()) });
  });

  // Мини-приложения: каталог и одно приложение. Видно только вошедшим.
  app.get('/api/apps', (req, res) => {
    if (!currentProfileId(req)) return res.status(401).json({ error: 'Нужен вход.' });
    return res.json({ apps: listMiniApps() });
  });

  app.get('/api/apps/:slug', (req, res) => {
    if (!currentProfileId(req)) return res.status(401).json({ error: 'Нужен вход.' });
    const app = getMiniApp(req.params.slug);
    if (!app) return res.status(404).json({ error: 'Приложение не найдено.' });
    return res.json({ app });
  });

  // Каталог премиум-предметов: виден вошедшим.
  app.get('/api/premium/items', (req, res) => {
    if (!currentProfileId(req)) return res.status(401).json({ error: 'Нужен вход.' });
    return res.json({ items: listItems(db) });
  });

  // Создание предмета — только владелец.
  app.post('/api/control/premium/items', (req, res) => {
    if (!requireOwner(req, res)) return;
    const { name, type, rarity, description } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length === 0 || name.length > 80) {
      return res.status(400).json({ error: 'Название: от 1 до 80 символов.' });
    }
    if (!ITEM_TYPES.includes(type)) return res.status(400).json({ error: 'Неизвестный тип предмета.' });
    if (!RARITIES.includes(rarity)) return res.status(400).json({ error: 'Неизвестная редкость.' });
    const id = createItem(
      db,
      name.trim(),
      type as ItemType,
      rarity as Rarity,
      typeof description === 'string' ? description.slice(0, 300) : '',
    );
    return res.status(201).json({ id });
  });

  // Выдача предмета участнику по нику — только владелец.
  app.post('/api/control/premium/awards', (req, res) => {
    if (!requireOwner(req, res)) return;
    const { handle, itemId } = req.body ?? {};
    if (typeof handle !== 'string' || typeof itemId !== 'string') {
      return res.status(400).json({ error: 'Нужны handle и itemId.' });
    }
    const profileId = findProfileIdByHandle(db, handle.trim().toLowerCase());
    if (!profileId) return res.status(404).json({ error: 'Профиль не найден.' });
    if (!itemExists(db, itemId)) return res.status(404).json({ error: 'Предмет не найден.' });
    awardItem(db, profileId, itemId);
    return res.status(201).json({ ok: true });
  });

  // Галерея профиля: активные премиум-предметы участника.
  app.get('/api/profiles/:handle/premium', (req, res) => {
    const handle = req.params.handle.trim().toLowerCase();
    const profile = getProfileByHandle(db, handle);
    if (!profile) return res.status(404).json({ error: 'Профиль не найден.' });
    return res.json({ profile, items: listActiveAwards(db, profile.id) });
  });

  return app;
}
