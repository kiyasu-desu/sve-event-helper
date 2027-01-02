<script setup lang="ts">
import { computed } from 'vue';
import type { PageName } from '../api/types';
import Icon from './Icon.vue';

const props = defineProps<{
  currentPage: PageName;
  subsCount: number;
  appRoot: string;
}>();

const emit = defineEmits<{
  (e: 'navigate', page: PageName): void;
}>();

const items: Array<{ page: PageName; label: string; icon: 'events' | 'subs' | 'settings'; suffix: string }> = [
  { page: 'events', label: '赛事', icon: 'events', suffix: '' },
  { page: 'subs', label: '订阅', icon: 'subs', suffix: 'subs' },
  { page: 'settings', label: '设置', icon: 'settings', suffix: 'settings' },
];

const activeIndex = computed(() => Math.max(0, items.findIndex((i) => i.page === props.currentPage)));
</script>

<template>
  <nav class="nav-dock mobile-only" aria-label="主导航">
    <div class="nav-dock-track">
      <div
        class="nav-dock-indicator"
        aria-hidden="true"
        :style="{ transform: `translateX(${activeIndex * 100}%)` }"
      />
      <a
        v-for="item in items"
        :key="item.page"
        class="nav-dock-item pressable"
        :class="{ active: currentPage === item.page }"
        :href="`${appRoot}${item.suffix}`"
        :aria-current="currentPage === item.page ? 'page' : undefined"
        @click.prevent="emit('navigate', item.page)"
      >
        <span class="nav-dock-icon">
          <Icon :name="item.icon" :size="20" />
          <span v-if="item.page === 'subs' && subsCount > 0" class="nav-dock-badge tabular">
            {{ subsCount > 99 ? '99+' : subsCount }}
          </span>
        </span>
        <span class="nav-dock-label">{{ item.label }}</span>
      </a>
    </div>
  </nav>
</template>

<style scoped>
.nav-dock {
  position: fixed;
  left: 50%;
  bottom: var(--dock-bottom);
  transform: translateX(-50%);
  z-index: 46;
  width: min(356px, calc(100vw - 28px));
  height: var(--dock-h);
  padding: 5px;
  border-radius: var(--radius-full);
  background: var(--surface-glass-strong);
  border: 1px solid var(--line-strong);
  box-shadow: var(--shadow-e2);
}

@supports (backdrop-filter: blur(18px)) {
  .nav-dock {
    background: var(--surface-glass);
    backdrop-filter: blur(22px) saturate(185%);
    -webkit-backdrop-filter: blur(22px) saturate(185%);
  }
}

.nav-dock-track {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  height: 100%;
}

.nav-dock-indicator {
  position: absolute;
  inset: 0 auto 0 0;
  width: calc(100% / 3);
  border-radius: var(--radius-full);
  background: var(--accent-soft);
  box-shadow: var(--shadow-mark);
  pointer-events: none;
  transition: transform 280ms ease-out;
}

@media (prefers-reduced-motion: no-preference) {
  .nav-dock-indicator {
    transition: transform 320ms linear(0, 0.48 18%, 1.05 42%, 0.98 66%, 1.01 82%, 1);
  }
}

.nav-dock-item {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  border-radius: var(--radius-full);
  color: var(--fg-muted);
  text-decoration: none;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.1;
}

.nav-dock-item.active {
  color: var(--accent-text);
}

.nav-dock-icon {
  position: relative;
  display: grid;
  place-items: center;
}

.nav-dock-badge {
  position: absolute;
  top: -5px;
  right: -12px;
  min-width: 17px;
  height: 17px;
  padding: 0 5px;
  border-radius: var(--radius-full);
  background: var(--accent);
  color: var(--accent-fg);
  font-size: 10px;
  font-weight: 700;
  display: grid;
  place-items: center;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
}

@media (forced-colors: active) {
  .nav-dock {
    border: 1px solid CanvasText;
  }
  .nav-dock-indicator {
    border: 1px solid Highlight;
  }
}
</style>
