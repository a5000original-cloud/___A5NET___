<template>
  <section class="glass-card">
    <header v-if="label" class="glass-card__label">{{ label }}</header>
    <slot />
  </section>
</template>

<script setup lang="ts">
defineProps<{ label?: string }>();
</script>

<style scoped>
.glass-card {
  position: relative;
  padding: 20px;
  border-radius: 28px;
  background: var(--a5-glass-fill);
  backdrop-filter: blur(var(--a5-glass-blur));
  -webkit-backdrop-filter: blur(var(--a5-glass-blur));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.1), var(--a5-glow);
}
.glass-card::before {
  content: '';
  position: absolute;
  inset: -1px;
  border-radius: inherit;
  padding: 1px;
  background: var(--a5-glass-edge);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask-composite: exclude;
  pointer-events: none;
}
.glass-card__label {
  margin-bottom: 12px;
  font-size: 11px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--a5-green);
}
</style>
