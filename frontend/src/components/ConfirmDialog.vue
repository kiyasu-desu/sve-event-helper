<script setup lang="ts">
import { ref, watch } from 'vue';
import type { ConfirmState } from '../stores/overlay';
import { closeDialogSmoothly } from '../stores/overlay';

const props = defineProps<{
  state: ConfirmState | null;
}>();

const emit = defineEmits<{
  (e: 'settle', accepted: boolean): void;
}>();

const dialogRef = ref<HTMLDialogElement | null>(null);
const displayState = ref<ConfirmState | null>(props.state);

watch(
  () => props.state,
  async (val) => {
    const el = dialogRef.value;
    if (val) {
      displayState.value = val;
      if (!el) return;
      el.removeAttribute('data-closing');
      if (!el.open) {
        if (typeof el.showModal === 'function') el.showModal();
        else el.setAttribute('open', '');
      }
    } else if (el && el.open) {
      await closeDialogSmoothly(el);
      if (!props.state) displayState.value = null;
    } else {
      displayState.value = null;
    }
  },
  { flush: 'post' },
);

function onCancel(e: Event): void {
  e.preventDefault();
  emit('settle', false);
}

function onBackdropClick(e: MouseEvent): void {
  if (e.target === dialogRef.value) emit('settle', false);
}
</script>

<template>
  <dialog
    ref="dialogRef"
    class="fl-dialog fl-modal"
    aria-labelledby="confirmDialogTitle"
    @cancel="onCancel"
    @click="onBackdropClick"
  >
    <div v-if="displayState" class="bento-card confirm-card">
      <h2 id="confirmDialogTitle" class="confirm-title">{{ displayState.title }}</h2>
      <p class="confirm-message">{{ displayState.message }}</p>

      <div v-if="displayState.details && displayState.details.length" class="bento-block confirm-details">
        <div v-for="(line, i) in displayState.details" :key="i" class="confirm-detail-item">
          {{ line }}
        </div>
      </div>

      <div class="confirm-actions">
        <button
          type="button"
          class="btn pressable"
          autofocus
          @click="emit('settle', false)"
        >
          {{ displayState.cancelText || '取消' }}
        </button>
        <button
          type="button"
          class="btn pressable"
          :class="displayState.destructive ? 'btn-danger-solid' : 'btn-primary'"
          @click="emit('settle', true)"
        >
          {{ displayState.confirmText || '确认' }}
        </button>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.confirm-card {
  box-shadow: var(--shadow-e2);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.confirm-title {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
}

.confirm-message {
  margin: 0;
  font-size: 14px;
  line-height: 1.55;
  color: var(--fg-muted);
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.confirm-details {
  max-height: 36dvh;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.confirm-detail-item {
  font-size: 12.5px;
  color: var(--fg);
  overflow-wrap: anywhere;
}

.confirm-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-top: 4px;
}
</style>
