import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { openDb, type Db } from './db';
import { createInvite } from './invites';
import { createApp } from './app';
import { setRoleByHandle } from './feed';
import { signToken } from './auth';

const SECRET = 'test-secret';

type Call = (method: string, path: string, body?: unknown, token?: string) => Promise<{ status: number; json: any }>;

// Поднимает сервер на свободном порту и гарантированно его закрывает.
async function withServer(
  run: (call: Call, db: Db) => Promise<void>,
  options?: { bootstrapInvite?: string; ownerHandle?: string },
) {
  const db = openDb();
  createInvite(db, 'WELCOME-1', 2);
  const server = createApp(db, SECRET, options).listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call: Call = async (method, path, body, token) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Connection: 'close',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: await res.json() };
  };
  try {
    await run(call, db);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  }
}

test('вход по инвайту выдаёт токен, неверный код отклоняется', () =>
  withServer(async (call) => {
    const bad = await call('POST', '/api/join', { code: 'NOPE', handle: 'anna', name: 'Анна' });
    assert.equal(bad.status, 403);
    const ok = await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'Anna', name: 'Анна' });
    assert.equal(ok.status, 201);
    assert.ok(ok.json.token);
  }));

test('ник уникален, код срабатывает ограниченное число раз', () =>
  withServer(async (call) => {
    assert.equal((await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'boris', name: 'Б' })).status, 201);
    assert.equal((await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'boris', name: 'Б2' })).status, 409);
    assert.equal((await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'gleb', name: 'Г' })).status, 201);
    assert.equal((await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'third', name: 'Т' })).status, 403);
  }));

test('создание поста, комментария и реакции требует входа', () =>
  withServer(async (call) => {
    const { token } = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'dina', name: 'Дина' })).json;
    assert.equal((await call('POST', '/api/posts', { type: 'text', content: 'привет' })).status, 401);
    const post = await call('POST', '/api/posts', { type: 'text', title: 'Тест', content: 'привет' }, token);
    assert.equal(post.status, 201);
    const postId = post.json.id;
    assert.equal((await call('POST', `/api/posts/${postId}/comments`, { content: 'ок' })).status, 401);
    assert.equal((await call('POST', `/api/posts/${postId}/comments`, { content: 'ок' }, token)).status, 201);
    assert.equal((await call('POST', `/api/posts/${postId}/reactions`, { type: 'like' }, token)).json.result, 'added');
  }));

test('лайк снимается повторным нажатием, лента считает реакции и комментарии', () =>
  withServer(async (call) => {
    const { token } = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'egor', name: 'Егор' })).json;
    const postId = (await call('POST', '/api/posts', { type: 'text', content: 'пост' }, token)).json.id;
    await call('POST', `/api/posts/${postId}/comments`, { content: 'первый' }, token);
    await call('POST', `/api/posts/${postId}/reactions`, { type: 'like' }, token);
    assert.equal((await call('POST', `/api/posts/${postId}/reactions`, { type: 'like' }, token)).json.result, 'removed');
    await call('POST', `/api/posts/${postId}/reactions`, { type: 'dislike' }, token);
    const feed = (await call('GET', '/api/posts')).json.posts;
    assert.equal(feed.length, 1);
    assert.equal(feed[0].likes, 0);
    assert.equal(feed[0].dislikes, 1);
    assert.equal(feed[0].comments, 1);
  }));

test('комментарии выводятся с именем автора', () =>
  withServer(async (call) => {
    const { token } = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'fedor', name: 'Фёдор' })).json;
    const postId = (await call('POST', '/api/posts', { type: 'text', content: 'пост' }, token)).json.id;
    await call('POST', `/api/posts/${postId}/comments`, { content: 'привет' }, token);
    const comments = (await call('GET', `/api/posts/${postId}/comments`)).json.comments;
    assert.equal(comments.length, 1);
    assert.equal(comments[0].authorName, 'Фёдор');
    assert.equal(comments[0].content, 'привет');
  }));

