<script setup lang="ts">
import type { PageName } from '../api/types';
import Icon from './Icon.vue';

defineProps<{
  currentPage: PageName;
  subsCount: number;
  collapsed: boolean;
  appRoot: string;
  repoUrl: string;
  showLogout: boolean;
}>();

const emit = defineEmits<{
  (e: 'navigate', page: PageName): void;
  (e: 'toggle-collapse'): void;
  (e: 'logout'): void;
}>();

const items: Array<{ page: PageName; label: string; icon: 'events' | 'subs' | 'settings'; suffix: string }> = [
  { page: 'events', label: '赛事列表', icon: 'events', suffix: '' },
  { page: 'subs', label: '自动报名订阅', icon: 'subs', suffix: 'subs' },
  { page: 'settings', label: '设置', icon: 'settings', suffix: 'settings' },
];
</script>

<template>
  <aside class="nav-sidebar desktop-only" :class="{ collapsed }" aria-label="侧栏导航">
    <div class="sidebar-top">
      <div v-if="!collapsed" class="sidebar-brand">
        <span class="brand-dot" aria-hidden="true" />
        <span class="brand-name">SVE 助手</span>
      </div>
      <button
        type="button"
        class="btn btn-ghost sidebar-toggle pressable"
        :aria-label="collapsed ? '展开侧栏' : '折叠侧栏'"
        @click="emit('toggle-collapse')"
      >
        <Icon name="sidebar" :size="18" />
      </button>
    </div>

    <nav class="sidebar-links">
      <a
        v-for="item in items"
        :key="item.page"
        class="sidebar-item pressable"
        :class="{ active: currentPage === item.page }"
        :href="`${appRoot}${item.suffix}`"
        :aria-current="currentPage === item.page ? 'page' : undefined"
        :title="collapsed ? item.label : undefined"
        @click.prevent="emit('navigate', item.page)"
      >
        <span class="sidebar-rail" aria-hidden="true" />
        <Icon :name="item.icon" :size="19" />
        <span v-if="!collapsed" class="sidebar-text">{{ item.label }}</span>
        <span v-if="!collapsed && item.page === 'subs' && subsCount > 0" class="sidebar-badge tabular">
          {{ subsCount > 99 ? '99+' : subsCount }}
        </span>
      </a>
    </nav>

    <div class="sidebar-bottom">
      <a
        v-if="repoUrl"
        id="projectGithub"
        class="btn btn-ghost sidebar-icon-btn pressable"
        :href="repoUrl"
        target="_self"
        rel="noreferrer"
        aria-label="打开项目 GitHub 仓库"
      >
        <Icon name="github" :size="20" />
      </a>
      <button
        v-if="showLogout && !collapsed"
        type="button"
        class="btn btn-ghost btn-sm sidebar-logout pressable"
        @click="emit('logout')"
      >
        <Icon name="logout" :size="16" />
        <span>退出登录</span>
      </button>
      <button
        v-else-if="showLogout"
        type="button"
        class="btn btn-ghost sidebar-icon-btn pressable"
        aria-label="退出登录"
        @click="emit('logout')"
      >
        <Icon name="logout" :size="18" />
      </button>
    </div>
  </aside>
</template>

<style scoped>
.nav-sidebar {
  flex: none;
  flex-direction: column;
  width: var(--sidebar-w);
  height: 100vh;
  height: 100dvh;
  position: sticky;
  top: 0;
  padding: 16px 12px;
  background: var(--surface-card);
  border-right: 1px solid var(--line);
  transition: width 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.nav-sidebar.collapsed {
  width: var(--sidebar-w-collapsed);
  padding: 16px 10px;
}

.sidebar-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 18px;
  padding: 0 4px;
}

.collapsed .sidebar-top {
  justify-content: center;
}

.sidebar-brand {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.brand-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 0 4px var(--accent-soft);
}

.brand-name {
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.02em;
  white-space: nowrap;
}

.sidebar-toggle {
  width: 36px;
  min-height: 36px;
  padding: 0;
}

.sidebar-links {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sidebar-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 11px 12px;
  border-radius: 14px;
  color: var(--fg-muted);
  text-decoration: none;
  font-weight: 600;
  font-size: 14px;
  white-space: nowrap;
  overflow: hidden;
}

.collapsed .sidebar-item {
  justify-content: center;
  padding: 11px 0;
}

.sidebar-item:hover {
  background: var(--surface-block);
  color: var(--fg);
}

.sidebar-item.active {
  background: var(--accent-soft);
  color: var(--accent-text);
}

.sidebar-rail {
  position: absolute;
  left: 3px;
  top: 50%;
  width: 3.5px;
  height: 0;
  border-radius: var(--radius-full);
  background: var(--accent);
  transform: translateY(-50%);
  transition: height 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

.sidebar-item.active .sidebar-rail {
  height: 20px;
}

.sidebar-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sidebar-badge {
  padding: 2px 7px;
  border-radius: var(--radius-full);
  background: var(--accent);
  color: var(--accent-fg);
  font-size: 11px;
  font-weight: 700;
}

.sidebar-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}

.collapsed .sidebar-bottom {
  flex-direction: column;
  justify-content: center;
}

.sidebar-icon-btn {
  width: 40px;
  min-height: 40px;
  padding: 0;
}

.sidebar-logout:hover {
  color: var(--err);
  background: var(--err-fill);
}
</style>
