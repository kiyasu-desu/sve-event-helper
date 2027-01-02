<script setup lang="ts">
import { computed } from 'vue';
import type { TournamentItem } from '../api/types';
import type { AppStore } from '../stores/appStore';
import AccountHeroBar from '../components/AccountHeroBar.vue';
import AccountListContent from '../components/AccountListContent.vue';
import Icon from '../components/Icon.vue';
import SegmentedControl from '../components/SegmentedControl.vue';
import SkeletonCard from '../components/SkeletonCard.vue';
import TournamentCard from '../components/TournamentCard.vue';

const props = defineProps<{ store: AppStore }>();

const tabOptions = computed(() => [
  { value: 'open', label: '可订阅 / 报名', count: props.store.openTours.value.length },
  { value: 'mine', label: '已订阅 / 报名', count: props.store.mineTours.value.length },
]);

const activeList = computed(() =>
  props.store.eventTab.value === 'mine' ? props.store.mineTours.value : props.store.openTours.value,
);

const isLoadingBar = computed(
  () => props.store.tourLoadPhase.value === 'stage1' || props.store.tourLoadPhase.value === 'refreshing',
);

function handleTourAction(t: TournamentItem): void {
  const act = props.store.getTourActionState(t);
  const tid = String(t.tournament_id);
  if (act.disabled) return;
  if (act.kind === 'enroll' || act.kind === 'makeup') {
    void props.store.enroll(tid);
  } else if (act.kind === 'cancel_enroll') {
    void props.store.cancelEnroll(tid, t.name || tid, t.status || '已报名');
  } else if (act.kind === 'subscribe') {
    void props.store.subscribe(tid);
  } else if (act.kind === 'unsub') {
    void props.store.unsub(tid);
  }
}
</script>

