<script setup lang="ts">
import { computed } from 'vue';
import type { TournamentItem } from '../api/types';

const props = defineProps<{
  item: TournamentItem;
  compact?: boolean;
  subscribed: boolean;
  picked: boolean;
  action: {
    label: string;
    kind: 'busy' | 'unverified' | 'cancel_enroll' | 'unsub' | 'enroll' | 'makeup' | 'subscribe' | 'none';
    disabled: boolean;
    primary: boolean;
  };
  loadingDetail: boolean;
}>();

const emit = defineEmits<{
  (e: 'toggle-pick', tid: string, checked: boolean): void;
  (e: 'action'): void;
}>();

const feeNum = computed(() => Number(props.item.fee || 0));

const ratio = computed(() => {
  const num = props.item.player_num;
  const max = props.item.max_player_number;
  if (num == null || max == null || max <= 0) return null;
  return Math.min(100, Math.max(0, Math.round((num / max) * 100)));
});

const fillTone = computed(() => {
  if (ratio.value === null) return 'accent';
  if (ratio.value >= 100) return 'warn';
  if (ratio.value >= 80) return 'warn';
  return 'ok';
});

const signupLine = computed(() => {
  const t = props.item;
  if (t.is_open === false) {
    return {
      hi: true,
      text: `报名未开始：${t.window || '—'}${t.opens_at ? `（下次开放 ${t.opens_at}）` : ''}`,
    };
  }
  if (t.group === 'bookable') {
    return {
      hi: true,
      text: `报名开始：${t.signup_time || '—'}${t.signup_start_time ? `（每日 ${t.signup_start_time}~${t.signup_end_time}）` : ''}`,
    };
  }
  if (t.group === 'open' && t.makeup) {
    return {
      hi: true,
      text: `签到中可补录${t.checkin_time ? `（签到开始 ${t.checkin_time}）` : ''}`,
    };
  }
  if (t.group === 'open') {
    return {
      hi: false,
      text: `报名进行中${t.signup_time ? `（自 ${t.signup_time}）` : ''}`,
    };
  }
  return {
    hi: false,
    text: `报名开始：${t.signup_time || '—'}`,
  };
});

const groupPillClass = computed(() => {
  const g = props.item.group;
  if (g === 'open') return 'pill-open';
  if (g === 'bookable') return 'pill-bookable';
  if (g === 'mine') return 'pill-mine';
  if (g === 'full') return 'pill-full';
  if (g === 'checkin') return 'pill-checkin';
  return 'pill-other';
});
</script>

<template>
  <article class="bento-card tour-card">
    <div class="tour-layout">
      <input
        type="checkbox"
        class="fl-check tour-pick"
        :checked="picked"
        :aria-label="`勾选赛事 ${item.name || item.tournament_id}`"
        @change="emit('toggle-pick', String(item.tournament_id), ($event.target as HTMLInputElement).checked)"
      />

      <div class="tour-body">
        <h3 class="tour-title">{{ item.name }}</h3>
        <div class="tour-pills">
          <span class="pill" :class="groupPillClass">{{ item.status || item.group }}</span>
          <span v-if="!compact && item.cls_label" class="pill" :class="`pill-${item.cls}`">{{ item.cls_label }}</span>
          <span v-if="subscribed" class="pill pill-mine">已订阅</span>
          <span v-if="item.makeup" class="pill pill-full">可补录</span>
        </div>

        <div class="tour-meta">
          <div class="muted">
            主办方：{{ item.org_name || '—' }}
            <template v-if="!compact && item.type"> · {{ item.type }}</template>
            <template v-if="item.rule_name"> · {{ item.rule_name }}</template>
          </div>

          <div class="muted tabular">
            <span v-if="feeNum > 0" class="fee-paid">报名费 {{ feeNum }} 元</span>
            <span v-else>免费</span>
            · ID {{ item.tournament_id }}
          </div>

          <div class="muted tabular">
            比赛开始：{{ item.start_time || '—' }}
            <template v-if="!compact && item.checkin_time"> · 签到：{{ item.checkin_time }}</template>
          </div>

          <div v-if="!compact" :class="signupLine.hi ? 'hi tour-window' : 'muted tour-window'">
            {{ signupLine.text }}
          </div>

          <div v-if="item.location_detail" class="dim">
            地点：{{ item.location_area }} {{ item.location_detail }}
          </div>
        </div>

        <!-- FlClash proportion progress bar -->
        <div v-if="!compact" class="quota-wrap">
          <div class="quota-head">
            <span class="dim">名额进度</span>
            <span v-if="loadingDetail && item.player_num == null" class="shimmer quota-num-skel" />
            <span v-else-if="item.player_num != null" class="quota-num tabular">
              <b>{{ item.player_num }}</b> / {{ item.max_player_number }}
            </span>
            <span v-else class="dim">—</span>
          </div>
          <div class="quota-track" :class="{ shimmer: loadingDetail && item.player_num == null }">
            <div
              v-if="ratio !== null"
              class="quota-fill"
              :class="fillTone"
              :style="{ width: `${ratio}%` }"
            />
          </div>
        </div>
      </div>

      <div class="tour-action-col">
        <span v-if="action.kind === 'none'" class="dim">—</span>
        <button
          v-else
          type="button"
          class="btn btn-sm btn-act pressable"
          :class="{
            'btn-primary': action.primary && !action.disabled,
            'btn-soft': !action.primary && action.kind === 'cancel_enroll',
          }"
          :disabled="action.disabled"
          @click="emit('action')"
        >
          {{ action.label }}
        </button>
      </div>
    </div>
  </article>
</template>

<style scoped>
.tour-card {
  padding: 14px 14px;
}

.tour-layout {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr) auto;
  gap: 10px 11px;
  align-items: start;
}

.tour-pick {
  margin-top: 3px;
}

.tour-body {
  min-width: 0;
}

.tour-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.38;
  overflow-wrap: anywhere;
}

.tour-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 6px;
}

.tour-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 7px;
  overflow-wrap: anywhere;
}

.tour-window {
  font-size: 12.5px;
}

.quota-wrap {
  margin-top: 10px;
}

.quota-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
  font-size: 12px;
}

.quota-num {
  color: var(--fg);
  font-weight: 600;
}

.quota-num-skel {
  width: 48px;
  height: 12px;
  border-radius: 6px;
}

.quota-track {
  height: 6px;
  border-radius: var(--radius-full);
  background: var(--surface-inset);
  overflow: hidden;
}

.quota-fill {
  height: 100%;
  border-radius: inherit;
  transition: width 380ms cubic-bezier(0.22, 1, 0.36, 1), background-color 220ms ease;
}

.quota-fill.ok {
  background: var(--ok-solid);
}

.quota-fill.warn {
  background: var(--warn-solid);
}

.quota-fill.accent {
  background: var(--accent);
}

.tour-action-col {
  display: flex;
  align-items: flex-start;
  justify-content: flex-end;
}

@media (max-width: 440px) {
  .tour-layout {
    grid-template-columns: 20px minmax(0, 1fr);
  }
  .tour-action-col {
    grid-column: 2;
    justify-content: flex-end;
    margin-top: 6px;
  }
}
</style>
