<template>
  <main class="page">
    <header class="top">
      <span class="logo">A5NET</span>
      <div class="top-actions">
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
      <p class="content">{{ post.content }}</p>
      <div class="actions">
        <GlassButton shape="pill" :active="false" @click="react(post, 'like')">👍 {{ post.likes }}</GlassButton>
        <GlassButton shape="pill" :active="false" @click="react(post, 'dislike')">👎 {{ post.dislikes }}</GlassButton>
        <span class="meta">💬 {{ post.comments }}</span>
      </div>
    </GlassCard>

    <p v-if="!posts.length && loaded" class="empty">Пока пусто. Будьте первым.</p>
  </main>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import GlassButton from '../components/GlassButton.vue';
import GlassCard from '../components/GlassCard.vue';
import { api, clearToken, type Post } from '../api';

defineProps<{ isOwner?: boolean }>();

const emit = defineEmits<{ (e: 'logout'): void; (e: 'control'): void }>();

const posts = ref<Post[]>([]);
const draft = ref('');
const busy = ref(false);
const error = ref('');
const loaded = ref(false);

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
.content { margin: 0 0 12px; white-space: pre-wrap; line-height: 1.5; }
.actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.meta { color: var(--a5-text-muted); font-size: 14px; }
.error { margin: 0; color: #ff7a7a; font-size: 14px; }
.empty { text-align: center; color: var(--a5-text-muted); }
</style>