test('инвайты создаёт только владелец, созданный код работает', () =>
  withServer(async (call, db) => {
    const member = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'hugo', name: 'Уго' })).json.token;
    assert.equal((await call('POST', '/api/control/invites', { maxUses: 1 })).status, 401);
    assert.equal((await call('POST', '/api/control/invites', { maxUses: 1 }, member)).status, 403);
    const owner = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'owner1', name: 'Владелец' })).json.token;
    assert.equal((await call('POST', '/api/control/invites', { maxUses: 1 }, owner)).status, 403);
    setRoleByHandle(db, 'owner1', 'owner');
    const made = await call('POST', '/api/control/invites', { maxUses: 1 }, owner);
    assert.equal(made.status, 201);
    assert.ok(made.json.code.length > 10);
    const joined = await call('POST', '/api/join', { code: made.json.code, handle: 'newbie', name: 'Новичок' });
    assert.equal(joined.status, 201);
    assert.equal((await call('GET', '/api/control/stats', undefined, member)).status, 403);
    assert.equal((await call('GET', '/api/control/stats', undefined, owner)).json.stats.profiles, 3);
  }));

test('подделанный токен не даёт доступ', () =>
  withServer(async (call) => {
    assert.equal((await call('POST', '/api/posts', { type: 'text', content: 'x' }, 'some-id.deadbeef')).status, 401);
  }));

test('текущий профиль отдаёт роль, без входа — ошибка', () =>
  withServer(async (call, db) => {
    assert.equal((await call('GET', '/api/me')).status, 401);
    const token = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'olga', name: 'Ольга' })).json.token;
    const me = await call('GET', '/api/me', undefined, token);
    assert.equal(me.status, 200);
    assert.equal(me.json.profile.handle, 'olga');
    assert.equal(me.json.profile.role, 'member');
    assert.equal(me.json.profile.kind, 'human');
    setRoleByHandle(db, 'olga', 'owner');
    assert.equal((await call('GET', '/api/me', undefined, token)).json.profile.role, 'owner');
  }));

test('премиум-предметы: создаёт и выдаёт только владелец, галерея показывает награду', () =>
  withServer(async (call, db) => {
    const member = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'pavel', name: 'Павел' })).json.token;
    const owner = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'boss', name: 'Владелец' })).json.token;
    setRoleByHandle(db, 'boss', 'owner');

    assert.equal((await call('POST', '/api/control/premium/items', { name: 'Печать', type: 'seal', rarity: 'rare' })).status, 401);
    assert.equal((await call('POST', '/api/control/premium/items', { name: 'Печать', type: 'seal', rarity: 'rare' }, member)).status, 403);
    assert.equal((await call('POST', '/api/control/premium/items', { name: 'Печать', type: 'bad', rarity: 'rare' }, owner)).status, 400);
    assert.equal((await call('POST', '/api/control/premium/items', { name: 'Печать', type: 'seal', rarity: 'nope' }, owner)).status, 400);

    const item = await call('POST', '/api/control/premium/items', { name: 'Печать', type: 'seal', rarity: 'legendary', description: 'За вклад' }, owner);
    assert.equal(item.status, 201);
    const itemId = item.json.id;

    assert.equal((await call('GET', '/api/premium/items', undefined, member)).json.items.length, 1);
    assert.equal((await call('POST', '/api/control/premium/awards', { handle: 'nobody', itemId }, owner)).status, 404);
    assert.equal((await call('POST', '/api/control/premium/awards', { handle: 'pavel', itemId: 'missing' }, owner)).status, 404);
    assert.equal((await call('POST', '/api/control/premium/awards', { handle: 'pavel', itemId }, member)).status, 403);
    assert.equal((await call('POST', '/api/control/premium/awards', { handle: 'pavel', itemId }, owner)).status, 201);

    const gallery = await call('GET', '/api/profiles/pavel/premium');
    assert.equal(gallery.status, 200);
    assert.equal(gallery.json.profile.handle, 'pavel');
    assert.equal(gallery.json.items.length, 1);
    assert.equal(gallery.json.items[0].name, 'Печать');
    assert.equal(gallery.json.items[0].rarity, 'legendary');

    // Повторная выдача не дублирует предмет.
    await call('POST', '/api/control/premium/awards', { handle: 'pavel', itemId }, owner);
    assert.equal((await call('GET', '/api/profiles/pavel/premium')).json.items.length, 1);
    assert.equal((await call('GET', '/api/profiles/ghost/premium')).status, 404);
  }));

