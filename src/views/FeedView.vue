<template>
  <main class="page">
    <header class="top">
      <span class="logo">A5NET</span>
      <div class="top-actions">
        <GlassButton shape="pill" @click="emit('apps')">Приложения</GlassButton>
        <GlassButton shape="pill" @click="emit('profile')">Профиль</GlassButton>
        <GlassButton v-if="isOwner" shape="pill" :active="true" @click="emit('control')">Пульт</GlassButton>
        <GlassButton shape="pill" @click="logout">Выйти</GlassButton>
      </div>
    </header>

    <GlassCard label="Новый пост">
      <form class="composer" @submit.prevent="publish">
        <textarea v-model="draft" class="field" rows="3" maxlength="5000" placeholder="Что нового?" />
        <div class="composer__meta">
          <select v-model="draftType" class="field field--select" aria-label="Тип поста">
            <option v-for="item in POST_TYPES" :key="item.value" :value="item.value">{{ item.label }}</option>
          </select>
          <input
            v-model="draftTopics"
            class="field"
            maxlength="80"
            placeholder="Темы через запятую, до трёх"
          />
        </div>
        <div class="row">
          <GlassButton shape="pill" :active="true" type="submit" :disabled="!draft.trim() || busy">Опубликовать</GlassButton>
          <p v-if="error" class="error">{{ error }}</p>
        </div>
      </form>
    </GlassCard>

    <div class="sort">
      <GlassButton shape="pill" :active="sort === 'new'" @click="setSort('new')">Новое</GlassButton>
      <GlassButton shape="pill" :active="sort === 'top'" @click="setSort('top')">Популярное</GlassButton>
      <GlassButton v-if="activeTopic" shape="pill" :active="true" @click="clearTopic">#{{ activeTopic }} · сбросить</GlassButton>
    </div>

    <GlassCard v-for="post in posts" :key="post.id" class="post">
      <div class="cover" :style="coverStyle(post)">
        <span class="cover__type">{{ typeLabel(post.type) }}</span>
        <span v-if="post.pinned" class="cover__pin">Закреплён</span>
      </div>

      <div class="author">
        <button type="button" class="author__link" @click="emit('openProfile', post.authorHandle)">
          <span class="author__name">{{ post.authorName }}</span>
          <span class="author__handle">@{{ post.authorHandle }}</span>
        </button>
        <AiBadge v-if="post.authorKind === 'bot'" />
      </div>

      <h3 v-if="post.title" class="title">{{ post.title }}</h3>
      <p class="content">{{ post.content }}</p>

      <div v-if="post.topics.length" class="topics">
        <button
          v-for="topic in post.topics"
          :key="topic"
          type="button"
          class="topic"
          @click="setTopic(topic)"
        >
          #{{ topic }}
        </button>
      </div>

      <div class="actions">
        <GlassButton shape="pill" :active="false" @click="react(post, 'like')">👍 {{ post.likes }}</GlassButton>
        <GlassButton shape="pill" :active="false" @click="react(post, 'dislike')">👎 {{ post.dislikes }}</GlassButton>
        <GlassButton shape="pill" :active="openPostId === post.id" @click="toggleComments(post)">
          💬 {{ post.comments }}
        </GlassButton>
        <span class="meta">Просмотры {{ post.views }}</span>
        <GlassButton v-if="isOwner" shape="pill" :active="post.pinned" @click="togglePin(post)">
          {{ post.pinned ? 'Открепить' : 'Закрепить' }}
        </GlassButton>
      </div>

      <p v-if="post.botLikes || post.botDislikes || post.botComments" class="meta bot-meta">
        ИИ-голоса: лайки {{ post.botLikes }}, дизлайки {{ post.botDislikes }}, комментарии {{ post.botComments }}
      </p>

      <section v-if="openPostId === post.id" class="comments">
        <p v-if="commentsError[post.id]" class="error">{{ commentsError[post.id] }}</p>
        <p v-else-if="!comments[post.id]?.length" class="muted">Комментариев пока нет.</p>
        <ul v-else class="comment-list">
          <li v-for="c in comments[post.id]" :key="c.id" class="comment">
            <span class="comment__author">
              {{ c.authorName }}
              <AiBadge v-if="c.authorKind === 'bot'" />
            </span>
            <p class="comment__text">{{ c.content }}</p>
          </li>
        </ul>
        <form class="comment-form" @submit.prevent="sendComment(post)">
          <input
            v-model="drafts[post.id]"
            class="field"
            maxlength="1000"
            placeholder="Написать комментарий…"
          />
          <GlassButton
            shape="pill"
            :active="true"
            type="submit"
            :disabled="!drafts[post.id]?.trim() || sending[post.id]"
          >
            Отправить
          </GlassButton>
        </form>
      </section>
    </GlassCard>

    <p v-if="!posts.length && loaded" class="empty">
      {{ activeTopic ? 'В этой теме пока пусто.' : 'Пока пусто. Будьте первым.' }}
    </p>
  </main>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import GlassButton from '../components/GlassButton.vue';
