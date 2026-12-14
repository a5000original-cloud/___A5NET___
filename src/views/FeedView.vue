<template>
  <main class="page">
    <header class="top">
      <span class="logo">A5NET</span>
      <div class="top-actions">
        <GlassButton shape="pill" @click="emit('profile')">Профиль</GlassButton>
        <GlassButton v-if="isOwner" shape="pill" :active="true" @click="emit('control')">Пульт</GlassButton>
        <GlassButton shape="pill" @click="logout">Выйти</GlassButton>
      </div>
    </header>

    <GlassCard label="Новый пост">
      <form class="composer" @submit.prevent="publish">
        <textarea v-model="draft" class="field" rows="3" maxlength="5000" placeholder="Что нового?" />
        <div class="row">
          <GlassButton shape="pill" :active="true" type="submit" :disabled="!draft.trim() || busy">Опубликовать</GlassButton>
          <p v-if="error" class="error">{{ error }}</p>
        </div>
      </form>
    </GlassCard>

    <GlassCard v-for="post in posts" :key="post.id" class="post">
      <div class="author">
        <button type="button" class="author__link" @click="emit('openProfile', post.authorHandle)">
          <span class="author__name">{{ post.authorName }}</span>
          <span class="author__handle">@{{ post.authorHandle }}</span>
        </button>
        <AiBadge v-if="post.authorKind === 'bot'" />
      </div>
      <p class="content">{{ post.content }}</p>
      <div class="actions">
        <GlassButton shape="pill" :active="false" @click="react(post, 'like')">👍 {{ post.likes }}</GlassButton>
        <GlassButton shape="pill" :active="false" @click="react(post, 'dislike')">👎 {{ post.dislikes }}</GlassButton>
        <GlassButton shape="pill" :active="openPostId === post.id" @click="toggleComments(post)">
          💬 {{ post.comments }}
        </GlassButton>
      </div>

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

    <p v-if="!posts.length && loaded" class="empty">Пока пусто. Будьте первым.</p>
  </main>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import GlassButton from '../components/GlassButton.vue';
import GlassCard from '../components/GlassCard.vue';
import AiBadge from '../components/AiBadge.vue';
import { api, clearToken, type Comment, type Post } from '../api';

defineProps<{ isOwner?: boolean }>();

const emit = defineEmits<{
  (e: 'logout'): void;
  (e: 'control'): void;
  (e: 'profile'): void;
  (e: 'openProfile', handle: string): void;
}>();

const posts = ref<Post[]>([]);
const draft = ref('');
const busy = ref(false);
const error = ref('');
const loaded = ref(false);

// Комментарии грузим при раскрытии поста и держим по id поста.
const openPostId = ref<string | null>(null);
const comments = ref<Record<string, Comment[]>>({});
const commentsError = ref<Record<string, string>>({});
const drafts = ref<Record<string, string>>({});
const sending = ref<Record<string, boolean>>({});

async function load() {
  const res = await api<{ posts: Post[] }>('GET', '/api/posts');
  posts.value = res.posts;
  loaded.value = true;
}

async function publish() {
  busy.value = true;
  error.value = '';
  try {
    await api('POST', '/api/posts', { type: 'text', content: draft.value.trim() });
    draft.value = '';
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
.top-actions { display: flex; align-items: center; gap: 8px; }
.logo { font-size: 22px; letter-spacing: 0.08em; color: var(--a5-green); font-weight: 700; }
.composer { display: flex; flex-direction: column; gap: 10px; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.field {
  padding: 12px 14px; border-radius: 16px; border: 1px solid rgba(46, 230, 122, 0.25);
  background: rgba(255, 255, 255, 0.04); color: var(--a5-text); font: inherit; resize: vertical; outline: none;
}
.field:focus { border-color: var(--a5-green); }
.author { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.author__name { font-size: 14px; font-weight: 600; }
.content { margin: 0 0 12px; white-space: pre-wrap; line-height: 1.5; }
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
</style>
