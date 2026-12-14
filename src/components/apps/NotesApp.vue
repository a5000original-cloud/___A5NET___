<template>
  <section class="notes">
    <form class="composer" @submit.prevent="add">
      <textarea v-model="draft" class="field" rows="3" maxlength="600" placeholder="Новая заметка" />
      <GlassButton shape="pill" :active="true" type="submit" :disabled="!draft.trim()">Сохранить</GlassButton>
    </form>

    <ul v-if="notes.length" class="list">
      <li v-for="note in notes" :key="note.id" class="note">
        <p class="note__text">{{ note.text }}</p>
        <div class="note__foot">
          <span class="note__date">{{ note.date }}</span>
          <GlassButton shape="pill" :active="false" @click="remove(note.id)">Удалить</GlassButton>
        </div>
      </li>
    </ul>
    <p v-else class="muted">Пока пусто. Заметки хранятся только на этом устройстве.</p>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import GlassButton from '../GlassButton.vue';

interface Note {
  id: string;
  text: string;
  date: string;
}

const STORAGE_KEY = 'a5net.notes.v1';

const notes = ref<Note[]>([]);
const draft = ref('');

function read(): Note[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is Note =>
        !!item &&
        typeof item === 'object' &&
        typeof (item as Note).id === 'string' &&
        typeof (item as Note).text === 'string' &&
        typeof (item as Note).date === 'string',
    );
  } catch {
    return [];
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notes.value));
  } catch {
    // Без доступа к хранилищу приложение остаётся рабочим до перезагрузки.
  }
}

function add() {
  const text = draft.value.trim();
  if (!text) return;
  notes.value = [
    {
      id: `${Date.now()}-${notes.value.length}`,
      text,
      date: new Date().toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }),
    },
    ...notes.value,
  ];
  draft.value = '';
  save();
}

function remove(id: string) {
  notes.value = notes.value.filter((note) => note.id !== id);
  save();
}

onMounted(() => {
  notes.value = read();
});
</script>

<style scoped>
.notes { display: flex; flex-direction: column; gap: 14px; }
.composer { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
.field {
  width: 100%; padding: 12px 14px; border-radius: 18px; color: var(--a5-text); resize: vertical;
  border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.05);
  font: inherit;
}
.list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.note {
  padding: 14px 16px; border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.04);
}
.note__text { margin: 0; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
.note__foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 10px; }
.note__date { font-size: 12px; color: var(--a5-text-muted); }
.muted { margin: 0; color: var(--a5-text-muted); font-size: 14px; }
</style>
