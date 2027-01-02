<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { AppStore } from './stores/appStore';
import AccountListContent from './components/AccountListContent.vue';
import AccountSheet from './components/AccountSheet.vue';
import BackToTop from './components/BackToTop.vue';
import BatchActionBar from './components/BatchActionBar.vue';
import BatchResultDialog from './components/BatchResultDialog.vue';
import ConfirmDialog from './components/ConfirmDialog.vue';
import NavigationDock from './components/NavigationDock.vue';
import NavigationSidebar from './components/NavigationSidebar.vue';
import NotifySetupBanner from './components/NotifySetupBanner.vue';
import PullToRefresh from './components/PullToRefresh.vue';
import TopHeader from './components/TopHeader.vue';
import EventsView from './views/EventsView.vue';
import SettingsView from './views/SettingsView.vue';
import SubsView from './views/SubsView.vue';

const props = defineProps<{ store: AppStore }>();

const clock = ref('');
const scrolledDown = ref(false);
let clockTimer: ReturnType<typeof setInterval> | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let cleanupTheme: (() => void) | null = null;

function updateClock(): void {
  clock.value = new Date().toLocaleTimeString();
}

function updateScroll(): void {
  scrolledDown.value = window.scrollY > 80;
}

const showBackToTop = computed(() => scrolledDown.value && !props.store.overlay.anyModalOpen());

function scrollToTop(): void {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
}

function onPopState(): void {
  props.store.showLocation();
}

async function onOnline(): Promise<void> {
  const visit = props.store.pageVisit.value;
  await props.store.refresh();
  if (
    visit === props.store.pageVisit.value &&
    props.store.currentPage.value === 'events' &&
    (!props.store.areas.value.length || props.store.tournamentsUnverified.value)
  ) {
    await props.store.queryEvents(undefined, props.store.tours.value.length === 0);
  }
  if (visit === props.store.pageVisit.value && props.store.currentPage.value === 'settings') {
    await props.store.loadNotifyConfig();
  }
}

function onPageShow(e: PageTransitionEvent): void {
  if (e.persisted && props.store.pageFromUrl() === 'settings') {
    props.store.resetSettingsInputs();
    void props.store.refresh();
    void props.store.loadNotifyConfig();
  }
}

function onVisibilityChange(): void {
  if (document.hidden) {
    props.store.cancelPendingPull();
  } else {
    const visit = props.store.pageVisit.value;
    void props.store.refresh().then(() => {
      if (
        visit === props.store.pageVisit.value &&
        props.store.currentPage.value === 'events' &&
        (!props.store.areas.value.length ||
          props.store.tournamentsUnverified.value ||
          props.store.tourLoadPhase.value === 'refreshing')
      ) {
        return props.store.queryEvents(undefined, props.store.tours.value.length === 0);
      }
      return undefined;
    });
    if (props.store.currentPage.value === 'settings') {
      void props.store.loadNotifyConfig();
    }
  }
}

onMounted(() => {
  cleanupTheme = props.store.theme.init();
  history.scrollRestoration = 'manual';
  updateClock();
  updateScroll();

  window.addEventListener('popstate', onPopState);
  window.addEventListener('scroll', updateScroll, { passive: true });
  window.addEventListener('online', onOnline);
  window.addEventListener('pageshow', onPageShow);
  document.addEventListener('visibilitychange', onVisibilityChange);

  clockTimer = setInterval(updateClock, 1000);
  pollTimer = setInterval(() => {
    void props.store.refresh({ fromInterval: true });
  }, 2000);

  props.store.showLocation();
});

onBeforeUnmount(() => {
  cleanupTheme?.();
  if (clockTimer) clearInterval(clockTimer);
  if (pollTimer) clearInterval(pollTimer);
  window.removeEventListener('popstate', onPopState);
  window.removeEventListener('scroll', updateScroll);
  window.removeEventListener('online', onOnline);
  window.removeEventListener('pageshow', onPageShow);
  document.removeEventListener('visibilitychange', onVisibilityChange);
});
</script>

<template>
  <div class="app-shell">
    <NavigationSidebar
      :current-page="store.currentPage.value"
      :subs-count="store.subsTotalCount.value"
      :collapsed="store.sidebarCollapsed.value"
      :app-root="store.appRoot"
      :repo-url="store.projectRepoUrl.value"
      :show-logout="store.showLogoutButton.value"
      @navigate="store.navigate($event)"
      @toggle-collapse="store.sidebarCollapsed.value = !store.sidebarCollapsed.value"
      @logout="store.logoutAccount()"
    />

    <div class="app-main-wrap">
      <TopHeader
        :current-page="store.currentPage.value"
        :clock="clock"
        :offline="store.isOfflineError.value"
        :remote-on="store.remoteOn.value"
        :agent-ok="store.remoteState.value.agent_ok"
      />

      <NotifySetupBanner
        :visible="store.showNotifyBanner.value"
        @setup="store.goToNotifySetup()"
        @dismiss="store.dismissNotifyBanner()"
      />

      <main class="app-content" :class="{ 'has-batch-bar': store.showBatchBar.value }">
        <Transition name="page-fade" mode="out-in">
          <EventsView v-if="store.currentPage.value === 'events'" key="events" :store="store" />
          <SubsView v-else-if="store.currentPage.value === 'subs'" key="subs" :store="store" />
          <SettingsView v-else key="settings" :store="store" />
        </Transition>
      </main>
    </div>

    <NavigationDock
      :current-page="store.currentPage.value"
      :subs-count="store.subsTotalCount.value"
      :app-root="store.appRoot"
      @navigate="store.navigate($event)"
    />

    <BatchActionBar
      :visible="store.showBatchBar.value"
      :account-count="store.selectedAccountCount.value"
      :tour-count="store.pickedTours.size"
      :running="store.batchRunning.value"
      :active-action="store.batchAction.value"
      @enroll="store.runBatchAction('enroll')"
      @cancel="store.runBatchAction('cancel')"
      @clear="store.clearBatchSelection()"
    />

    <BackToTop
      :visible="showBackToTop"
      :raised="store.showBatchBar.value"
      @click="scrollToTop"
    />

    <PullToRefresh
      :disabled="store.overlay.anyModalOpen()"
      :on-refresh="() => store.pullToRefresh()"
    />

    <AccountSheet
      :open="store.overlay.accountSheetOpen.value"
      @request-close="store.overlay.requestCloseAccountSheet()"
    >
      <AccountListContent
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
    </AccountSheet>

    <BatchResultDialog
      :result="store.overlay.batchResult.value"
      @request-close="store.overlay.requestCloseBatchResult(store.currentPage.value)"
    />

    <ConfirmDialog
      :state="store.overlay.confirmState.value"
      @settle="store.overlay.settleConfirm($event)"
    />
  </div>
</template>
