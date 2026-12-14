<template>
  <main class="stage">
    <h1 class="title">A5NET</h1>
    <p class="subtitle">Этап 2: каркас проекта</p>

    <GlassCard label="Кнопки">
      <div class="row">
        <GlassButton shape="pill" :active="true">Лента</GlassButton>
        <GlassButton shape="pill">Видео</GlassButton>
        <GlassButton shape="rounded">Пульт</GlassButton>
        <GlassButton shape="circle">+</GlassButton>
      </div>
    </GlassCard>
  </main>
</template>

<script setup lang="ts">
import GlassButton from './components/GlassButton.vue';
import GlassCard from './components/GlassCard.vue';
</script>

<style scoped>
.stage {
  min-height: 100vh;
  padding: 32px 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.title { margin: 0; font-size: 28px; color: var(--a5-green); letter-spacing: 0.06em; }
.subtitle { margin: 0; color: var(--a5-text-muted); }
.row { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
</style>
