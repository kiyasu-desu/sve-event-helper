<script setup lang="ts">
import { computed } from 'vue';
import type { AccountRow, AccountSelectState } from '../api/types';
import Icon from './Icon.vue';

const props = defineProps<{
  activeAccount: AccountRow | null;
  accountId: string | null;
  selectState: AccountSelectState;
  selectedCount: number;
  totalCount: number;
}>();

const emit = defineEmits<{
  (e: 'open-sheet'): void;
  (e: 'toggle-select-all'): void;
}>();

const nickname = computed(() => {
  if (!props.activeAccount) return '未登录';
  return props.activeAccount.nickname || props.activeAccount.name || '未命名账号';
});

const selectLabel = computed(() => {
  if (props.totalCount === 0) return '全选';
  if (props.selectState === 'all') return `已全选 ${props.totalCount}`;
  if (props.selectState === 'partial') return `已选 ${props.selectedCount}/${props.totalCount}`;
  return '全选';
});
</script>

<template>
  <div class="account-hero bento-card">
    <button
      id="activeAcct"
      type="button"
      class="hero-main pressable"
      aria-haspopup="dialog"
      @click="emit('open-sheet')"
    >
      <span class="hero-avatar" aria-hidden="true">
        <Icon name="users" :size="18" />
      </span>
      <span class="hero-info">
        <span class="hero-label-row">
          <span id="activeAcctLabel" class="hero-kicker">当前账号</span>
          <span v-if="activeAccount?.profile_refreshing" class="pill pill-bookable hero-mini-pill">刷新中</span>
        </span>
        <span id="activeIdentity" class="hero-identity">
          <span id="activeNickname" class="hero-name" :title="nickname">{{ nickname }}</span>
          <span v-if="activeAccount && accountId" id="activeUid" class="hero-uid tabular">({{ accountId }})</span>
        </span>
      </span>
      <span class="hero-chevron" aria-hidden="true">
        <Icon name="chevron-right" :size="18" />
      </span>
    </button>

    <button
      type="button"
      class="hero-select-all btn btn-sm pressable"
      :class="{
        'btn-primary': selectState === 'all',
        'btn-soft': selectState === 'partial',
      }"
      :disabled="totalCount === 0"
      :aria-pressed="selectState === 'all'"
      :aria-label="selectState === 'all' ? '取消全选账号' : '全选账号'"
      @click="emit('toggle-select-all')"
    >
      <Icon :name="selectState === 'all' ? 'check' : 'users'" :size="14" />
      <span class="tabular">{{ selectLabel }}</span>
    </button>
  </div>
</template>

<style scoped>
.account-hero {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 10px 10px 10px;
  background: linear-gradient(135deg, var(--accent-surface) 0%, var(--surface-card) 62%);
}

.hero-main {
  flex: 1;
  min-width: 0;
  appearance: none;
  border: 0;
  background: transparent;
  color: inherit;
  padding: 4px 6px;
  border-radius: 16px;
  display: flex;
  align-items: center;
  gap: 10px;
  text-align: left;
  cursor: pointer;
}

.hero-main:hover {
  background: var(--accent-softer);
}

.hero-avatar {
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 13px;
  background: var(--accent-soft);
  color: var(--accent-text);
  display: grid;
  place-items: center;
}

.hero-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.hero-label-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.hero-kicker {
  font-size: 11px;
  font-weight: 600;
  color: var(--fg-dim);
}

.hero-mini-pill {
  padding: 1px 6px;
  font-size: 10px;
}

.hero-identity {
  display: flex;
  align-items: baseline;
  gap: 4px;
  min-width: 0;
}

.hero-name {
  font-size: 15px;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hero-uid {
  flex: none;
  font-size: 12px;
  font-weight: 600;
  color: var(--fg-muted);
}

.hero-chevron {
  flex: none;
  color: var(--fg-dim);
  display: grid;
  place-items: center;
}

.hero-select-all {
  flex: none;
  min-height: 38px;
  padding: 6px 11px;
  border-radius: var(--radius-full);
  font-size: 12px;
}
</style>
