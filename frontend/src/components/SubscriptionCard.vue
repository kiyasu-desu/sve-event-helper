<script setup lang="ts">
import { computed, nextTick, onUpdated, ref, watch } from 'vue';
import type { SubscriptionItem } from '../api/types';
import { groupOf } from '../stores/appStore';
import Icon from './Icon.vue';

const props = defineProps<{
  item: SubscriptionItem;
  expanded: boolean;
  busy: boolean;
}>();

const emit = defineEmits<{
  (e: 'toggle'): void;
  (e: 'unsubscribe'): void;
}>();

const logEl = ref<HTMLPreElement | null>(null);
const follow = ref(true);
let previousLines: string[] = [];
let pendingScrollAdjust: { removed: number; prevScrollTop: number; prevChildOffsets: number[] } | null = null;

const logs = computed(() => props.item.logs || []);
const latestLine = computed(() => (logs.value.length ? `最新 ${logs.value[logs.value.length - 1]}` : '（暂无日志）'));
const statusGroup = computed(() => groupOf(props.item.status));

const metaText = computed(() => {
  const x = props.item;
  const runText = x.completed ? '已完成' : x.running ? `守护中 · 已尝试 ${x.attempts ?? 0} 次` : '未运行';
  return `ID ${x.tournament_id} · ${x.player_num ?? '-'}/${x.max ?? '-'} · ${x.window || ''} · ${runText}`;
});

function onLogScroll(): void {
  const el = logEl.value;
  if (!el) return;
  follow.value = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
}

watch(
  () => logs.value,
  (nextLines) => {
    const el = logEl.value;
    if (el && props.expanded && !follow.value && previousLines.length > 0) {
      const firstKept = previousLines.findIndex(
        (_, start) =>
          previousLines.length - start <= nextLines.length &&
          previousLines.slice(start).every((line, idx) => line === nextLines[idx]),
      );
      const removed = firstKept < 0 ? previousLines.length : firstKept;
      if (removed > 0) {
        const offsets = Array.from(el.children).map((c) => (c as HTMLElement).offsetTop);
        pendingScrollAdjust = { removed, prevScrollTop: el.scrollTop, prevChildOffsets: offsets };
      }
    }
    previousLines = [...nextLines];
  },
  { flush: 'pre', immediate: true },
);

watch(
  () => props.expanded,
  async (open) => {
    if (open) {
      follow.value = true;
      await nextTick();
      if (logEl.value) logEl.value.scrollTop = logEl.value.scrollHeight;
    }
  },
);

onUpdated(() => {
  const el = logEl.value;
  if (!el || !props.expanded) return;
  if (follow.value) {
    el.scrollTop = el.scrollHeight;
    pendingScrollAdjust = null;
    return;
  }
  if (pendingScrollAdjust) {
    const { removed, prevScrollTop, prevChildOffsets } = pendingScrollAdjust;
    const baseOffset = prevChildOffsets[0] ?? 0;
    const anchorOffset = prevChildOffsets[removed];
    el.scrollTop = anchorOffset != null ? Math.max(0, prevScrollTop - (anchorOffset - baseOffset)) : 0;
    pendingScrollAdjust = null;
  }
});
</script>

<template>
  <article class="bento-block sub-card">
    <button type="button" class="sub-head pressable" :aria-expanded="expanded" @click="emit('toggle')">
      <div class="sub-title-row">
        <span class="sub-name">{{ item.name || item.tournament_id }}</span>
        <span class="pill" :class="`pill-${statusGroup}`">{{ item.status || '?' }}</span>
        <span class="sub-caret" :class="{ open: expanded }">
          <Icon name="chevron-down" :size="16" />
        </span>
      </div>
      <div class="dim tabular sub-meta">{{ metaText }}</div>
      <div class="sub-latest">{{ latestLine }}</div>
    </button>

    <Transition name="collapse">
      <div v-if="expanded" class="sub-body">
        <div class="dim tabular sub-detail">
          UID {{ item.uid ?? '-' }} · 账号 {{ item.account_id }}
          <template v-if="item.orphan"> · 该账号已被删除，订阅无法运行</template>
        </div>
        <pre ref="logEl" class="sub-log" @scroll="onLogScroll"><span v-for="(line, i) in logs" :key="`${i}-${line}`">{{ line }}</span></pre>
        <div class="sub-actions">
          <button type="button" class="btn btn-danger btn-sm btn-act pressable" :disabled="busy" @click="emit('unsubscribe')">
            {{ busy ? '处理中…' : '取消订阅' }}
          </button>
        </div>
      </div>
    </Transition>
  </article>
</template>

<style scoped>
.sub-card {
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--line);
}

.sub-head {
  width: 100%;
  appearance: none;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  padding: 12px 14px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.sub-head:hover {
  background: var(--accent-softer);
}

.sub-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.sub-name {
  font-size: 14.5px;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.sub-caret {
  margin-left: auto;
  color: var(--fg-dim);
  display: grid;
  place-items: center;
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.sub-caret.open {
  transform: rotate(180deg);
}

.sub-meta {
  overflow-wrap: anywhere;
}

.sub-latest {
  font: 500 11.5px/1.45 var(--font-mono);
  color: var(--accent-text);
  white-space: normal;
  overflow-wrap: anywhere;
}

.sub-body {
  padding: 0 14px 12px;
  border-top: 1px solid var(--line);
}

.sub-detail {
  padding-top: 8px;
}

.sub-log {
  background: var(--surface-inset);
  color: var(--fg);
  border-radius: 14px;
  padding: 10px;
  margin: 8px 0 0;
  height: 220px;
  overflow: auto;
  overflow-anchor: none;
  font: 11.5px/1.5 var(--font-mono);
  white-space: pre-wrap;
  word-break: break-all;
}

.sub-log > span {
  display: block;
  min-height: 1.5em;
}

.sub-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
}
</style>