<template>
  <section id="eventsPage" class="events-grid">
    <!-- Desktop persistent account Bento column -->
    <div class="desktop-accounts-col">
      <div class="bento-card">
        <h2 class="bento-section-title">
          <Icon name="users" :size="16" />
          <span>账号与全选</span>
        </h2>
        <AccountListContent
          id-prefix="desk"
          :accounts="store.accountRows.value"
          :deleted-accounts="store.deletedAccounts.value"
          :pending-count="store.pendingCount.value"
          :picked-accounts="store.pickedAccounts"
          :select-state="store.accountSelectState.value"
          :selected-count="store.selectedAccountCount.value"
          :total-count="store.totalAccountCount.value"
          :login-state="store.loginState.value"
          :show-web-login-guidance="store.showWebLoginGuidance.value"
          :connection-error="store.connectionError.value"
          :account-label="store.accountLabel"
          @add-account="store.startLogin()"
          @toggle-select="(id, checked) => store.toggleSelectAccount(id, checked)"
          @toggle-select-all="store.toggleSelectAllAccounts()"
          @select-account="(id) => store.selectAcct(id)"
          @refresh-profile="(id) => store.refreshProfile(id)"
          @delete-account="(id) => store.forgetAcct(id)"
          @restore-account="(id, ver) => store.restoreAcct(id, ver)"
        />
      </div>
    </div>

    <!-- Main events column -->
    <div class="events-main">
      <!-- Mobile Scheme A: compact Hero Account Bar with quick Select All pill -->
      <div class="mobile-accounts-bar">
        <AccountHeroBar
          :active-account="store.activeAccount.value"
          :account-id="store.accountId.value"
          :select-state="store.accountSelectState.value"
          :selected-count="store.selectedAccountCount.value"
          :total-count="store.totalAccountCount.value"
          @open-sheet="store.overlay.openAccountSheet()"
          @toggle-select-all="store.toggleSelectAllAccounts()"
        />
        <div v-if="store.connectionError.value" class="fl-banner fl-banner-err" style="margin-top: 8px" role="status">
          {{ store.connectionError.value }}
        </div>
      </div>

      <!-- Region filter Bento card -->
      <div class="bento-card filter-card">
        <div class="filter-row">
          <label class="sr-only" for="province">省份</label>
          <select
            id="province"
            class="fl-select"
            :value="store.selectedProvince.value"
            @change="store.changeProvince(($event.target as HTMLSelectElement).value)"
          >
            <option v-for="p in store.areas.value" :key="p.name" :value="p.name">{{ p.name }}</option>
          </select>

          <label class="sr-only" for="city">城市</label>
          <select
            id="city"
            class="fl-select"
            :value="store.selectedCity.value"
            @change="store.changeCity(($event.target as HTMLSelectElement).value)"
          >
            <option v-for="c in store.currentCities.value" :key="c" :value="c">{{ c }}</option>
          </select>

          <button
            id="btnLoad"
            type="button"
            class="btn btn-primary filter-btn pressable"
            aria-label="查询并刷新赛事"
            @click="store.queryEvents(undefined, store.tours.value.length === 0)"
          >
            <Icon name="refresh" :size="16" />
            <span>查询</span>
          </button>
        </div>

        <div class="filter-seg">
          <SegmentedControl
            :model-value="store.eventTab.value"
            :options="tabOptions"
            aria-label="赛事分区"
            @update:model-value="store.eventTab.value = $event as 'open' | 'mine'"
          />
        </div>

        <div class="info-line muted">
          {{ store.eventTab.value === 'mine' ? store.myInfoText.value : store.listInfoText.value }}
        </div>

        <div v-if="isLoadingBar" class="fl-progress-line" role="progressbar" aria-label="正在核对最新名额与窗口" />
      </div>

      <!-- Detail warning banner (Stage 1 succeeded, Stage 2 failed) -->
      <div v-if="store.tourDetailWarning.value" class="fl-banner fl-banner-warn" role="status">
        <span style="flex: 1; min-width: 180px">{{ store.tourDetailWarning.value }}</span>
        <button type="button" class="btn btn-sm btn-soft pressable" @click="store.loadTournaments({ progressive: false })">
          重试核对
        </button>
      </div>

      <!-- Reserved-height status row prevents button shift & mis-taps -->
      <div class="status-slot">
        <Transition name="collapse">
          <div
            v-if="store.actionStatus.value"
            id="actionStatus"
            class="fl-banner"
            :class="`fl-banner-${store.actionStatus.value.kind}`"
            role="status"
          >
            {{ store.actionStatus.value.message }}
          </div>
        </Transition>
      </div>

      <!-- Tournament list: skeleton / cards / empty -->
      <SkeletonCard v-if="store.tourLoadPhase.value === 'skeleton'" :count="4" />

      <div v-else-if="store.tournamentQueryError.value && !store.tours.value.length" class="bento-card empty-card">
        <div class="empty-title">{{ store.tournamentQueryError.value }}</div>
        <button type="button" class="btn btn-soft pressable" @click="store.queryEvents(undefined, true)">重新查询</button>
      </div>

      <Transition v-else name="page-fade" mode="out-in">
        <div v-if="!activeList.length" :key="`empty-${store.eventTab.value}`" class="bento-card empty-card">
          <div class="empty-title">
            {{
              store.listCollapsedReason.value
                ? store.listCollapsedReason.value
                : store.eventTab.value === 'mine'
                  ? '当前地区还没有已订阅或已报名的赛事'
                  : '当前地区没有可订阅或可报名的赛事'
            }}
          </div>
        </div>

        <div
          v-else
          :id="store.eventTab.value === 'mine' ? 'myList' : 'tourList'"
          :key="`list-${store.eventTab.value}`"
          class="cards-stack"
        >
          <TransitionGroup name="card-list">
            <TournamentCard
              v-for="item in activeList"
              :key="item.tournament_id"
              :item="item"
              :compact="store.eventTab.value === 'mine'"
              :subscribed="store.mine.has(String(item.tournament_id))"
              :picked="store.pickedTours.has(String(item.tournament_id))"
              :action="store.getTourActionState(item)"
              :loading-detail="isLoadingBar"
              @toggle-pick="(tid, checked) => store.toggleSelectTour(tid, checked)"
              @action="handleTourAction(item)"
            />
          </TransitionGroup>
        </div>
      </Transition>
    </div>
  </section>
</template>

<style scoped>
.events-main {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.filter-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.filter-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  gap: 8px;
  align-items: center;
}

.filter-btn {
  min-height: 42px;
  padding: 0 14px;
}

.info-line {
  font-size: 12px;
  line-height: 1.4;
}

.status-slot {
  min-height: 42px;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.empty-card {
  text-align: center;
  padding: 32px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.empty-title {
  color: var(--fg-muted);
  font-size: 14px;
  font-weight: 500;
}

@media (max-width: 400px) {
  .filter-row {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
  .filter-btn {
    grid-column: 1 / -1;
  }
}
</style>