import GlassCard from '../components/GlassCard.vue';
import AiBadge from '../components/AiBadge.vue';
import { api, clearToken, type Comment, type Post } from '../api';

const props = defineProps<{ isOwner?: boolean }>();

const emit = defineEmits<{
  (e: 'logout'): void;
  (e: 'control'): void;
  (e: 'apps'): void;
  (e: 'profile'): void;
  (e: 'openProfile', handle: string): void;
}>();

// Типы постов те же, что в старом A5NET: подпись нужна на карточке.
const POST_TYPES = [
  { value: 'text', label: 'Текст' },
  { value: 'photo', label: 'Фото' },
  { value: 'video', label: 'Видео' },
  { value: 'audio', label: 'Музыка' },
  { value: 'collab', label: 'Коллаборация' },
] as const;

type PostType = (typeof POST_TYPES)[number]['value'];

const posts = ref<Post[]>([]);
const draft = ref('');
const draftType = ref<PostType>('text');
const draftTopics = ref('');
const busy = ref(false);
const error = ref('');
const loaded = ref(false);
const sort = ref<'new' | 'top'>('new');
const activeTopic = ref('');

// Комментарии грузим при раскрытии поста и держим по id поста.
const openPostId = ref<string | null>(null);
const comments = ref<Record<string, Comment[]>>({});
const commentsError = ref<Record<string, string>>({});
const drafts = ref<Record<string, string>>({});
const sending = ref<Record<string, boolean>>({});

function typeLabel(type: string): string {
  return POST_TYPES.find((item) => item.value === type)?.label ?? 'Пост';
}

// Обложка рисуется градиентом без файлов: хранение медиа ещё не решено.
function coverStyle(post: Post): Record<string, string> {
  return { '--cover-hue': String(post.coverHue) };
}

async function load() {
  const params = new URLSearchParams({ sort: sort.value });
  if (activeTopic.value) params.set('topic', activeTopic.value);
  const res = await api<{ posts: Post[] }>('GET', `/api/posts?${params.toString()}`);
  posts.value = res.posts;
  loaded.value = true;
  await markViews(res.posts);
}

// Просмотры отмечаем после показа. Сервер считает один просмотр на человека,
// поэтому обновление ленты счётчик не накручивает.
async function markViews(list: Post[]) {
  if (!list.length) return;
  try {
    const res = await api<{ views: Record<string, number> }>('POST', '/api/posts/views', {
      ids: list.map((post) => post.id),
    });
    for (const post of posts.value) {
      const views = res.views[post.id];
      if (views !== undefined) post.views = views;
    }
  } catch {
    // Счётчик просмотров не должен ломать ленту.
  }
}

async function publish() {
  busy.value = true;
  error.value = '';
  try {
    const topics = draftTopics.value
      .split(',')
      .map((topic) => topic.trim())
      .filter(Boolean);
    await api('POST', '/api/posts', {
      type: draftType.value,
      content: draft.value.trim(),
      topics,
    });
    draft.value = '';
    draftTopics.value = '';
    await load();
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не получилось опубликовать.';
  } finally {
    busy.value = false;
  }
}

async function react(post: Post, type: 'like' | 'dislike') {
  await api('POST', `/api/posts/${post.id}/reactions`, { type });
  await load();
}

async function setSort(next: 'new' | 'top') {
  if (sort.value === next) return;
  sort.value = next;
  await load();
}

async function setTopic(topic: string) {
  activeTopic.value = topic;
  await load();
}

async function clearTopic() {
  activeTopic.value = '';
  await load();
}

// Закрепление доступно только владельцу: сервер проверяет роль сам.
async function togglePin(post: Post) {
  if (!props.isOwner) return;
  await api(post.pinned ? 'DELETE' : 'POST', `/api/control/posts/${post.id}/pin`);
  await load();
}

async function loadComments(post: Post) {
  commentsError.value[post.id] = '';
  try {
    const res = await api<{ comments: Comment[] }>('GET', `/api/posts/${post.id}/comments`);
    comments.value[post.id] = res.comments;
  } catch (e) {
    commentsError.value[post.id] = e instanceof Error ? e.message : 'Не получилось загрузить комментарии.';
  }
}

