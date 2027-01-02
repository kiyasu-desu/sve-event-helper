<script setup lang="ts">
import Icon from './Icon.vue';

defineProps<{
  visible: boolean;
  accountCount: number;
  tourCount: number;
  running: boolean;
  activeAction: 'enroll' | 'cancel' | null;
}>();

const emit = defineEmits<{
  (e: 'enroll'): void;
  (e: 'cancel'): void;
  (e: 'clear'): void;
}>();
</script>

<template>
  <Transition name="float-bar">
    <div v-if="visible" class="batch-bar" role="region" aria-label="批量操作">
      <div class="batch-bar-meta tabular">
        <b>{{ accountCount }}</b> 账号 × <b>{{ tourCount }}</b> 赛事
      </div>
      <div class="batch-bar-actions">
        <button
          id="btnBatch"
          type="button"
          class="btn btn-primary btn-sm pressable"
          :disabled="running"
          :aria-label="running && activeAction !== 'cancel' ? '一键报名，提交中' : '一键报名'"
          @click="emit('enroll')"
        >
          {{ running && activeAction !== 'cancel' ? '报名中…' : '一键报名' }}
        </button>
        <button
          id="btnBatchCancel"
          type="button"
          class="btn btn-danger-solid btn-sm pressable"
          :disabled="running"
          :aria-label="running && activeAction === 'cancel' ? '一键取消，提交中' : '一键取消'"
          @click="emit('cancel')"
        >
          {{ running && activeAction === 'cancel' ? '取消中…' : '一键取消' }}
        </button>
        <button
          type="button"
          class="btn btn-ghost btn-sm batch-clear pressable"
          :disabled="running"
          aria-label="清空赛事勾选"
          title="清空赛事勾选"
          @click="emit('clear')"
        >
          <Icon name="close" :size="16" />
        </button>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.batch-bar {
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  bottom: calc(var(--dock-h) + var(--dock-bottom) + 12px);
  z-index: 45;
  width: min(480px, calc(100vw - 24px));
  padding: 10px 10px 10px 14px;
  border-radius: 22px;
  background: var(--surface-glass-strong);
  border: 1px solid var(--line-strong);
  box-shadow: var(--shadow-e2);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

@supports (backdrop-filter: blur(18px)) {
  .batch-bar {
    background: var(--surface-glass);
    backdrop-filter: blur(22px) saturate(185%);
    -webkit-backdrop-filter: blur(22px) saturate(185%);
  }
}

@media (min-width: 960px) {
  .batch-bar {
    bottom: 22px;
  }
}

.batch-bar-meta {
  font-size: 13px;
  font-weight: 600;
  color: var(--fg);
  white-space: nowrap;
}

.batch-bar-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.batch-clear {
  width: 34px;
  padding: 0;
  border-radius: 50%;
}
</style>
