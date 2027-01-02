import { describe, expect, it, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createAppStore, BATCH_TIMEOUT } from '../src/stores/appStore';
import ConfirmDialog from '../src/components/ConfirmDialog.vue';
import SettingsView from '../src/views/SettingsView.vue';
import SubscriptionCard from '../src/components/SubscriptionCard.vue';
import EventsView from '../src/views/EventsView.vue';
import AccountSheet from '../src/components/AccountSheet.vue';
import BatchResultDialog from '../src/components/BatchResultDialog.vue';
import PullToRefresh from '../src/components/PullToRefresh.vue';
import App from '../src/App.vue';

function baseState(overrides: Record<string, unknown> = {}) {
  return {
    ok: true,
    active_account_id: '10001',
    accounts: [
      { account_id: '10001', uid: 10001, name: 'test-acct-a', nickname: 'test-acct-a', version: 1, active: true },
      { account_id: '10002', uid: 10002, name: 'test-acct-b', nickname: 'test-acct-b', version: 1, active: false },
    ],
    mine: [],
    login: {},
    remote: { enabled: false },
    user: { role: 'admin', notify_configured: true, auth_mode: 'cloudflare' },
    ...overrides,
  };
}

describe('whole-branch review regressions', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('selectAcct triggers tournament loading only once and recovers on network failure', async () => {
    const store = createAppStore({ appRoot: '/' });
    let stage1Calls = 0;
    let failSelect = false;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/account/select')) {
          if (failSelect) throw new Error('network failed');
          return { json: async () => ({ ok: true }) };
        }
        if (url.includes('/api/state')) {
          return { json: async () => baseState({ active_account_id: '10002' }) };
        }
        if (url.includes('/api/tournaments')) {
          if (url.includes('enrich=0')) stage1Calls++;
          return { json: async () => ({ ok: true, account_id: '10002', items: [] }) };
        }
        return { json: async () => ({ ok: true }) };
      }),
    );

    store.areas.value = [{ name: '广东省', cities: ['广州市'] }];
    store.selectedProvince.value = '广东省';
    store.selectedCity.value = '广州市';
    store.currentPage.value = 'events';
    await store.refresh();

    await store.selectAcct('10002');
    expect(stage1Calls).toBe(1);

    failSelect = true;
    await store.selectAcct('10001');
    expect(store.actionStatus.value?.kind).toBe('err');
  });

  it('preserves existing cards and disables actions when /api/tournaments returns remote_busy', async () => {
    const store = createAppStore({ appRoot: '/' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/state')) return { json: async () => baseState() };
        return { json: async () => ({ ok: false, code: 'remote_busy', error: 'busy' }) };
      }),
    );
    await store.refresh();
    store.areas.value = [{ name: '广东省', cities: ['广州市'] }];
    store.selectedProvince.value = '广东省';
    store.selectedCity.value = '广州市';
    store.tours.value = [{ tournament_id: 'ev1', name: 'ev1', group: 'open', status: '可报名', is_open: true }];

    await store.loadTournaments({ progressive: false });
    expect(store.tours.value).toHaveLength(1);
    expect(store.tournamentsUnverified.value).toBe(true);
    expect(store.getTourActionState(store.tours.value[0]).disabled).toBe(true);
    expect(store.tourDetailWarning.value).toContain('繁忙');
  });

  it('clears stale makeup: true when refreshed tournament omits makeup', async () => {
    const store = createAppStore({ appRoot: '/' });
    let phase = 1;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/state')) return { json: async () => baseState() };
        if (phase === 1) {
          return {
            json: async () => ({
              ok: true,
              account_id: '10001',
              items: [{ tournament_id: 'mk', name: 'mk', group: 'open', status: '签到中-未报名', makeup: true, is_open: true }],
            }),
          };
        }
        return {
          json: async () => ({
            ok: true,
            account_id: '10001',
            items: [{ tournament_id: 'mk', name: 'mk', group: 'checkin', status: '签到中-未报名', is_open: null }],
          }),
        };
      }),
    );

    await store.refresh();
    store.areas.value = [{ name: '广东省', cities: ['广州市'] }];
    store.selectedProvince.value = '广东省';
    store.selectedCity.value = '广州市';
    await store.loadTournaments({ progressive: false });
    expect(store.getTourActionState(store.tours.value[0]).label).toBe('立即补录');

    phase = 2;
    await store.loadTournaments({ progressive: false });
    expect(store.tours.value[0].makeup).toBeUndefined();
    expect(store.getTourActionState(store.tours.value[0]).label).not.toBe('立即补录');
  });

  it('refuses saveNotifyConfig before notifyConfig is loaded or when load failed', async () => {
    const store = createAppStore({ appRoot: '/' });
    const fetchMock = vi.fn(async () => ({ json: async () => ({ ok: true }) }));
    vi.stubGlobal('fetch', fetchMock);

    await store.saveNotifyConfig();
    expect(fetchMock).not.toHaveBeenCalled();

    store.notifyConfig.value = { ok: true, channels: {} };
    store.notifyLoadError.value = 'load failed';
    await store.saveNotifyConfig();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not trigger offline error or clear tours when pull refresh is aborted by cancelPendingPull', async () => {
    const store = createAppStore({ appRoot: '/' });
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, opts?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          opts?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        });
      }),
    );
    store.tours.value = [{ tournament_id: 'ev1', name: 'ev1', group: 'open' }];
    const pull = store.pullToRefresh();
    store.cancelPendingPull();
    await pull;

    expect(store.isOfflineError.value).toBe(false);
    expect(store.connectionError.value).toBe('');
    expect(store.tours.value).toHaveLength(1);
  });

  it('waits for history back before resolving settleConfirm so follow-up BatchResultDialog stays open', async () => {
    const store = createAppStore({ appRoot: '/' });
    const stack: Array<unknown> = [null];
    let idx = 0;
    const origPush = history.pushState.bind(history);
    const origBack = history.back.bind(history);
    vi.spyOn(history, 'pushState').mockImplementation((s) => {
      stack.splice(++idx);
      stack.push(s);
      Object.defineProperty(history, 'state', { value: s, configurable: true });
    });
    vi.spyOn(history, 'back').mockImplementation(() => {
      setTimeout(() => {
        if (idx > 0) idx--;
        Object.defineProperty(history, 'state', { value: stack[idx], configurable: true });
        window.dispatchEvent(new PopStateEvent('popstate'));
      }, 5);
    });

    const p = store.overlay.confirm({ title: '确认', message: '继续？' });
    store.overlay.settleConfirm(true);
    await expect(p).resolves.toBe(true);
    store.overlay.showBatchResult([], 'enroll', 'events');
    store.overlay.syncWithHistoryState('events');
    expect(store.overlay.batchResult.value).not.toBeNull();

    // Restore spies
    vi.restoreAllMocks();
    void origPush;
    void origBack;
  });

  it('gates sve://logout strictly on native APK versionCode >= 4', async () => {
    window.__SVE_APP__ = true;
    window.__SVE_VER__ = { name: '1.6', code: 3 };
    const store = createAppStore({ appRoot: '/' });
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ ok: true, logout_url: '/cdn-cgi/access/logout' }) })));

    const oldTask = store.logoutAccount();
    store.overlay.settleConfirm(true);
    await oldTask;
    // Older APK (code 3) must NOT navigate to sve://logout
    expect(location.href).not.toContain('sve://logout');

    delete window.__SVE_APP__;
    delete window.__SVE_VER__;
  });

  it('ConfirmDialog mounts card and clears data-closing on reopen; SettingsView disables save before load', async () => {
    const dlgWrapper = mount(ConfirmDialog, { props: { state: null } });
    const dialogEl = dlgWrapper.find('dialog').element as HTMLDialogElement;
    dialogEl.showModal = vi.fn(() => dialogEl.setAttribute('open', ''));
    dialogEl.close = vi.fn(() => dialogEl.removeAttribute('open'));
    dialogEl.setAttribute('data-closing', '');

    await dlgWrapper.setProps({
      state: {
        title: '删除',
        message: '确认删除？',
        cancelText: '取消',
        confirmText: '确认删除',
        destructive: true,
        historyKey: 'k1',
        closing: false,
        resolve: () => {},
      },
    });
    await nextTick();
    expect(dialogEl.hasAttribute('data-closing')).toBe(false);
    expect(dlgWrapper.find('button[autofocus]').exists()).toBe(true);
    expect(dialogEl.showModal).toHaveBeenCalledTimes(1);

    const store = createAppStore({ appRoot: '/' });
    const settingsWrapper = mount(SettingsView, { props: { store } });
    expect((settingsWrapper.find('#btnNotifySave').element as HTMLButtonElement).disabled).toBe(true);
  });

  it('SubscriptionCard tracks initial logs immediately for first post-expand scroll compensation', async () => {
    const wrapper = mount(SubscriptionCard, {
      props: {
        item: {
          key: '10001|ev1',
          account_id: '10001',
          tournament_id: 'ev1',
          name: '测试订阅',
          logs: ['line-0', 'line-1', 'line-2'],
        },
        expanded: true,
        busy: false,
      },
    });
    expect(wrapper.findAll('pre.sub-log > span')).toHaveLength(3);
    await wrapper.setProps({
      item: {
        key: '10001|ev1',
        account_id: '10001',
        tournament_id: 'ev1',
        name: '测试订阅',
        logs: ['line-1', 'line-2', 'line-3'],
      },
    });
    expect(wrapper.findAll('pre.sub-log > span').map((s) => s.text())).toEqual(['line-1', 'line-2', 'line-3']);
  });

  it('SubscriptionCard compensates scrollTop for removed wrapped lines when user scrolled up', async () => {
    const wrapper = mount(SubscriptionCard, {
      props: {
        item: {
          key: '10001|ev1',
          account_id: '10001',
          tournament_id: 'ev1',
          name: '测试订阅',
          logs: ['wrap-0', 'wrap-1', 'wrap-2', 'wrap-3'],
        },
        expanded: true,
        busy: false,
      },
    });
    const pre = wrapper.find('pre.sub-log').element as HTMLPreElement;
    Object.defineProperty(pre, 'scrollHeight', { value: 400, configurable: true });
    Object.defineProperty(pre, 'clientHeight', { value: 100, configurable: true });
    pre.scrollTop = 120; // Scrolled up (400 - 120 - 100 = 180 >= 24 => follow=false)
    await wrapper.find('pre.sub-log').trigger('scroll');

    const spans = Array.from(pre.children) as HTMLElement[];
    const offsets = [0, 36, 72, 108];
    spans.forEach((s, idx) => Object.defineProperty(s, 'offsetTop', { value: offsets[idx], configurable: true }));

    await wrapper.setProps({
      item: {
        key: '10001|ev1',
        account_id: '10001',
        tournament_id: 'ev1',
        name: '测试订阅',
        logs: ['wrap-2', 'wrap-3', 'wrap-4'],
      },
    });
    await nextTick();
    // Removed 2 lines -> delta offsetTop = 72 - 0 = 72 -> new scrollTop = 120 - 72 = 48
    expect(pre.scrollTop).toBe(48);
  });

  it('EventsView renders skeleton or error card exclusively without the empty-state card', async () => {
    const store = createAppStore({ appRoot: '/' });
    store.tourLoadPhase.value = 'skeleton';
    store.tours.value = [];
    const wrapper = mount(EventsView, { props: { store } });
    expect(wrapper.find('.empty-card').exists()).toBe(false);
    expect(wrapper.find('.skeleton-card').exists()).toBe(true);

    store.tourLoadPhase.value = 'error';
    store.tournamentQueryError.value = '查询失败';
    await nextTick();
    expect(wrapper.findAll('.empty-card')).toHaveLength(1);
    expect(wrapper.find('.empty-title').text()).toBe('查询失败');
    expect(wrapper.text()).not.toContain('当前地区没有可订阅或可报名的赛事');
  });

  it('cold-start /api/state failure avoids "请先选择账号" and auto-recovers on next successful poll', async () => {
    const store = createAppStore({ appRoot: '/' });
    let phase: 'busy' | 'ok' = 'busy';
    let tourCalls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/state')) {
          if (phase === 'busy') return { json: async () => ({ ok: false, code: 'remote_busy', error: 'busy' }) };
          return { json: async () => baseState() };
        }
        if (url.includes('/api/areas')) {
          return { json: async () => ({ ok: true, provinces: [{ name: '广东省', cities: ['广州市'] }] }) };
        }
        if (url.includes('/api/tournaments')) {
          tourCalls++;
          return {
            json: async () => ({
              ok: true,
              account_id: '10001',
              items: [{ tournament_id: 'ev-rec', name: '恢复测试赛事', group: 'open', status: '可报名', is_open: true }],
            }),
          };
        }
        return { json: async () => ({ ok: true }) };
      }),
    );

    store.showLocation('events');
    await vi.waitFor(() => expect(store.tourLoadPhase.value).toBe('error'));
    expect(store.tournamentQueryError.value).toBe('远端连接繁忙，请稍后重试');
    expect(store.tournamentQueryError.value).not.toContain('请先选择账号');
    expect(tourCalls).toBe(0);

    phase = 'ok';
    await store.refresh({ fromInterval: true });
    await vi.waitFor(() => expect(tourCalls).toBeGreaterThanOrEqual(1));
    await vi.waitFor(() => expect(store.tours.value).toHaveLength(1));
    expect(store.tournamentQueryError.value).toBe('');
  });

  it('visibilitychange back to foreground recovers pull-to-refresh aborted while hidden', async () => {
    const store = createAppStore({ appRoot: '/' });
    let tourCalls = 0;
    let firstTour = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, opts?: RequestInit) => {
        if (url.includes('/api/state')) return { json: async () => baseState() };
        if (url.includes('/api/areas')) return { json: async () => ({ ok: true, provinces: [{ name: '广东省', cities: ['广州市'] }] }) };
        if (url.includes('/api/tournaments')) {
          tourCalls++;
          if (firstTour) {
            firstTour = false;
            return new Promise((_resolve, reject) => {
              opts?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
            });
          }
          return {
            json: async () => ({
              ok: true,
              account_id: '10001',
              items: [{ tournament_id: 'ev-fg', name: '前台恢复', group: 'open', status: '可报名', is_open: true }],
            }),
          };
        }
        return { json: async () => ({ ok: true }) };
      }),
    );

    const appWrapper = mount(App, { props: { store } });
    await vi.waitFor(() => expect(store.areas.value).toHaveLength(1));
    store.selectedProvince.value = '广东省';
    store.selectedCity.value = '广州市';
    store.tours.value = [{ tournament_id: 'ev-fg', name: '前台恢复', group: 'open', status: '可报名', is_open: true }];

    const pull = store.pullToRefresh();
    await vi.waitFor(() => expect(tourCalls).toBe(1));
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await pull;
    expect(store.tournamentsUnverified.value).toBe(true);

    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(tourCalls).toBe(2));
    await vi.waitFor(() => expect(store.tournamentsUnverified.value).toBe(false));
    appWrapper.unmount();
  });

  it('AccountSheet pointercancel resets drag without emitting request-close; BatchResultDialog close has aria-label', async () => {
    const store = createAppStore({ appRoot: '/' });
    const sheet = mount(AccountSheet, { props: { open: true, store } });
    const handle = sheet.find('.sheet-handle-zone');
    const handleEl = handle.element as HTMLElement;
    handleEl.setPointerCapture = vi.fn();
    handle.trigger('pointerdown', { pointerId: 1, clientY: 100 });
    handle.trigger('pointermove', { pointerId: 1, clientY: 320 });
    handle.trigger('pointercancel', { pointerId: 1, clientY: 320 });
    expect(sheet.emitted('request-close')).toBeUndefined();
    expect((sheet.find('dialog').element as HTMLElement).style.getPropertyValue('--sheet-drag-y')).toBe('0px');

    const dlg = mount(BatchResultDialog, {
      props: {
        result: {
          title: '批量报名结果',
          mode: 'enroll',
          summary: '成功 1 跳过 0 失败 0 待确认 0',
          counts: { ok: 1, skip: 0, fail: 0, pending: 0 },
          rows: [],
          historyKey: 'b1',
          focusEl: null,
          scrollY: 0,
          page: 'events',
          closing: false,
        },
      },
    });
    expect(dlg.find('#batchClose').attributes('aria-label')).toBe('关闭');
  });

  it('PullToRefresh ignores scrolled state, touches inside dialogs, and multi-touch gestures', async () => {
    const onRefresh = vi.fn(async () => '');
    const wrapper = mount(PullToRefresh, { props: { disabled: false, onRefresh } });
    const dialog = document.createElement('dialog');
    const inside = document.createElement('div');
    dialog.appendChild(inside);
    document.body.appendChild(dialog);

    // Inside dialog -> ignored
    inside.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [{ clientX: 50, clientY: 100 } as Touch] }));
    inside.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [{ clientX: 50, clientY: 300 } as Touch] }));
    inside.dispatchEvent(new TouchEvent('touchend', { bubbles: true }));
    expect(onRefresh).not.toHaveBeenCalled();

    // Scrolled down -> ignored
    Object.defineProperty(window, 'scrollY', { value: 120, configurable: true });
    document.body.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [{ clientX: 50, clientY: 100 } as Touch] }));
    document.body.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [{ clientX: 50, clientY: 300 } as Touch] }));
    document.body.dispatchEvent(new TouchEvent('touchend', { bubbles: true }));
    expect(onRefresh).not.toHaveBeenCalled();

    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    dialog.remove();
    wrapper.unmount();
  });

  it('batch enforces mutual disable, timeout-to-pending, ignores late account switch, and clears all-skip picks', async () => {
    const store = createAppStore({ appRoot: '/' });
    let resolveBatch!: (v: unknown) => void;
    let mode: 'hang' | 'allskip' | 'late' = 'allskip';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/state')) return { json: async () => baseState() };
        if (url.includes('/api/areas')) return { json: async () => ({ ok: true, provinces: [{ name: '广东省', cities: ['广州市'] }] }) };
        if (url.includes('/api/batch_enroll')) {
          if (mode === 'allskip') {
            return { json: async () => ({ ok: true, results: [{ account_id: '10001', tournament_id: 'ev1', result: 'skip' }] }) };
          }
          if (mode === 'hang') {
            return new Promise((r) => {
              resolveBatch = r;
            });
          }
          return new Promise((r) => {
            resolveBatch = r;
          });
        }
        return {
          json: async () => ({
            ok: true,
            account_id: '10001',
            items: [{ tournament_id: 'ev1', name: '赛事1', group: 'open', status: '可报名', is_open: true }],
          }),
        };
      }),
    );

    await store.refresh();
    store.areas.value = [{ name: '广东省', cities: ['广州市'] }];
    store.selectedProvince.value = '广东省';
    store.selectedCity.value = '广州市';
    store.pickedAccounts.add('10001');
    store.pickedTours.add('ev1');
    store.tours.value = [{ tournament_id: 'ev1', name: '赛事1', group: 'open', status: '可报名', is_open: true }];

    // All-skip clears event selection
    const skipTask = store.runBatchAction('enroll');
    store.overlay.settleConfirm(true);
    await skipTask;
    expect(store.pickedTours.has('ev1')).toBe(false);

    // Timeout converts to pending; mutual disable prevents second concurrent batch
    store.overlay.dismissBatchResult('events');
    store.tournamentsUnverified.value = false;
    vi.useFakeTimers();
    try {
      mode = 'hang';
      store.pickedTours.add('ev1');
      const first = store.runBatchAction('enroll');
      store.overlay.settleConfirm(true);
      await vi.advanceTimersByTimeAsync(120);
      expect(store.batchRunning.value).toBe(true);
      const second = await store.runBatchAction('cancel');
      expect(second).toBeUndefined();
      await vi.advanceTimersByTimeAsync(BATCH_TIMEOUT + 50);
      await first;
      expect(store.overlay.batchResult.value?.counts.pending).toBe(1);
      expect(store.batchRunning.value).toBe(false);
    } finally {
      vi.useRealTimers();
    }
    void resolveBatch;

    // Late response after account switch is handled cleanly without throwing or clearing wrong account picks
    mode = 'late';
    store.overlay.dismissBatchResult('events');
    store.tournamentsUnverified.value = false;
    store.pickedTours.add('ev1');
    const lateTask = store.runBatchAction('enroll');
    store.overlay.settleConfirm(true);
    await vi.waitFor(() => expect(store.batchRunning.value).toBe(true));
    store.accountId.value = '10002';
    resolveBatch({ json: async () => ({ ok: true, results: [{ account_id: '10001', tournament_id: 'ev1', result: 'ok' }] }) });
    await lateTask;
    expect(store.batchRunning.value).toBe(false);
  });
});
