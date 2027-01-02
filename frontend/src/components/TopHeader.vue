<script setup lang="ts">
import { computed } from 'vue';
import type { PageName } from '../api/types';

const props = defineProps<{
  currentPage: PageName;
  clock: string;
  offline: boolean;
  remoteOn: boolean;
  agentOk?: boolean;
}>();

const title = computed(() => {
  if (props.currentPage === 'subs') return '订阅监控';
  if (props.currentPage === 'settings') return '设置';
  return '赛事';
});

const statusTitle = computed(() => {
  if (props.offline) return '连接异常';
  if (props.remoteOn) return props.agentOk ? '服务器代理在线' : '服务器连接待确认';
  return '本机运行';
});

const statusClass = computed(() => {
  if (props.offline) return 'err';
  if (props.remoteOn) return props.agentOk ? 'ok' : 'warn';
  return 'ok';
});
</script>

<template>
  <header class="top-header">
    <h1 id="appTitle" tabindex="-1" class="header-title">{{ title }}</h1>
    <div class="header-right">
      <span class="header-status-pill" :title="statusTitle">
        <span class="status-dot" :class="statusClass" aria-hidden="true" />
        <span class="desktop-status-text">{{ statusTitle }}</span>
      </span>
      <span id="clock" class="header-clock tabular">{{ clock }}</span>
    </div>
  </header>
</template>

<style scoped>
.top-header {
  position: sticky;
  top: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: var(--header-h);
  padding: calc(8px + env(safe-area-inset-top, 0px)) max(16px, env(safe-area-inset-right, 0px)) 8px
    max(16px, env(safe-area-inset-left, 0px));
  background: var(--surface-page);
}

@supports (backdrop-filter: blur(12px)) {
  .top-header {
    background: color-mix(in oklab, var(--surface-page) 84%, transparent);
    backdrop-filter: blur(16px) saturate(150%);
    -webkit-backdrop-filter: blur(16px) saturate(150%);
  }
}

.header-title {
  margin: 0;
  font-size: 24px;
  font-weight: 750;
  letter-spacing: -0.03em;
  line-height: 1.15;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.header-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: var(--radius-full);
  background: var(--surface-card);
  border: 1px solid var(--line);
  font-size: 12px;
  font-weight: 600;
  color: var(--fg-muted);
}

.desktop-status-text {
  display: none;
}

@media (min-width: 640px) {
  .desktop-status-text {
    display: inline;
  }
}

@media (min-width: 960px) {
  .top-header {
    padding: 16px 28px 8px;
  }
  .header-title {
    font-size: 28px;
  }
}

.header-clock {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--fg-dim);
}
</style>
