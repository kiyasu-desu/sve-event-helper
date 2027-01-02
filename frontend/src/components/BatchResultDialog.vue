<script setup lang="ts">
import { ref, watch } from 'vue';
import type { BatchResultState } from '../stores/overlay';
import { closeDialogSmoothly } from '../stores/overlay';
import Icon from './Icon.vue';

const props = defineProps<{
  result: BatchResultState | null;
}>();

const emit = defineEmits<{
  (e: 'request-close'): void;
}>();

const dialogRef = ref<HTMLDialogElement | null>(null);
const displayResult = ref<BatchResultState | null>(props.result);

watch(
  () => props.result,
  async (val) => {
    const el = dialogRef.value;
    if (val) {
      displayResult.value = val;
      if (!el) return;
      el.removeAttribute('data-closing');
      if (!el.open) {
        if (typeof el.showModal === 'function') el.showModal();
        else el.setAttribute('open', '');
      }
    } else if (el && el.open) {
      await closeDialogSmoothly(el);
      if (!props.result) displayResult.value = null;
    } else {
      displayResult.value = null;
    }
  },
  { flush: 'post' },
);

function statusLabel(r: 'ok' | 'skip' | 'fail' | 'pending'): string {
  const isCancel = displayResult.value?.mode === 'cancel';
  if (r === 'ok') return '成功';
  if (r === 'skip') return isCancel ? '跳过' : '已报名，跳过';
  if (r === 'fail') return '失败';
  return '待确认';
}

function statusClass(r: 'ok' | 'skip' | 'fail' | 'pending'): string {
  if (r === 'ok') return 'pill-open';
  if (r === 'skip') return 'pill-other';
  if (r === 'fail') return 'pill-fail';
  return 'pill-full';
}

function onCancel(e: Event): void {
  e.preventDefault();
  emit('request-close');
}

function onBackdropClick(e: MouseEvent): void {
  if (e.target === dialogRef.value) emit('request-close');
}
</script>

<template>
  <dialog
    id="batchDialog"
    ref="dialogRef"
    class="fl-dialog fl-modal"
    aria-labelledby="batchTitle"
    aria-describedby="batchSummary"
    @cancel="onCancel"
    @click="onBackdropClick"
  >
    <div v-if="displayResult" class="bento-card modal-card">
      <div class="modal-head">
        <h2 id="batchTitle" class="modal-title">{{ displayResult.title }}</h2>
        <button id="batchClose" type="button" class="btn btn-ghost modal-close pressable" aria-label="关闭" autofocus @click="emit('request-close')">
          <Icon name="close" :size="18" />
        </button>
      </div>

      <div id="batchSummary" class="result-summary tabular" role="status">
        <span class="pill pill-open">成功 {{ displayResult.counts.ok }}</span>
        <span class="pill pill-other">跳过 {{ displayResult.counts.skip }}</span>
        <span class="pill pill-fail">失败 {{ displayResult.counts.fail }}</span>
        <span class="pill pill-full">待确认 {{ displayResult.counts.pending }}</span>
      </div>

      <div v-if="displayResult.counts.pending > 0" class="fl-banner fl-banner-warn" style="margin-bottom: 10px">
        部分结果未取得，请先查询官方报名状态，勿直接重复提交。
      </div>

      <div
        id="batchDetails"
        class="result-details"
        tabindex="0"
        role="region"
        :aria-label="displayResult.mode === 'cancel' ? '逐项取消结果' : '逐项报名结果'"
      >
        <div v-for="(row, idx) in displayResult.rows" :key="`${row.account_id}-${row.tournament_id}-${idx}`" class="bento-block result-row">
          <div class="result-row-top">
            <span class="result-pair">{{ row.accountLabel }} → {{ row.tourName }}</span>
            <span class="pill" :class="statusClass(row.result)">{{ statusLabel(row.result) }}</span>
          </div>
          <div v-if="row.reason" class="muted result-reason">{{ row.reason }}</div>
        </div>
      </div>

      <div class="modal-footer">
        <button type="button" class="btn btn-primary pressable" style="width: 100%" @click="emit('request-close')">
          知道了
        </button>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.modal-card {
  display: flex;
  flex-direction: column;
  max-height: min(84dvh, 720px);
  box-shadow: var(--shadow-e2);
}

.modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.modal-title {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
}

.modal-close {
  width: 36px;
  min-height: 36px;
  padding: 0;
  border-radius: 50%;
}

.result-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
}

.result-details {
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
  overscroll-behavior: contain;
  min-height: 0;
  max-height: 46dvh;
  padding-right: 2px;
}

.result-row {
  padding: 10px 12px;
}

.result-row-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.result-pair {
  font-size: 13px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.result-reason {
  margin-top: 4px;
  overflow-wrap: anywhere;
}

.pill-fail {
  background: var(--err-fill);
  color: var(--err);
}

.modal-footer {
  margin-top: 14px;
}
</style>
