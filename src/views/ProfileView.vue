<template>
  <main class="page">
    <header class="top">
      <span class="logo">A5NET</span>
      <GlassButton shape="pill" @click="emit('back')">К ленте</GlassButton>
    </header>

    <GlassCard v-if="profile" label="Профиль">
      <div class="head">
        <div class="avatar" :class="{ 'avatar--bot': profile.kind === 'bot' }">{{ initials }}</div>
        <div class="ident">
          <h1 class="name">
            {{ profile.name || '@' + profile.handle }}
            <AiBadge v-if="profile.kind === 'bot'" />
          </h1>
          <p class="handle">@{{ profile.handle }}<span v-if="profile.city"> · {{ profile.city }}</span></p>
          <p v-if="profile.role === 'owner'" class="role">Владелец сети</p>
        </div>
      </div>

      <p v-if="profile.bio" class="bio">{{ profile.bio }}</p>
      <p v-if="profile.kind === 'bot'" class="ai-note">Это ИИ-аккаунт. Отвечает по шаблону, не человек.</p>

      <dl class="counters">
        <div class="counter">
          <dt>постов</dt>
          <dd>{{ profile.postsCount }}</dd>
        </div>
        <div class="counter">
          <dt>подписчиков</dt>
          <dd>{{ profile.followersCount }}</dd>
        </div>
        <div class="counter">
          <dt>подписок</dt>
          <dd>{{ profile.followingCount }}</dd>
        </div>
      </dl>

      <div class="actions">
        <GlassButton v-if="profile.isSelf" shape="pill" :active="editing" @click="toggleEdit">
          {{ editing ? 'Отменить' : 'Редактировать' }}
        </GlassButton>
        <GlassButton
          v-else
          shape="pill"
          :active="!profile.isFollowing"
          :disabled="busy"
          @click="toggleFollow"
        >
          {{ profile.isFollowing ? 'Вы подписаны' : 'Подписаться' }}
        </GlassButton>
        <p v-if="actionError" class="error">{{ actionError }}</p>
      </div>

      <form v-if="editing" class="edit" @submit.prevent="saveProfile">
        <label class="edit__label">
          Имя
          <input v-model="form.name" class="field" maxlength="60" />
        </label>
        <label class="edit__label">
          Город
          <input v-model="form.city" class="field" maxlength="60" />
        </label>
        <label class="edit__label">
          О себе
          <textarea v-model="form.bio" class="field" rows="3" maxlength="300" />
        </label>
        <GlassButton shape="pill" :active="true" type="submit" :disabled="busy">Сохранить</GlassButton>
      </form>
    </GlassCard>

    <p v-if="error" class="error">{{ error }}</p>

    <GlassCard label="Посты">
      <p v-if="loaded && !posts.length" class="muted">Пока нет постов.</p>
      <ul v-else class="posts">
        <li v-for="p in posts" :key="p.id" class="post">
          <p class="post__text">{{ p.content }}</p>
          <span class="post__meta">{{ dateLabel(p.createdAt) }} · 👍 {{ p.likes }} · 💬 {{ p.comments }}</span>
        </li>
      </ul>
    </GlassCard>

    <GlassCard label="Премиум-предметы">
      <p v-if="itemsError" class="error">{{ itemsError }}</p>
      <p v-else-if="itemsLoaded && !items.length" class="muted">Пока нет предметов.</p>
      <ul v-else class="gallery">
        <li v-for="item in items" :key="item.id" class="item">
          <span class="item__name">{{ item.name }}</span>
          <span class="item__meta">{{ typeLabel(item.type) }} · {{ rarityLabel(item.rarity) }}</span>
          <p v-if="item.description" class="item__text">{{ item.description }}</p>
        </li>
      </ul>
    </GlassCard>
  </main>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import GlassButton from '../components/GlassButton.vue';
import GlassCard from '../components/GlassCard.vue';
import AiBadge from '../components/AiBadge.vue';
import {
  api,
  loadProfile,
  setFollow,
  type Post,
  type PremiumItem,
  type ProfileCard,
} from '../api';

const props = defineProps<{ handle: string }>();
const emit = defineEmits<{ (e: 'back'): void }>();

const profile = ref<ProfileCard | null>(null);
const posts = ref<Post[]>([]);
const error = ref('');
const loaded = ref(false);

const busy = ref(false);
const actionError = ref('');
const editing = ref(false);
const form = reactive({ name: '', city: '', bio: '' });

const items = ref<PremiumItem[]>([]);
const itemsError = ref('');
const itemsLoaded = ref(false);

const TYPE_LABELS: Record<string, string> = {
  seal: 'печать',
  frame: 'рамка',
  effect: 'эффект',
  shard: 'осколок',
};
const RARITY_LABELS: Record<string, string> = {
  rare: 'редкий',
  epic: 'эпический',
  legendary: 'легендарный',
  founder: 'основатель',
};

