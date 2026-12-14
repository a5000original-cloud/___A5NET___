<template>
  <main class="page">
    <h1 class="logo">A5NET</h1>
    <p class="hint">Закрытая сеть. Нужен код приглашения.</p>

    <GlassCard label="Вход">
      <form class="form" @submit.prevent="submit">
        <input v-model="code" class="field" placeholder="Код приглашения" autocomplete="off" required />
        <input v-model="handle" class="field" placeholder="Ник (латиница, цифры, _)" autocomplete="username" required />
        <input v-model="name" class="field" placeholder="Имя" required />
        <GlassButton shape="pill" :active="true" type="submit">
          {{ busy ? 'Входим…' : 'Войти' }}
        </GlassButton>
        <p v-if="error" class="error">{{ error }}</p>
      </form>
    </GlassCard>
  </main>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import GlassButton from '../components/GlassButton.vue';
import GlassCard from '../components/GlassCard.vue';
import { api, saveToken } from '../api';

const emit = defineEmits<{ (e: 'joined'): void }>();

const code = ref('');
const handle = ref('');
const name = ref('');
const busy = ref(false);
const error = ref('');

async function submit() {
  busy.value = true;
  error.value = '';
  try {
    const res = await api<{ token: string }>('POST', '/api/join', {
      code: code.value,
      handle: handle.value,
      name: name.value,
    });
    saveToken(res.token);
    emit('joined');
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не получилось войти.';
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.page { min-height: 100vh; padding: 48px 20px; display: flex; flex-direction: column; gap: 12px; max-width: 420px; margin: 0 auto; }
.logo { margin: 0; font-size: 32px; letter-spacing: 0.08em; color: var(--a5-green); }
.hint { margin: 0 0 12px; color: var(--a5-text-muted); }
.form { display: flex; flex-direction: column; gap: 12px; }
.field {
  padding: 14px 16px; border-radius: 16px; border: 1px solid rgba(46, 230, 122, 0.25);
  background: rgba(255, 255, 255, 0.04); color: var(--a5-text); font: inherit; outline: none;
}
.field:focus { border-color: var(--a5-green); box-shadow: 0 0 16px rgba(46, 230, 122, 0.25); }
.error { margin: 0; color: #ff7a7a; font-size: 14px; }
</style>
