<template>
  <main class="page">
    <header class="top">
      <span class="logo">A5NET</span>
      <GlassButton shape="pill" @click="emit('back')">К ленте</GlassButton>
    </header>

    <GlassCard v-if="profile" label="Профиль">
      <h1 class="name">
        {{ profile.name || '@' + profile.handle }}
        <AiBadge v-if="profile.kind === 'bot'" />
      </h1>
      <p class="handle">@{{ profile.handle }}</p>
      <p v-if="profile.kind === 'bot'" class="ai-note">Это ИИ-аккаунт. Отвечает по шаблону, не человек.</p>
    </GlassCard>

    <GlassCard label="Премиум-предметы">
      <p v-if="error" class="error">{{ error }}</p>
      <p v-else-if="loaded && !items.length" class="muted">Пока нет предметов.</p>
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
import { onMounted, ref } from 'vue';
import GlassButton from '../components/GlassButton.vue';
import GlassCard from '../components/GlassCard.vue';
import AiBadge from '../components/AiBadge.vue';
import { api, type PremiumItem, type Profile } from '../api';

const props = defineProps<{ handle: string }>();
const emit = defineEmits<{ (e: 'back'): void }>();

const profile = ref<Profile | null>(null);
const items = ref<PremiumItem[]>([]);
const error = ref('');
const loaded = ref(false);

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

async function load() {
  error.value = '';
  try {
    const res = await api<{ profile: Profile; items: PremiumItem[] }>(
      'GET',
      `/api/profiles/${encodeURIComponent(props.handle)}/premium`,
    );
    profile.value = res.profile;
    items.value = res.items;
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не получилось загрузить профиль.';
  } finally {
    loaded.value = true;
  }
}

onMounted(load);
</script>

<style scoped>
.page { min-height: 100vh; padding: 24px 16px 48px; display: flex; flex-direction: column; gap: 14px; max-width: 640px; margin: 0 auto; }
.top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.logo { font-size: 22px; letter-spacing: 0.08em; color: var(--a5-green); font-weight: 700; }
.name { margin: 0; font-size: 22px; }
.handle { margin: 4px 0 0; color: var(--a5-text-muted); }
.ai-note { margin: 10px 0 0; color: var(--a5-text-muted); font-size: 14px; }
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
