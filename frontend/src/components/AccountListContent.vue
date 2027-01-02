<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue';
import type { AccountRow, AccountSelectState, DeletedAccountRow, LoginState } from '../api/types';
import { formatProfileText, WEB_LOGIN_GUIDANCE_TEXT } from '../stores/appStore';
import Icon from './Icon.vue';

const props = defineProps<{
  accounts: AccountRow[];
  deletedAccounts: DeletedAccountRow[];
  pendingCount: number;
  pickedAccounts: Set<string>;
  selectState: AccountSelectState;
  selectedCount: number;
  totalCount: number;
  loginState: LoginState;
  showWebLoginGuidance: boolean;
  connectionError: string;
  accountLabel: (id: string) => string;
  idPrefix?: string;
}>();

const emit = defineEmits<{
  (e: 'add-account'): void;
  (e: 'toggle-select', id: string, checked: boolean): void;
  (e: 'toggle-select-all'): void;
  (e: 'select-account', id: string): void;
  (e: 'refresh-profile', id: string): void;
  (e: 'delete-account', id: string): void;
  (e: 'restore-account', id: string, version: number): void;
}>();

const selectAllRef = ref<HTMLInputElement | null>(null);

watchEffect(() => {
  if (selectAllRef.value) {
    selectAllRef.value.indeterminate = props.selectState === 'partial';
  }
});

const selectText = computed(() => {
  if (props.totalCount === 0) return '暂无账号';
  if (props.selectState === 'all') return `取消全选 (${props.selectedCount}/${props.totalCount})`;
  return `全选账号 (${props.selectedCount}/${props.totalCount})`;
});
</script>

<template>
  <div class="acct-content">
    <button
      :id="idPrefix ? `${idPrefix}BtnLogin` : 'btnLogin'"
      type="button"
      class="btn btn-primary acct-add-btn pressable"
      @click="emit('add-account')"
    >
      <Icon name="plus" :size="16" />
      <span>新增账号</span>
    </button>

    <div v-if="loginState.running" class="fl-banner fl-banner-info" role="status">
      {{ loginState.message || '正在登录…' }}
    </div>
    <div v-else-if="loginState.ok" class="fl-banner fl-banner-ok" role="status">
      {{ loginState.message }}
    </div>
    <div v-else-if="loginState.error" class="fl-banner fl-banner-err" role="status">
      {{ loginState.error }}
    </div>
    <div v-else-if="loginState.notice" class="fl-banner fl-banner-info" role="status">
      {{ loginState.notice }}
    </div>
    <div v-else-if="showWebLoginGuidance" class="fl-banner fl-banner-info" role="status">
      {{ WEB_LOGIN_GUIDANCE_TEXT }}
    </div>

    <div v-if="connectionError" class="fl-banner fl-banner-err" role="status">
      {{ connectionError }}
    </div>

    <div class="acct-toolbar">
      <label class="select-all-row">
        <input
          ref="selectAllRef"
          type="checkbox"
          class="fl-check"
          :checked="selectState === 'all'"
          :disabled="totalCount === 0"
          :aria-label="selectText"
          @change="emit('toggle-select-all')"
        />
        <span class="select-all-label tabular">{{ selectText }}</span>
      </label>
      <span class="dim">勾选参与批量操作</span>
    </div>

    <div class="acct-cards">
      <TransitionGroup name="card-list">
        <div v-for="a in accounts" :key="a.account_id" class="bento-block acct-card" :class="{ active: a.active }">
          <div class="acct-top">
            <input
              type="checkbox"
              class="fl-check acct-pick"
              :checked="pickedAccounts.has(String(a.account_id))"
              :aria-label="`勾选 ${accountLabel(a.account_id)} 参与批量操作`"
              @change="emit('toggle-select', String(a.account_id), ($event.target as HTMLInputElement).checked)"
            />
            <div class="acct-meta">
              <div class="acct-name-row">
                <span class="acct-name">{{ a.nickname || a.name }}</span>
                <span v-if="a.active" class="pill pill-mine">当前</span>
              </div>
              <div class="dim tabular">UID {{ a.account_id }}</div>
              <div class="dim acct-profile-text">{{ formatProfileText(a) }}</div>
            </div>
            <button
              v-if="!a.active"
              type="button"
              class="btn btn-ok-soft btn-sm pressable acct-switch"
              @click="emit('select-account', String(a.account_id))"
            >
              切换
            </button>
          </div>
          <div class="acct-actions">
            <button
              type="button"
              class="btn btn-soft btn-sm pressable"
              :disabled="a.profile_refreshing"
              @click="emit('refresh-profile', String(a.account_id))"
            >
              <Icon name="refresh" :size="14" />
              <span>{{ a.profile_refreshing ? '刷新中…' : '刷新资料' }}</span>
            </button>
            <button
              type="button"
              class="btn btn-danger btn-sm pressable"
              @click="emit('delete-account', String(a.account_id))"
            >
              <Icon name="trash" :size="14" />
              <span>删除</span>
            </button>
          </div>
        </div>
      </TransitionGroup>

      <div v-if="!accounts.length" class="acct-empty muted">
        还没有账号，点击上方「新增账号」登录。
      </div>
    </div>

    <div v-if="pendingCount" class="fl-banner fl-banner-info">
      有 {{ Number(pendingCount) }} 项旧数据等待身份核对，原件已保留，未自动报名。请查看受保护的迁移报告。
    </div>

    <details v-if="deletedAccounts.length" class="deleted-group bento-block">
      <summary class="deleted-summary">已删除账号（历史保留 · {{ deletedAccounts.length }}）</summary>
      <div class="deleted-list">
        <div v-for="d in deletedAccounts" :key="d.account_id" class="deleted-row">
          <span class="muted deleted-label">{{ d.label }}</span>
          <button
            type="button"
            class="btn btn-soft btn-sm pressable"
            @click="emit('restore-account', d.account_id, d.version)"
          >
            重新登录恢复
          </button>
        </div>
      </div>
    </details>
  </div>
</template>

<style scoped>
.acct-content {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.acct-add-btn {
  width: 100%;
  min-height: 44px;
  border-radius: 15px;
}

.acct-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 2px 2px;
  flex-wrap: wrap;
}

.select-all-row {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  min-height: 36px;
}

.select-all-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--fg);
}

.acct-cards {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.acct-card {
  border: 1px solid transparent;
  transition: border-color 180ms ease, background-color 180ms ease;
}

.acct-card.active {
  background: var(--accent-softer);
  border-color: color-mix(in oklab, var(--accent) 30%, transparent);
}

.acct-top {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 10px;
  align-items: start;
}

.acct-pick {
  margin-top: 2px;
}

.acct-meta {
  min-width: 0;
  overflow-wrap: anywhere;
}

.acct-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.acct-name {
  font-size: 14.5px;
  font-weight: 700;
}

.acct-profile-text {
  margin-top: 2px;
  line-height: 1.4;
}

.acct-switch {
  min-width: 56px;
}

.acct-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
  padding-left: 30px;
}

.acct-empty {
  text-align: center;
  padding: 18px 10px;
}

.deleted-group {
  padding: 10px 12px;
}

.deleted-summary {
  cursor: pointer;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--fg-muted);
}

.deleted-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
}

.deleted-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.deleted-label {
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
