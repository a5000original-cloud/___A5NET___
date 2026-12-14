<template>
  <main v-if="isOwner" class="page">
    <header class="top">
      <span class="logo">A5NET</span>
      <GlassButton shape="pill" @click="emit('back')">К ленте</GlassButton>
    </header>

    <div class="intro">
      <h1 class="title">Пульт владельца</h1>
      <p class="hint">Приглашения и общая статистика сети.</p>
    </div>

    <GlassCard label="Статистика">
      <div class="stats">
        <div v-for="card in statCards" :key="card.label" class="stat">
          <span class="stat__value">{{ card.value }}</span>
          <span class="stat__label">{{ card.label }}</span>
        </div>
      </div>
      <p v-if="statsError" class="error">{{ statsError }}</p>
    </GlassCard>

    <GlassCard label="Инвайт">
      <p class="hint">
        Код показывается один раз. В базе остаётся только его хэш, поэтому восстановить код позже нельзя.
      </p>
      <div class="row">
        <label class="uses">
          <span class="uses__label">Лимит использований</span>
          <input v-model.number="maxUses" class="field field--num" type="number" min="1" max="50" inputmode="numeric" />
        </label>
        <GlassButton shape="pill" :active="true" :disabled="busy" @click="createInvite">
          {{ busy ? 'Создаём…' : 'Создать инвайт' }}
        </GlassButton>
      </div>
      <p v-if="inviteError" class="error">{{ inviteError }}</p>

      <div v-if="newCode" class="code-box">
        <span class="code-box__label">Новый код — сохраните сейчас</span>
        <code class="code">{{ newCode }}</code>
        <GlassButton shape="pill" :active="false" @click="copyCode">
          {{ copied ? 'Скопировано' : 'Копировать' }}
        </GlassButton>
      </div>
    </GlassCard>
  </main>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import GlassButton from '../components/GlassButton.vue';
import GlassCard from '../components/GlassCard.vue';
import { api, type Profile, type SiteStats } from '../api';

const props = defineProps<{ profile: Profile }>();
const emit = defineEmits<{ (e: 'back'): void }>();

// Пульт только для владельца: остальным здесь нечего показывать.
const isOwner = computed(() => props.profile.role === 'owner');

const stats = ref<SiteStats | null>(null);
const statsError = ref('');
const maxUses = ref(1);
const busy = ref(false);
const inviteError = ref('');
const newCode = ref('');
const copied = ref(false);

const statCards = computed(() => [
  { label: 'Профили', value: stats.value?.profiles ?? '—' },
  { label: 'Посты', value: stats.value?.posts ?? '—' },
  { label: 'Комментарии', value: stats.value?.comments ?? '—' },
  { label: 'Инвайты', value: stats.value?.invites ?? '—' },
]);

async function loadStats() {
  statsError.value = '';
  try {
    const res = await api<{ stats: SiteStats }>('GET', '/api/control/stats');
    stats.value = res.stats;
  } catch (e) {
    statsError.value = e instanceof Error ? e.message : 'Не получилось загрузить статистику.';
  }
}

async function createInvite() {
  busy.value = true;
  inviteError.value = '';
  copied.value = false;
  try {
    const uses = Number(maxUses.value);
    const res = await api<{ code: string }>('POST', '/api/control/invites', { maxUses: uses });
    // Код приходит один раз: дальше он хранится только хэшем.
    newCode.value = res.code;
    await loadStats();
  } catch (e) {
    inviteError.value = e instanceof Error ? e.message : 'Не получилось создать инвайт.';
  } finally {
    busy.value = false;
  }
}

async function copyCode() {
  try {
    await navigator.clipboard.writeText(newCode.value);
    copied.value = true;
  } catch {
    copied.value = false;
  }
}

onMounted(() => {
  if (!isOwner.value) {
    emit('back');
    return;
  }
  loadStats();
});
</script>

<style scoped>
.page { min-height: 100vh; padding: 24px 16px 48px; display: flex; flex-direction: column; gap: 14px; max-width: 640px; margin: 0 auto; }
.top { display: flex; align-items: center; justify-content: space-between; }
.logo { font-size: 22px; letter-spacing: 0.08em; color: var(--a5-green); font-weight: 700; }
.intro { display: flex; flex-direction: column; gap: 4px; }
.title { margin: 0; font-size: 24px; }
.hint { margin: 0; color: var(--a5-text-muted); font-size: 14px; line-height: 1.5; }
.stats { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
.stat {
  display: flex; flex-direction: column; gap: 2px; padding: 14px 16px;
  border-radius: 20px; border: 1px solid rgba(46, 230, 122, 0.18);
  background: rgba(255, 255, 255, 0.03);
}
.stat__value { font-size: 26px; font-weight: 700; color: var(--a5-green); line-height: 1.1; }
.stat__label { font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--a5-text-muted); }
.row { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-top: 12px; }
.uses { display: flex; flex-direction: column; gap: 6px; }
.uses__label { font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--a5-text-muted); }
.field {
  padding: 10px 12px; border-radius: 14px; border: 1px solid rgba(46, 230, 122, 0.25);
  background: rgba(255, 255, 255, 0.04); color: var(--a5-text); font: inherit; outline: none;
}
.field:focus { border-color: var(--a5-green); }
.field--num { width: 96px; }
.code-box {
  display: flex; flex-direction: column; align-items: flex-start; gap: 10px; margin-top: 16px;
  padding: 16px; border-radius: 20px; border: 1px solid rgba(46, 230, 122, 0.35);
  background: rgba(46, 230, 122, 0.07); box-shadow: 0 0 24px rgba(46, 230, 122, 0.15);
}
.code-box__label { font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--a5-green); }
.code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 20px;
  color: var(--a5-text); word-break: break-all; letter-spacing: 0.04em;
}
.error { margin: 8px 0 0; color: #ff7a7a; font-size: 14px; }
</style>
