<script setup lang="ts">
import { ref, watch } from 'vue';
import { closeDialogSmoothly } from '../stores/overlay';
import Icon from './Icon.vue';

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  (e: 'request-close'): void;
}>();

const dialogRef = ref<HTMLDialogElement | null>(null);
const dragY = ref(0);
const isDragging = ref(false);
let startY = 0;
let startTime = 0;
let pointerId: number | null = null;

watch(
  () => props.open,
  async (val) => {
    const el = dialogRef.value;
    if (!el) return;
    if (val) {
      dragY.value = 0;
      isDragging.value = false;
      el.removeAttribute('data-closing');
      if (!el.open) {
        if (typeof el.showModal === 'function') el.showModal();
        else el.setAttribute('open', '');
      }
    } else if (el.open) {
      await closeDialogSmoothly(el);
    }
  },
  { flush: 'post' },
);

function onCancel(e: Event): void {
  e.preventDefault();
  emit('request-close');
}

function onBackdropClick(e: MouseEvent): void {
  if (e.target === dialogRef.value) {
    emit('request-close');
  }
}

function onPointerDown(e: PointerEvent): void {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  pointerId = e.pointerId;
  startY = e.clientY;
  startTime = Date.now();
  isDragging.value = true;
  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
}

function onPointerMove(e: PointerEvent): void {
  if (!isDragging.value || e.pointerId !== pointerId) return;
  const dy = e.clientY - startY;
  // Rubber-band resistance when pulling upward; smooth 1:1 tracking downward.
  dragY.value = dy < 0 ? -Math.sqrt(-dy) * 2.5 : dy;
}

function onPointerEnd(e: PointerEvent): void {
  if (!isDragging.value || e.pointerId !== pointerId) return;
  const elapsed = Math.max(1, Date.now() - startTime);
  const dy = e.clientY - startY;
  const velocity = dy / elapsed;
  isDragging.value = false;
  pointerId = null;
  if (dy > 110 || (dy > 40 && velocity > 0.45)) {
    dragY.value = 0;
    emit('request-close');
  } else {
    dragY.value = 0;
  }
}
function onPointerCancel(e: PointerEvent): void {
  if (!isDragging.value || e.pointerId !== pointerId) return;
  isDragging.value = false;
  pointerId = null;
  dragY.value = 0;
}
</script>

<template>
  <dialog
    ref="dialogRef"
    class="fl-dialog fl-sheet"
    :class="{ 'is-dragging': isDragging }"
    aria-labelledby="accountSheetTitle"
    :style="{ '--sheet-drag-y': `${dragY}px` }"
    @cancel="onCancel"
    @click="onBackdropClick"
  >
    <div class="sheet-panel">
      <div
        class="sheet-handle-zone"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerEnd"
        @pointercancel="onPointerCancel"
      >
        <div class="sheet-handle" aria-hidden="true" />
      </div>
      <div class="sheet-header">
        <h2 id="accountSheetTitle" class="sheet-title">账号管理与全选</h2>
        <button
          type="button"
          class="btn btn-ghost sheet-close pressable"
          aria-label="关闭账号面板"
          autofocus
          @click="emit('request-close')"
        >
          <Icon name="close" :size="18" />
        </button>
      </div>
      <div class="sheet-body">
        <slot />
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.sheet-panel {
  background: var(--surface-card);
  border-radius: 28px 28px 0 0;
  box-shadow: var(--shadow-e2);
  border: 1px solid var(--line);
  border-bottom: 0;
  display: flex;
  flex-direction: column;
  max-height: 88dvh;
  overflow: hidden;
}

@media (min-width: 640px) {
  .sheet-panel {
    border-radius: 28px;
    border-bottom: 1px solid var(--line);
    max-height: 82dvh;
  }
}

.sheet-handle-zone {
  padding: 10px 0 4px;
  display: grid;
  place-items: center;
  touch-action: none;
  cursor: grab;
}

.sheet-handle {
  width: 38px;
  height: 4.5px;
  border-radius: var(--radius-full);
  background: var(--line-strong);
}

.sheet-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 4px 16px 10px;
  border-bottom: 1px solid var(--line);
}

.sheet-title {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
}

.sheet-close {
  width: 38px;
  min-height: 38px;
  padding: 0;
  border-radius: 50%;
}

.sheet-body {
  padding: 12px 16px calc(18px + env(safe-area-inset-bottom, 0px));
  overflow-y: auto;
  overscroll-behavior: contain;
  min-height: 0;
}
</style>