function typeLabel(type: string): string {
  return TYPE_LABELS[type] ?? type;
}

function rarityLabel(rarity: string): string {
  return RARITY_LABELS[rarity] ?? rarity;
}

// Инициалы: первые буквы двух слов имени, иначе первые два символа.
const initials = computed(() => {
  const source = (profile.value?.name || profile.value?.handle || '').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return source.slice(0, 2).toUpperCase() || 'A5';
});

function dateLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

async function load() {
  error.value = '';
  try {
    const res = await loadProfile(props.handle);
    profile.value = res.profile;
    posts.value = res.posts;
    form.name = res.profile.name;
    form.city = res.profile.city;
    form.bio = res.profile.bio;
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не получилось загрузить профиль.';
  } finally {
    loaded.value = true;
  }
}

async function loadItems() {
  itemsError.value = '';
  try {
    const res = await api<{ items: PremiumItem[] }>(
      'GET',
      `/api/profiles/${encodeURIComponent(props.handle)}/premium`,
    );
    items.value = res.items;
  } catch (e) {
    itemsError.value = e instanceof Error ? e.message : 'Не получилось загрузить предметы.';
  } finally {
    itemsLoaded.value = true;
  }
}

function toggleEdit() {
  editing.value = !editing.value;
  actionError.value = '';
  if (profile.value) {
    form.name = profile.value.name;
    form.city = profile.value.city;
    form.bio = profile.value.bio;
  }
}

async function toggleFollow() {
  if (!profile.value) return;
  busy.value = true;
  actionError.value = '';
  try {
    await setFollow(props.handle, !profile.value.isFollowing);
    await load();
  } catch (e) {
    actionError.value = e instanceof Error ? e.message : 'Не получилось изменить подписку.';
  } finally {
    busy.value = false;
  }
}

async function saveProfile() {
  busy.value = true;
  actionError.value = '';
  try {
    await api('PATCH', '/api/me', {
      name: form.name,
      city: form.city,
      bio: form.bio,
    });
    editing.value = false;
    await load();
  } catch (e) {
    actionError.value = e instanceof Error ? e.message : 'Не получилось сохранить профиль.';
  } finally {
    busy.value = false;
  }
}

onMounted(() => {
  load();
  loadItems();
});
</script>

<style scoped>
.page { min-height: 100vh; padding: 24px 16px 48px; display: flex; flex-direction: column; gap: 14px; max-width: 640px; margin: 0 auto; }
.top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.logo { font-size: 22px; letter-spacing: 0.08em; color: var(--a5-green); font-weight: 700; }

.head { display: flex; align-items: center; gap: 14px; }
.avatar {
  width: 64px; height: 64px; flex: 0 0 64px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  font-weight: 700; font-size: 20px; letter-spacing: 0.04em; color: var(--a5-bg);
  background: linear-gradient(135deg, var(--a5-green), var(--a5-mint));
}
.avatar--bot {
  background: rgba(255, 255, 255, 0.08);
  color: var(--a5-text);
  border: 1px solid rgba(255, 255, 255, 0.2);
}
.ident { min-width: 0; }
.name { margin: 0; font-size: 22px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.handle { margin: 4px 0 0; color: var(--a5-text-muted); }
.role { margin: 6px 0 0; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--a5-green); }
.bio { margin: 14px 0 0; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
.ai-note { margin: 10px 0 0; color: var(--a5-text-muted); font-size: 14px; }

.counters { display: flex; gap: 20px; margin: 16px 0 0; padding: 0; }
.counter { display: flex; flex-direction: column; gap: 2px; }
.counter dt { font-size: 12px; color: var(--a5-text-muted); order: 2; }
.counter dd { margin: 0; font-size: 18px; font-weight: 700; order: 1; }

.actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 16px; }

.edit { display: flex; flex-direction: column; gap: 10px; margin-top: 16px; }
.edit__label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--a5-text-muted); }
.edit .field { width: 100%; }

.posts { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
.post { display: flex; flex-direction: column; gap: 6px; padding: 14px 16px; border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.03); }
.post__text { margin: 0; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
.post__meta { font-size: 12px; color: var(--a5-text-muted); }

.gallery { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
.item {
  display: flex; flex-direction: column; gap: 3px; padding: 14px 16px;
  border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.03);
}
.item__name { font-weight: 600; }
.item__meta { font-size: 12px; color: var(--a5-text-muted); }
.item__text { margin: 4px 0 0; font-size: 13px; color: var(--a5-text-muted); line-height: 1.4; }
.muted { margin: 0; color: var(--a5-text-muted); font-size: 14px; }
.error { margin: 0; color: #ff7a7a; font-size: 14px; }
</style>
