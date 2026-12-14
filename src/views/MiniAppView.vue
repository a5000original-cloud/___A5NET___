<template>
  <main class="mini">
    <header class="bar">
      <GlassButton shape="pill" @click="emit('back')">Назад</GlassButton>
      <div class="ident">
        <span class="ident__title">{{ app?.title ?? 'Приложение' }}</span>
        <span v-if="app" class="ident__kind">{{ app.kind === 'internal' ? 'встроенное' : 'внешний сайт' }}</span>
      </div>
    </header>

    <p v-if="error" class="error">{{ error }}</p>

    <div v-if="app" class="body">
      <component :is="internalComponent" v-if="internalComponent" />
      <div v-else class="frame-wrap">
        <iframe
          v-if="app.url"
          :src="app.url"
          class="frame"
          :title="app.title"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
          referrerpolicy="no-referrer"
          loading="lazy"
        />
        <p class="hint">
          Если сайт не открылся, он запрещает встраивание.
          <a v-if="app.url" :href="app.url" target="_blank" rel="noreferrer noopener">Открыть в новой вкладке</a>
        </p>
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, type Component } from 'vue';
import GlassButton from '../components/GlassButton.vue';
import NotesApp from '../components/apps/NotesApp.vue';
import FocusApp from '../components/apps/FocusApp.vue';
import { loadApp, type MiniApp } from '../api';

const props = defineProps<{ slug: string }>();
const emit = defineEmits<{ (e: 'back'): void }>();

const INTERNAL: Record<string, Component> = {
  notes: NotesApp,
  focus: FocusApp,
};

const app = ref<MiniApp | null>(null);
const error = ref('');

const internalComponent = computed<Component | null>(() =>
  app.value ? INTERNAL[app.value.slug] ?? null : null,
);

async function load() {
  error.value = '';
  try {
    app.value = await loadApp(props.slug);
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Приложение не открылось.';
  }
}

onMounted(load);
</script>

<style scoped>
.mini {
  min-height: 100vh; min-height: 100dvh; display: flex; flex-direction: column;
  gap: 14px; padding: 18px 16px calc(24px + env(safe-area-inset-bottom)); max-width: 760px; margin: 0 auto;
}
.bar { display: flex; align-items: center; gap: 12px; }
.ident { display: flex; flex-direction: column; min-width: 0; }
.ident__title { font-weight: 600; }
.ident__kind { font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--a5-text-muted); }
.body { flex: 1; display: flex; flex-direction: column; min-height: 0; }
.frame-wrap { flex: 1; display: flex; flex-direction: column; gap: 10px; min-height: 60vh; }
.frame {
  flex: 1; width: 100%; min-height: 60vh; border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 24px;
  background: #0b0f0c;
}
.error { margin: 0; color: #ff8a8a; font-size: 14px; }
.hint { margin: 0; color: var(--a5-text-muted); font-size: 13px; line-height: 1.5; }
.hint a { color: var(--a5-mint); }
</style>
