<script setup lang="ts">
import { computed } from 'vue';

export interface SegmentOption {
  value: string;
  label: string;
  count?: number;
}

const props = defineProps<{
  modelValue: string;
  options: SegmentOption[];
  ariaLabel?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
}>();

const activeIndex = computed(() => Math.max(0, props.options.findIndex((o) => o.value === props.modelValue)));
const count = computed(() => Math.max(1, props.options.length));
</script>

<template>
  <div class="seg-track" role="tablist" :aria-label="ariaLabel">
    <div
      class="seg-thumb"
      aria-hidden="true"
      :style="{
        width: `calc((100% - 8px) / ${count})`,
        transform: `translateX(${activeIndex * 100}%)`,
      }"
    />
    <button
      v-for="opt in options"
      :key="opt.value"
      type="button"
      role="tab"
      class="seg-item pressable"
      :class="{ active: opt.value === modelValue }"
      :aria-selected="opt.value === modelValue"
      @click="emit('update:modelValue', opt.value)"
    >
      <span>{{ opt.label }}</span>
      <span v-if="typeof opt.count === 'number'" class="seg-count tabular">{{ opt.count }}</span>
    </button>
  </div>
</template>

<style scoped>
.seg-track {
  position: relative;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  padding: 4px;
  border-radius: var(--radius-full);
  background: var(--surface-inset);
  border: 1px solid var(--line);
}

.seg-thumb {
  position: absolute;
  top: 4px;
  bottom: 4px;
  left: 4px;
  border-radius: var(--radius-full);
  background: var(--surface-card);
  box-shadow: var(--shadow-mark);
  pointer-events: none;
  transition: transform 240ms ease-out;
}

@media (prefers-reduced-motion: no-preference) {
  .seg-thumb {
    transition: transform 290ms linear(0, 0.45 18%, 1.05 44%, 0.98 68%, 1.01 84%, 1);
  }
}

.seg-item {
  position: relative;
  z-index: 1;
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--fg-muted);
  font: 600 13px/1.2 var(--font-sans);
  min-height: 36px;
  padding: 6px 10px;
  border-radius: var(--radius-full);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  white-space: nowrap;
}

.seg-item.active {
  color: var(--fg);
}

.seg-count {
  font-size: 11px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: var(--radius-full);
  background: var(--surface-block);
  color: var(--fg-muted);
}

.seg-item.active .seg-count {
  background: var(--accent-soft);
  color: var(--accent-text);
}
</style>
