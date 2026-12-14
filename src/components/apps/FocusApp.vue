<template>
  <section class="focus">
    <p class="mode">{{ mode === 'focus' ? 'Работа' : 'Перерыв' }}</p>
    <p class="clock">{{ clock }}</p>
    <div class="row">
      <GlassButton shape="pill" :active="running" @click="toggle">{{ running ? 'Пауза' : 'Старт' }}</GlassButton>
      <GlassButton shape="pill" :active="false" @click="reset">Сброс</GlassButton>
      <GlassButton shape="pill" :active="false" @click="switchMode">
        {{ mode === 'focus' ? 'На перерыв' : 'К работе' }}
      </GlassButton>
    </div>
    <p class="hint">Таймер идёт в этой вкладке. После нуля режим переключается сам.</p>
  </section>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import GlassButton from '../GlassButton.vue';

const FOCUS_SECONDS = 25 * 60;
const BREAK_SECONDS = 5 * 60;

const mode = ref<'focus' | 'break'>('focus');
const left = ref(FOCUS_SECONDS);
const running = ref(false);
let timer: ReturnType<typeof setInterval> | null = null;

const clock = computed(() => {
  const minutes = Math.floor(left.value / 60);
  const seconds = left.value % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
});

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
  running.value = false;
}

function tick() {
  if (left.value > 0) {
    left.value -= 1;
    return;
  }
  stop();
  switchMode();
}

function toggle() {
  if (running.value) {
    stop();
    return;
  }
  running.value = true;
  timer = setInterval(tick, 1000);
}

function switchMode() {
  stop();
  mode.value = mode.value === 'focus' ? 'break' : 'focus';
  left.value = mode.value === 'focus' ? FOCUS_SECONDS : BREAK_SECONDS;
}

function reset() {
  stop();
  left.value = mode.value === 'focus' ? FOCUS_SECONDS : BREAK_SECONDS;
}

onUnmounted(stop);
</script>

<style scoped>
.focus { display: flex; flex-direction: column; align-items: flex-start; gap: 14px; }
.mode { margin: 0; font-size: 12px; letter-spacing: 0.16em; text-transform: uppercase; color: var(--a5-green); }
.clock { margin: 0; font-size: 64px; font-weight: 700; letter-spacing: 0.02em; font-variant-numeric: tabular-nums; }
.row { display: flex; flex-wrap: wrap; gap: 10px; }
.hint { margin: 0; color: var(--a5-text-muted); font-size: 13px; line-height: 1.5; }
</style>
