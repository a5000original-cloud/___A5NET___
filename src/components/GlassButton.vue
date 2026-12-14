<template>
  <button
    type="button"
    class="glass-btn"
    :class="[`glass-btn--${shape}`, { 'glass-btn--active': active }]"
    :aria-pressed="active ? 'true' : undefined"
  >
    <slot />
  </button>
</template>

<script setup lang="ts">
defineProps<{
  shape?: 'pill' | 'rounded' | 'circle';
  active?: boolean;
}>();
</script>

<style scoped>
.glass-btn {
  position: relative;
  padding: 12px 20px;
  color: var(--a5-text);
  background: var(--a5-glass-fill);
  backdrop-filter: blur(var(--a5-glass-blur));
  -webkit-backdrop-filter: blur(var(--a5-glass-blur));
  border: 1px solid transparent;
  background-clip: padding-box;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12), var(--a5-glow);
  transition: transform 200ms ease, box-shadow 200ms ease;
  cursor: pointer;
}
.glass-btn::before {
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
.glass-btn:active { transform: scale(0.97); }
.glass-btn:disabled { opacity: 0.45; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08); cursor: not-allowed; }
.glass-btn:disabled:active { transform: none; }
.glass-btn--pill { border-radius: 999px; }
.glass-btn--rounded { border-radius: 20px; }
.glass-btn--circle { border-radius: 50%; width: 64px; height: 64px; padding: 0; }
.glass-btn--active { box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 0 28px rgba(46, 230, 122, 0.35); }
</style>
