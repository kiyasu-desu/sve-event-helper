<script setup lang="ts">
import type { AppStore } from '../stores/appStore';
import Icon from '../components/Icon.vue';
import SubscriptionCard from '../components/SubscriptionCard.vue';

defineProps<{ store: AppStore }>();
</script>

<template>
  <section id="subsPage" class="subs-page">
    <!-- FlClash Hero summary card -->
    <div class="bento-card subs-hero">
      <div class="subs-hero-top">
        <div class="subs-stat">
          <div class="subs-stat-label">
            <Icon name="subs" :size="15" />
            <span>自动报名订阅</span>
          </div>
          <div class="subs-stat-num tabular">{{ store.subsTotalCount.value }}</div>
          <div class="dim">涉及 {{ store.subsSortedAccountIds.value.length }} 个账号</div>
        </div>

        <div class="subs-hero-right">
          <span class="pill" :class="store.remoteOn.value ? (store.remoteState.value.agent_ok ? 'pill-open' : 'pill-full') : 'pill-bookable'">
            <span
              class="status-dot"
              :class="store.remoteOn.value ? (store.remoteState.value.agent_ok ? 'ok' : 'warn') : 'ok'"
              aria-hidden="true"
            />
            {{ store.remoteOn.value ? '服务器执行' : '本机执行' }}
          </span>

          <button
            id="btnExpandAll"
            type="button"
            class="btn btn-soft btn-sm pressable"
            :disabled="!store.subsTotalCount.value"
            @click="store.toggleExpandAllSubs()"
          >
            全部展开 / 折叠
          </button>
        </div>
      </div>

      <div id="summary" class="muted subs-summary-text" role="status">
        {{ store.subsSummaryText.value }}
      </div>
    </div>

    <div class="subs-status-slot">
      <Transition name="collapse">
        <div
          v-if="store.subsStatus.value"
          id="subsStatus"
          class="fl-banner"
          :class="`fl-banner-${store.subsStatus.value.kind}`"
          role="status"
        >
          {{ store.subsStatus.value.message }}
        </div>
      </Transition>
    </div>

    <div v-if="!store.subsSortedAccountIds.value.length" class="bento-card subs-empty">
      <div class="subs-empty-title">还没有自动报名订阅</div>
      <div class="muted">回到赛事列表点击「订阅」，到点后会自动抢位报名并记录日志。</div>
      <button type="button" class="btn btn-primary btn-sm pressable" @click="store.navigate('events')">
        前往赛事列表
      </button>
    </div>

    <div v-else id="groups" class="subs-groups">
      <div v-for="accId in store.subsSortedAccountIds.value" :key="accId" class="bento-card subs-group">
        <div class="subs-group-head">
          <h2 class="subs-group-title">
            {{ store.subsGrouped.value[accId]?.[0]?.account || `UID ${accId}` }}
          </h2>
          <span class="pill tabular">{{ store.subsGrouped.value[accId]?.length || 0 }} 条</span>
        </div>

        <div class="subs-cards-grid">
          <SubscriptionCard
            v-for="item in store.subsGrouped.value[accId]"
            :key="item.key"
            :item="item"
            :expanded="store.expandedSubKeys.has(item.key)"
            :busy="store.subscriptionBusy.has(item.key)"
            @toggle="store.toggleSubCard(item.key)"
            @unsubscribe="store.unsubFromSubsPage(item.key)"
          />
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.subs-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.subs-hero {
  background: linear-gradient(135deg, var(--accent-surface) 0%, var(--surface-card) 60%);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.subs-hero-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.subs-stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.subs-stat-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--fg-muted);
}

.subs-stat-num {
  font-size: 32px;
  font-weight: 750;
  line-height: 1.1;
  letter-spacing: -0.03em;
}

.subs-hero-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

.subs-summary-text {
  font-size: 12.5px;
}

.subs-status-slot {
  min-height: 40px;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.subs-empty {
  text-align: center;
  padding: 36px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.subs-empty-title {
  font-size: 16px;
  font-weight: 700;
}

.subs-groups {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.subs-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}

.subs-group-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.subs-cards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(440px, 100%), 1fr));
  gap: 10px;
}
</style>
