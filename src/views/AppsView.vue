<template>
  <main class="page">
    <header class="top">
      <span class="logo">A5NET</span>
      <GlassButton shape="pill" @click="emit('back')">К ленте</GlassButton>
    </header>

    <div class="intro">
      <h1 class="title">Приложения</h1>
      <p class="hint">Открываются на весь экран, как отдельные приложения внутри сети.</p>
    </div>

    <input v-model="query" class="field" maxlength="40" placeholder="Поиск приложения" />

    <p v-if="error" class="error">{{ error }}</p>

    <div v-if="filtered.length" class="grid">
      <button
        v-for="app in filtered"
        :key="app.slug"
        type="button"
        class="tile"
        :style="{ '--tile-hue': String(app.accent) }"
        @click="emit('open', app.slug)"
      >
        <span class="tile__icon">{{ app.glyph }}</span>
        <span class="tile__title">{{ app.title }}</span>
        <span class="tile__subtitle">{{ app.subtitle }}</span>
        <span class="tile__kind">{{ app.kind === 'internal' ? 'в A5NET' : 'сайт' }}</span>
      </button>
    </div>
    <p v-else-if="loaded" class="muted">Ничего не нашлось.</p>
  </main>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import GlassButton from '../components/GlassButton.vue';
import { loadApps, type MiniApp } from '../api';

const emit = defineEmits<{ (e: 'back'): void; (e: 'open', slug: string): void }>();

const apps = ref<MiniApp[]>([]);
const query = ref('');
const error = ref('');
const loaded = ref(false);

const filtered = computed(() => {
  const needle = query.value.trim().toLowerCase();
  if (!needle) return apps.value;
  return apps.value.filter(
    (app) => app.title.toLowerCase().includes(needle) || app.subtitle.toLowerCase().includes(needle),
  );
});

async function load() {
  error.value = '';
  try {
    apps.value = await loadApps();
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не получилось загрузить приложения.';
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
.intro { display: flex; flex-direction: column; gap: 6px; }
.title { margin: 0; font-size: 26px; }
.hint { margin: 0; color: var(--a5-text-muted); font-size: 14px; line-height: 1.5; }
.field {
  width: 100%; padding: 12px 14px; border-radius: 16px; color: var(--a5-text);
  border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.04);
}
.error { margin: 0; color: #ff8a8a; font-size: 14px; }
.muted { margin: 0; color: var(--a5-text-muted); font-size: 14px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; }
.tile {
  display: flex; flex-direction: column; gap: 6px; align-items: flex-start; text-align: left;
  padding: 16px; border-radius: 26px; color: var(--a5-text); cursor: pointer;
  border: 1px solid hsla(var(--tile-hue), 80%, 70%, 0.35);
  background:
    radial-gradient(120% 90% at 15% 0%, hsla(var(--tile-hue), 90%, 65%, 0.22), transparent 60%),
    rgba(255, 255, 255, 0.05);
  backdrop-filter: blur(var(--a5-glass-blur));
  -webkit-backdrop-filter: blur(var(--a5-glass-blur));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 10px 30px hsla(var(--tile-hue), 80%, 40%, 0.18);
  transition: transform 0.15s ease, border-color 0.15s ease;
}
.tile:active { transform: scale(0.98); }
.tile:hover { border-color: hsla(var(--tile-hue), 90%, 75%, 0.6); }
.tile__icon {
  width: 46px; height: 46px; border-radius: 16px; display: flex; align-items: center; justify-content: center;
  font-weight: 700; font-size: 20px; color: #06110c;
  background: linear-gradient(135deg, hsl(var(--tile-hue), 85%, 70%), hsl(calc(var(--tile-hue) + 35), 85%, 78%));
}
.tile__title { font-weight: 600; }
.tile__subtitle { font-size: 12px; color: var(--a5-text-muted); line-height: 1.4; }
.tile__kind { font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: hsla(var(--tile-hue), 85%, 78%, 0.9); }
</style>
