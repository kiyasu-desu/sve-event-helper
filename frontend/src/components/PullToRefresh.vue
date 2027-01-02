<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';

const props = defineProps<{
  disabled: boolean;
  onRefresh: () => Promise<string>;
}>();

const THRESHOLD = 64;
const distance = ref(0);
const state = ref<'idle' | 'pulling' | 'ready' | 'busy'>('idle');
const statusText = ref('');
const anchorTop = ref(0);

let gesture: { x: number; y: number; claimed: boolean } | null = null;
let busy = false;

function cancelGesture(): void {
  if (!gesture) return;
  gesture = null;
  if (!busy) {
    distance.value = 0;
    state.value = 'idle';
  }
}

function onTouchStart(e: TouchEvent): void {
  if (e.touches.length !== 1 || busy || props.disabled || window.scrollY > 0) {
    cancelGesture();
    return;
  }
  const target = e.target as HTMLElement | null;
  if (target?.closest('dialog, pre, input, select, textarea, button, a, summary, [contenteditable]')) {
    return;
  }
  const header = document.querySelector('.top-header');
  anchorTop.value = header ? header.getBoundingClientRect().bottom : 0;
  const touch = e.touches[0];
  gesture = { x: touch.clientX, y: touch.clientY, claimed: false };
}

function onTouchMove(e: TouchEvent): void {
  if (!gesture) return;
  if (e.touches.length !== 1 || props.disabled || window.scrollY > 0 || !e.cancelable) {
    cancelGesture();
    return;
  }
  const touch = e.touches[0];
  const dx = Math.abs(touch.clientX - gesture.x);
  const dy = touch.clientY - gesture.y;
  if (!gesture.claimed) {
    if (Math.max(dx, Math.abs(dy)) < 8) return;
    if (dy <= dx) {
      cancelGesture();
      return;
    }
    gesture.claimed = true;
  }
  e.preventDefault();
  const next = Math.max(0, Math.min(dy * 0.5, THRESHOLD + 24));
  distance.value = next;
  state.value = next >= THRESHOLD ? 'ready' : next > 0 ? 'pulling' : 'idle';
}

async function onTouchEnd(): Promise<void> {
  if (!gesture) return;
  const ready = distance.value >= THRESHOLD && !props.disabled && window.scrollY <= 0;
  gesture = null;
  if (!ready) {
    distance.value = 0;
    state.value = 'idle';
    return;
  }
  busy = true;
  distance.value = THRESHOLD;
  state.value = 'busy';
  statusText.value = '正在刷新';
  try {
    const msg = await props.onRefresh();
    statusText.value = msg;
  } finally {
    busy = false;
    distance.value = 0;
    state.value = 'idle';
  }
}

onMounted(() => {
  document.addEventListener('touchstart', onTouchStart, { passive: true });
  document.addEventListener('touchmove', onTouchMove, { passive: false });
  document.addEventListener('touchend', onTouchEnd, { passive: true });
  document.addEventListener('touchcancel', cancelGesture, { passive: true });
});

onBeforeUnmount(() => {
  document.removeEventListener('touchstart', onTouchStart);
  document.removeEventListener('touchmove', onTouchMove);
  document.removeEventListener('touchend', onTouchEnd);
  document.removeEventListener('touchcancel', cancelGesture);
});
</script>

<template>
  <div
    id="ptr"
    class="ptr-indicator"
    :data-state="state === 'idle' ? undefined : state"
    aria-hidden="true"
    :style="{
      '--ptr-anchor': `${anchorTop}px`,
      '--ptr-distance': `${distance}px`,
    }"
  >
    <span v-if="state === 'pulling'">↓</span>
    <span v-else-if="state === 'ready'">↑</span>
    <span v-else-if="state === 'busy'" class="ptr-spinner" />
  </div>
  <span id="ptrStatus" class="sr-only" role="status">{{ statusText }}</span>
</template>

<style scoped>
.ptr-indicator {
  position: fixed;
  top: var(--ptr-anchor, 0px);
  left: 50%;
  z-index: 44;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  pointer-events: none;
  background: var(--surface-card);
  color: var(--accent-text);
  border: 1px solid var(--line-strong);
  box-shadow: var(--shadow-e2);
  font-size: 18px;
  font-weight: 700;
  opacity: 0;
  transform: translate(-50%, calc(var(--ptr-distance, 0px) - 100%));
  transition: transform 180ms ease-out, opacity 180ms ease-out;
}

.ptr-indicator[data-state] {
  opacity: 1;
}

.ptr-indicator[data-state='pulling'],
.ptr-indicator[data-state='ready'] {
  transition: none;
}

.ptr-indicator[data-state='ready'] {
  background: var(--accent);
  color: var(--accent-fg);
  border-color: transparent;
}

.ptr-spinner {
  width: 18px;
  height: 18px;
  border: 2.2px solid var(--line-strong);
  border-top-color: var(--accent);
  border-radius: 50%;
}

@media (prefers-reduced-motion: no-preference) {
  .ptr-spinner {
    animation: ptr-spin 0.7s linear infinite;
  }
}

@keyframes ptr-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