test('бота создаёт только владелец, профиль помечен как ИИ', () =>
  withServer(async (call, db) => {
    const member = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'rita', name: 'Рита' })).json.token;
    const owner = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'chief', name: 'Владелец' })).json.token;
    setRoleByHandle(db, 'chief', 'owner');

    assert.equal((await call('POST', '/api/control/bots', { handle: 'helper', name: 'Помощник' })).status, 401);
    assert.equal((await call('POST', '/api/control/bots', { handle: 'helper', name: 'Помощник' }, member)).status, 403);
    assert.equal((await call('POST', '/api/control/bots', { handle: 'x', name: 'Слишком короткий' }, owner)).status, 400);

    const made = await call('POST', '/api/control/bots', { handle: 'helper', name: 'Помощник', voiceTone: 'dry' }, owner);
    assert.equal(made.status, 201);
    assert.equal((await call('POST', '/api/control/bots', { handle: 'helper', name: 'Другой' }, owner)).status, 409);

    const row = db.prepare("SELECT kind, bio FROM profiles WHERE handle = 'helper'").get() as { kind: string; bio: string };
    assert.equal(row.kind, 'bot');
    assert.ok(row.bio.includes('ИИ'));
  }));

test('бот отвечает на прямой вопрос и честно говорит, что он ИИ', () =>
  withServer(async (call, db) => {
    const human = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'sasha', name: 'Саша' })).json.token;
    const owner = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'boss2', name: 'Владелец' })).json.token;
    setRoleByHandle(db, 'boss2', 'owner');
    await call('POST', '/api/control/bots', { handle: 'guide', name: 'Гид', voiceTone: 'warm' }, owner);
    const botId = (db.prepare("SELECT id FROM profiles WHERE handle = 'guide'").get() as { id: string }).id;
    const botToken = signToken(botId, SECRET);
    const post = await call('POST', '/api/posts', { type: 'text', content: 'Заметка от ИИ' }, botToken);
    assert.equal(post.status, 201);

    // Обычный комментарий — бот молчит.
    const plain = await call('POST', `/api/posts/${post.json.id}/comments`, { content: 'интересно' }, human);
    assert.equal(plain.json.botReplyId, null);

    // Прямой вопрос — бот отвечает и признаётся, что он ИИ.
    const asked = await call('POST', `/api/posts/${post.json.id}/comments`, { content: 'Ты человек?' }, human);
    assert.ok(asked.json.botReplyId);
    const comments = (await call('GET', `/api/posts/${post.json.id}/comments`)).json.comments;
    const reply = comments.find((c: any) => c.id === asked.json.botReplyId);
    assert.equal(reply.authorKind, 'bot');
    assert.ok(reply.content.includes('ИИ'));
    assert.ok(reply.content.includes('не человек'));

    const feed = (await call('GET', '/api/posts')).json.posts;
    assert.equal(feed[0].authorKind, 'bot');
    assert.equal(feed[0].authorName, 'Гид');
  }));

test('бутстрап: инвайт из окружения работает, ник владельца получает роль', () =>
  withServer(
    async (call) => {
      const owner = await call('POST', '/api/join', { code: 'BOOT-1', handle: 'boss3', name: 'Владелец' });
      assert.equal(owner.status, 201);
      assert.equal((await call('GET', '/api/me', undefined, owner.json.token)).json.profile.role, 'owner');

      const guest = await call('POST', '/api/join', { code: 'BOOT-1', handle: 'guest1', name: 'Гость' });
      assert.equal(guest.status, 201);
      assert.equal((await call('GET', '/api/me', undefined, guest.json.token)).json.profile.role, 'member');
    },
    { bootstrapInvite: 'BOOT-1', ownerHandle: 'boss3' },
  ));

