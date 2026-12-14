import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { openDb } from './db';
import { createInvite } from './invites';
import { createApp } from './app';

const SECRET = 'test-secret';

async function start() {
  const db = openDb();
  createInvite(db, 'WELCOME-1', 2);
  const server = createApp(db, SECRET).listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (method: string, path: string, body?: unknown, token?: string) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as any };
  };
  const stop = () => new Promise<void>((r) => server.close(() => { db.close(); r(); }));
  return { call, stop };
}

test('вход по инвайту выдаёт токен, неверный код отклоняется', async () => {
  const { call, stop } = await start();
  const bad = await call('POST', '/api/join', { code: 'NOPE', handle: 'anna', name: 'Анна' });
  assert.equal(bad.status, 403);
  const ok = await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'Anna', name: 'Анна' });
  assert.equal(ok.status, 201);
  assert.ok(ok.json.token);
  await stop();
});

test('ник должен быть уникальным, а код — срабатывать ограниченное число раз', async () => {
  const { call, stop } = await start();
  assert.equal((await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'boris', name: 'Б' })).status, 201);
  assert.equal((await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'boris', name: 'Б2' })).status, 409);
  assert.equal((await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'gleb', name: 'Г' })).status, 201);
  assert.equal((await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'third', name: 'Т' })).status, 403);
  await stop();
});

test('создание поста, комментария и реакции требует входа', async () => {
  const { call, stop } = await start();
  const { token } = (await call('POST', '/api/join', { code: 'WELCOME-1', handle: 'dina', name: 'Дина' })).json;
  assert.equal((await call('POST', '/api/posts', { type: 'text', content: 'привет' })).status, 401);
  const post = await call('POST', '/api/posts', { type: 'text', title: 'Тест', content: 'привет' }, token);
  assert.equal(post.status, 201);
  const postId = post.json.id;
  assert.equal((await call('POST', `/api/posts/${postId}/comments`, { content: 'ок' })).status, 401);
  assert.equal((await call('POST', `/api/posts/${postId}/comments`, { content: 'ок' }, token)).status, 201);
  assert.equal((await call('POST', `/api/posts/${postId}/reactions`, { type: 'like' }, token)).json.result, 'added');
  await stop();
});

test('лайк снимается повторным нажатием, лента считает реакции и комментарии', async () => {
  const { call, stop } = await start();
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
  await stop();
});

test('подделанный токен не даёт доступ', async () => {
  const { call, stop } = await start();
  const forged = 'some-id.deadbeef';
  assert.equal((await call('POST', '/api/posts', { type: 'text', content: 'x' }, forged)).status, 401);
  await stop();
});
