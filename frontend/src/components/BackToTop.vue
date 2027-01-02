<script setup lang="ts">
import Icon from './Icon.vue';

defineProps<{
  visible: boolean;
  raised: boolean;
}>();

const emit = defineEmits<{
  (e: 'click'): void;
}>();
</script>

<template>
  <Transition name="page-fade">
    <button
      v-if="visible"
      id="backToTop"
      type="button"
      class="back-top pressable"
      :class="{ raised }"
      aria-label="返回顶部"
      @click="emit('click')"
    >
      <Icon name="arrow-up" :size="20" />
    </button>
  </Transition>
</template>

<style scoped>
.back-top {
  position: fixed;
  right: calc(16px + env(safe-area-inset-right, 0px));
  bottom: calc(var(--dock-h) + var(--dock-bottom) + 14px);
  z-index: 42;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 1px solid var(--line-strong);
  background: var(--surface-glass-strong);
  color: var(--accent-text);
  box-shadow: var(--shadow-e2);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease;
}

@supports (backdrop-filter: blur(14px)) {
  .back-top {
    background: var(--surface-glass);
    backdrop-filter: blur(18px) saturate(160%);
    -webkit-backdrop-filter: blur(18px) saturate(160%);
  }
}

.back-top.raised {
  transform: translateY(-92px);
}

@media (min-width: 960px) {
  .back-top {
    bottom: 24px;
    right: 26px;
  }
}
</style>