async function toggleComments(post: Post) {
  if (openPostId.value === post.id) {
    openPostId.value = null;
    return;
  }
  openPostId.value = post.id;
  await loadComments(post);
}

async function sendComment(post: Post) {
  const content = (drafts.value[post.id] ?? '').trim();
  if (!content || sending.value[post.id]) return;
  sending.value[post.id] = true;
  commentsError.value[post.id] = '';
  try {
    await api('POST', `/api/posts/${post.id}/comments`, { content });
    drafts.value[post.id] = '';
    await loadComments(post);
    await load();
  } catch (e) {
    commentsError.value[post.id] = e instanceof Error ? e.message : 'Не получилось отправить комментарий.';
  } finally {
    sending.value[post.id] = false;
  }
}

function logout() {
  clearToken();
  emit('logout');
}

onMounted(load);
</script>

<style scoped>
.page { min-height: 100vh; padding: 24px 16px 48px; display: flex; flex-direction: column; gap: 14px; max-width: 640px; margin: 0 auto; }
.top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.top-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.logo { font-size: 22px; letter-spacing: 0.08em; color: var(--a5-green); font-weight: 700; }
.composer { display: flex; flex-direction: column; gap: 10px; }
.composer__meta { display: flex; gap: 10px; flex-wrap: wrap; }
.composer__meta .field { flex: 1 1 160px; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.field {
  padding: 12px 14px; border-radius: 16px; border: 1px solid rgba(46, 230, 122, 0.25);
  background: rgba(255, 255, 255, 0.04); color: var(--a5-text); font: inherit; resize: vertical; outline: none;
}
.field:focus { border-color: var(--a5-green); }
.field--select { appearance: none; -webkit-appearance: none; }
.sort { display: flex; gap: 8px; flex-wrap: wrap; }
.post { display: flex; flex-direction: column; }
.cover {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 10px;
  margin: -20px -20px 16px; padding: 12px 16px; height: 92px; border-radius: 27px 27px 18px 18px;
  background:
    radial-gradient(120% 150% at 12% 0%, hsl(var(--cover-hue, 160) 85% 60% / 0.4), transparent 62%),
    linear-gradient(135deg, hsl(var(--cover-hue, 160) 80% 50% / 0.22), rgba(127, 246, 224, 0.1));
  border-bottom: 1px solid hsl(var(--cover-hue, 160) 85% 65% / 0.24);
}
.cover__type,
.cover__pin {
  padding: 5px 11px; border-radius: 999px; font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase;
  background: rgba(5, 6, 5, 0.55); border: 1px solid rgba(255, 255, 255, 0.16); color: var(--a5-text);
}
.cover__pin { border-color: rgba(46, 230, 122, 0.55); color: var(--a5-green); }
.author { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.author__name { font-size: 14px; font-weight: 600; }
.title { margin: 0 0 6px; font-size: 17px; line-height: 1.35; }
.content { margin: 0 0 12px; white-space: pre-wrap; line-height: 1.5; }
.topics { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
.topic {
  padding: 5px 11px; border-radius: 999px; border: 1px solid rgba(46, 230, 122, 0.28);
  background: rgba(46, 230, 122, 0.08); color: var(--a5-text); font: inherit; font-size: 13px; cursor: pointer;
  transition: border-color 200ms ease, color 200ms ease;
}
.topic:hover { border-color: var(--a5-green); color: var(--a5-green); }
.actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.meta { color: var(--a5-text-muted); font-size: 14px; }
.comments { display: flex; flex-direction: column; gap: 12px; margin-top: 16px; padding-top: 14px; border-top: 1px solid rgba(255, 255, 255, 0.08); }
.comment-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
.comment { display: flex; flex-direction: column; gap: 2px; }
.comment__author { font-size: 13px; font-weight: 600; color: var(--a5-text); }
.comment__text { margin: 0; color: var(--a5-text); line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; }
.comment-form { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.comment-form .field { flex: 1 1 180px; }
.muted { margin: 0; color: var(--a5-text-muted); font-size: 14px; }
.error { margin: 0; color: #ff7a7a; font-size: 14px; }
.empty { text-align: center; color: var(--a5-text-muted); }
.author__link {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
  text-align: left;
}
.author__link:hover .author__name { color: var(--a5-green); }
.author__handle { font-size: 13px; color: var(--a5-text-muted); }

@media (max-width: 420px) {
  .cover { height: 76px; padding: 10px 12px; }
  .actions .meta { flex-basis: 100%; }
}
</style>