test('профиль отдаёт счётчики, подписка идемпотентна, на себя подписаться нельзя', () =>
  withServer(async (call) => {
    const anna = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'anna', name: 'Анна' })).json;
    const boris = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'boris', name: 'Борис' })).json;

    assert.equal((await call('GET', '/api/profiles/anna')).status, 401);

    let card = (await call('GET', '/api/profiles/anna', undefined, boris.token)).json.profile;
    assert.equal(card.followersCount, 0);
    assert.equal(card.isFollowing, false);
    assert.equal(card.isSelf, false);

    // Повторная подписка не создаёт дубль и не падает.
    assert.equal((await call('POST', '/api/profiles/anna/follow', {}, boris.token)).status, 200);
    assert.equal((await call('POST', '/api/profiles/anna/follow', {}, boris.token)).status, 200);
    card = (await call('GET', '/api/profiles/anna', undefined, boris.token)).json.profile;
    assert.equal(card.followersCount, 1);
    assert.equal(card.isFollowing, true);

    const own = (await call('GET', '/api/profiles/boris', undefined, boris.token)).json.profile;
    assert.equal(own.isSelf, true);
    assert.equal(own.followingCount, 1);

    assert.equal((await call('POST', '/api/profiles/boris/follow', {}, boris.token)).status, 400);
    assert.equal((await call('POST', '/api/profiles/nobody/follow', {}, boris.token)).status, 404);

    assert.equal((await call('DELETE', '/api/profiles/anna/follow', undefined, boris.token)).status, 200);
    card = (await call('GET', '/api/profiles/anna', undefined, anna.token)).json.profile;
    assert.equal(card.followersCount, 0);
  }));

test('свой профиль можно править, длина полей проверяется', () =>
  withServer(async (call) => {
    const { token } = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'vera', name: 'Вера' })).json;
    assert.equal((await call('PATCH', '/api/me', { name: 'Вера П' })).status, 401);

    const ok = await call('PATCH', '/api/me', { name: 'Вера Петрова', city: 'Москва', bio: 'Люблю музыку' }, token);
    assert.equal(ok.status, 200);
    assert.equal(ok.json.profile.name, 'Вера Петрова');
    assert.equal(ok.json.profile.city, 'Москва');
    assert.equal(ok.json.profile.bio, 'Люблю музыку');

    assert.equal((await call('PATCH', '/api/me', { bio: 'x'.repeat(301) }, token)).status, 400);
    assert.equal((await call('PATCH', '/api/me', {}, token)).status, 400);
  }));

test('лента и профиль показывают ник автора', () =>
  withServer(async (call) => {
    const { token } = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'gala', name: 'Гала' })).json;
    await call('POST', '/api/posts', { type: 'text', content: 'мой пост' }, token);

    const feed = (await call('GET', '/api/posts')).json.posts;
    assert.equal(feed[0].authorHandle, 'gala');

    const page = (await call('GET', '/api/profiles/gala', undefined, token)).json;
    assert.equal(page.profile.postsCount, 1);
    assert.equal(page.posts.length, 1);
    assert.equal(page.posts[0].content, 'мой пост');
  }));

test('темы поста сохраняются, фильтруются по теме и типу, кривые отклоняются', () =>
  withServer(async (call) => {
    const { token } = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'zoya', name: 'Зоя' })).json;
    const made = await call(
      'POST',
      '/api/posts',
      { type: 'photo', content: 'снимок', topics: ['Жизнь', '#A5NET', 'жизнь'] },
      token,
    );
    assert.equal(made.status, 201);

    const feed = (await call('GET', '/api/posts')).json.posts;
    assert.equal(feed.length, 1);
    assert.deepEqual(feed[0].topics, ['жизнь', 'a5net']);
    assert.equal(feed[0].type, 'photo');
    assert.equal(feed[0].pinned, false);
    assert.equal(feed[0].views, 0);
    assert.ok(feed[0].coverHue >= 140 && feed[0].coverHue <= 180);

    assert.equal((await call('GET', '/api/posts?topic=a5net')).json.posts.length, 1);
    assert.equal((await call('GET', '/api/posts?topic=#a5net')).json.posts.length, 1);
    assert.equal((await call('GET', '/api/posts?topic=music')).json.posts.length, 0);
    assert.equal((await call('GET', '/api/posts?type=photo')).json.posts.length, 1);
    assert.equal((await call('GET', '/api/posts?type=text')).json.posts.length, 0);
    assert.equal((await call('GET', '/api/posts?type=nope')).status, 400);

    const tooMany = await call('POST', '/api/posts', { type: 'text', content: 'x', topics: ['раз', 'два', 'три', 'четыре'] }, token);
    assert.equal(tooMany.status, 400);
    const notArray = await call('POST', '/api/posts', { type: 'text', content: 'x', topics: 'жизнь' }, token);
    assert.equal(notArray.status, 400);
    const badTag = await call('POST', '/api/posts', { type: 'text', content: 'x', topics: ['a'] }, token);
    assert.equal(badTag.status, 400);
  }));

test('просмотры не растут от лайков и считаются один раз на человека', () =>
  withServer(async (call) => {
    const anna = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'anna', name: 'Анна' })).json;
    const boris = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'boris', name: 'Борис' })).json;
    const postId = (await call('POST', '/api/posts', { type: 'text', content: 'пост' }, anna.token)).json.id;

    // Лайк и дизлайк — не просмотры.
    await call('POST', `/api/posts/${postId}/reactions`, { type: 'like' }, boris.token);
    assert.equal((await call('GET', '/api/posts')).json.posts[0].views, 0);

    assert.equal((await call('POST', '/api/posts/views', { ids: [postId] })).status, 401);

    let views = (await call('POST', '/api/posts/views', { ids: [postId] }, boris.token)).json.views;
    assert.equal(views[postId], 1);
    // Повторный показ ленты тем же человеком не добавляет просмотр.
    views = (await call('POST', '/api/posts/views', { ids: [postId, postId] }, boris.token)).json.views;
    assert.equal(views[postId], 1);
    views = (await call('POST', '/api/posts/views', { ids: [postId] }, anna.token)).json.views;
    assert.equal(views[postId], 2);

    await call('POST', `/api/posts/${postId}/reactions`, { type: 'dislike' }, anna.token);
    assert.equal((await call('GET', '/api/posts')).json.posts[0].views, 2);

    // Неизвестные посты не создают строк и не ломают ответ.
    assert.deepEqual((await call('POST', '/api/posts/views', { ids: ['nope'] }, boris.token)).json.views, {});
    assert.equal((await call('POST', '/api/posts/views', { ids: 'nope' }, boris.token)).status, 400);
    assert.equal(
      (await call('POST', '/api/posts/views', { ids: Array.from({ length: 51 }, (_v, i) => `id-${i}`) }, boris.token)).status,
      400,
    );
  }));

test('закрепляет только владелец, популярное считается по вовлечённости', () =>
  withServer(async (call, db) => {
    const owner = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'owner4', name: 'Владелец' })).json;
    const author = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'mira', name: 'Мира' })).json;
    setRoleByHandle(db, 'owner4', 'owner');

    const liked = (await call('POST', '/api/posts', { type: 'text', content: 'обсуждаемый' }, author.token)).json.id;
    await call('POST', `/api/posts/${liked}/reactions`, { type: 'like' }, owner.token);
    const quiet = (await call('POST', '/api/posts', { type: 'text', content: 'тихий' }, author.token)).json.id;

    const top = (await call('GET', '/api/posts?sort=top')).json.posts;
    assert.equal(top[0].id, liked);
    assert.equal((await call('GET', '/api/posts?sort=top')).json.posts.length, 2);

    assert.equal((await call('POST', `/api/control/posts/${quiet}/pin`, {}, author.token)).status, 403);
    assert.equal((await call('POST', `/api/control/posts/${quiet}/pin`, {}, owner.token)).status, 200);

    // Закреплённый пост выше любого рейтинга.
    const pinned = (await call('GET', '/api/posts?sort=top')).json.posts;
    assert.equal(pinned[0].id, quiet);
    assert.equal(pinned[0].pinned, true);

    assert.equal((await call('DELETE', `/api/control/posts/${quiet}/pin`, undefined, owner.token)).status, 200);
    assert.equal((await call('GET', '/api/posts?sort=top')).json.posts[0].id, liked);

    assert.equal((await call('POST', '/api/control/posts/unknown/pin', {}, owner.token)).status, 404);
  }));

test('ИИ-жители: доля задаётся владельцем, посты людей получают реакции ботов', () =>
  withServer(async (call, db) => {
    const owner = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'owner5', name: 'Владелец' })).json;
    const member = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'vera', name: 'Вера' })).json;
    setRoleByHandle(db, 'owner5', 'owner');

    assert.equal((await call('GET', '/api/control/bots', undefined, member.token)).status, 403);
    assert.equal((await call('POST', '/api/control/bots/fleet', {}, member.token)).status, 403);

    const fleet = await call('POST', '/api/control/bots/fleet', {}, owner.token);
    assert.equal(fleet.status, 201);
    assert.ok(fleet.json.stats.bots >= 9);
    assert.ok(fleet.json.stats.botShare >= 0.9);

    const listed = await call('GET', '/api/control/bots', undefined, owner.token);
    assert.equal(listed.status, 200);
    assert.equal(listed.json.bots.length, fleet.json.stats.bots);
    assert.ok(listed.json.bots.every((bot: any) => typeof bot.handle === 'string'));

    const postId = (await call('POST', '/api/posts', { type: 'text', content: 'Пост человека' }, member.token)).json.id;
    const feed = (await call('GET', '/api/posts')).json.posts;
    const post = feed.find((item: any) => item.id === postId);
    assert.ok(post.botLikes + post.botDislikes > 0);

    const pass = await call('POST', `/api/control/posts/${postId}/bots`, {}, owner.token);
    assert.equal(pass.status, 200);
    assert.ok(pass.json.bots > 0);
    assert.equal((await call('POST', '/api/control/posts/nope/bots', {}, owner.token)).status, 404);
  }));

test('мини-приложения видны только вошедшим, неизвестный слаг даёт 404', () =>
  withServer(async (call) => {
    assert.equal((await call('GET', '/api/apps')).status, 401);
    const { token } = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'kira', name: 'Кира' })).json;

    const list = await call('GET', '/api/apps', undefined, token);
    assert.equal(list.status, 200);
    const slugs = list.json.apps.map((app: any) => app.slug);
    assert.ok(slugs.includes('notes'));
    assert.equal(new Set(slugs).size, slugs.length);

    const notes = await call('GET', '/api/apps/notes', undefined, token);
    assert.equal(notes.status, 200);
    assert.equal(notes.json.app.kind, 'internal');
    assert.equal(notes.json.app.url, undefined);

    const wiki = await call('GET', '/api/apps/wiki', undefined, token);
    assert.equal(wiki.status, 200);
    assert.ok(String(wiki.json.app.url).startsWith('https://'));

    assert.equal((await call('GET', '/api/apps/nope', undefined, token)).status, 404);
  }));

test('тема отдаётся без входа и содержит сезон', () =>
  withServer(async (call) => {
    const res = await call('GET', '/api/theme');
    assert.equal(res.status, 200);
    assert.ok(typeof res.json.theme.key === 'string');
    assert.ok(['winter', 'spring', 'summer', 'autumn'].includes(res.json.theme.season));
    assert.ok(['season', 'holiday'].includes(res.json.theme.kind));
  }));
