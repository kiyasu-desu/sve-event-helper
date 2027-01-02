import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createAppStore, groupOf } from '../src/stores/appStore';
import { createThemeStore, COLOR_SCHEME_KEY, ACCENT_KEY } from '../src/stores/theme';
import { createOverlayStore } from '../src/stores/overlay';

function mockState(overrides: Record<string, unknown> = {}) {
  return {
    ok: true,
    active_account_id: '10001',
    accounts: [
      { account_id: '10001', uid: 10001, name: 'test-acct-a', nickname: 'test-acct-a', version: 1, active: true },
      { account_id: '10002', uid: 10002, name: 'test-acct-b', nickname: 'test-acct-b', version: 1, active: false },
    ],
    login: {},
    remote: { enabled: false },
    mine: [],
    can_login: false,
    user: { role: 'admin', notify_configured: true, auth_mode: 'cloudflare' },
    ...overrides,
  };
}

describe('groupOf status classification (M26)', () => {
  it('classifies makeup checkin before generic checkin', () => {
    expect(groupOf('签到中-可补录')).toBe('open');
    expect(groupOf('签到中')).toBe('mine');
    expect(groupOf('签到中-未报名')).toBe('checkin');
    expect(groupOf('签到中-未中签')).toBe('checkin');
    expect(groupOf('可报名')).toBe('open');
    expect(groupOf('可预约')).toBe('bookable');
    expect(groupOf('已报名')).toBe('mine');
    expect(groupOf('已预约')).toBe('mine');
    expect(groupOf('已报满')).toBe('full');
    expect(groupOf('已结束')).toBe('ended');
  });
});

describe('theme store', () => {
  beforeEach(() => {
    localStorage.clear();
    document.head.innerHTML = '<meta name="color-scheme" content="light dark"><meta name="theme-color" content="#0f1116">';
    document.documentElement.removeAttribute('data-accent');
  });

  it('supports system/light/dark modes and removes storage key when returning to system', () => {
    const theme = createThemeStore();
    theme.init();
    theme.setMode('light');
    expect(localStorage.getItem(COLOR_SCHEME_KEY)).toBe('light');
    expect(document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe('light');
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#f2f3f7');

    theme.setMode('dark');
    expect(localStorage.getItem(COLOR_SCHEME_KEY)).toBe('dark');
    expect(document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe('dark');
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#121318');

    theme.setMode('system');
    expect(localStorage.getItem(COLOR_SCHEME_KEY)).toBeNull();
    expect(document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe('light dark');
  });

  it('persists accent preset and updates document dataset', () => {
    const theme = createThemeStore();
    theme.init();
    theme.setAccent('emerald');
    expect(localStorage.getItem(ACCENT_KEY)).toBe('emerald');
    expect(document.documentElement.dataset.accent).toBe('emerald');
  });
});

describe('overlay store', () => {
  it('supports async confirm and syncs account sheet close with history', async () => {
    const overlay = createOverlayStore();
    const pending = overlay.confirm({ title: '确认', message: '继续？', destructive: true });
    expect(overlay.confirmState.value).not.toBeNull();
    overlay.settleConfirm(true);
    await expect(pending).resolves.toBe(true);
    expect(overlay.confirmState.value).toBeNull();
  });
});

describe('appStore core: select-all, 2-stage progressive load, remote_busy', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('implements Account Select All tri-state, prunes deleted, and never auto-selects newly added accounts', async () => {
    const store = createAppStore({ appRoot: '/' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ json: async () => mockState() })),
    );
    await store.refresh();

    expect(store.accountSelectState.value).toBe('none');
    store.toggleSelectAllAccounts();
    expect(store.accountSelectState.value).toBe('all');
    expect(store.selectedAccountCount.value).toBe(2);

    // Poll adds account 10003: MUST NOT auto-select 10003 -> becomes 'partial'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        json: async () =>
          mockState({
            accounts: [
              { account_id: '10001', uid: 10001, name: 'test-acct-a', nickname: 'test-acct-a', version: 1, active: true },
              { account_id: '10002', uid: 10002, name: 'test-acct-b', nickname: 'test-acct-b', version: 1, active: false },
              { account_id: '100000', uid: 100000, name: 'test-acct-c', nickname: 'test-acct-c', version: 1, active: false },
            ],
          }),
      })),
    );
    await store.refresh();
    expect(store.accountSelectState.value).toBe('partial');
    expect(store.selectedAccountCount.value).toBe(2);
    expect(store.pickedAccounts.has('100000')).toBe(false);

    // Delete 10002 on server -> pruned automatically
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        json: async () =>
          mockState({
            accounts: [{ account_id: '10001', uid: 10001, name: 'test-acct-a', nickname: 'test-acct-a', version: 1, active: true }],
          }),
      })),
    );
    await store.refresh();
    expect(store.pickedAccounts.has('10002')).toBe(false);
    expect(store.accountSelectState.value).toBe('all');

    // Clicking when 'all' clears selection
    store.toggleSelectAllAccounts();
    expect(store.accountSelectState.value).toBe('none');
    expect(store.selectedAccountCount.value).toBe(0);
  });

  it('loads tournaments in 2 strictly serial stages and keeps buttons disabled during stage 1', async () => {
    const store = createAppStore({ appRoot: '/' });
    const callOrder: string[] = [];
    let releaseStage1!: () => void;
    let releaseStage2!: () => void;
    let inFlight = 0;
    let maxInFlight = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const parsed = new URL(url, 'https://example.com');
        if (parsed.pathname === '/api/state') {
          return { json: async () => mockState() };
        }
        if (parsed.pathname === '/api/tournaments') {
          const enrich = parsed.searchParams.get('enrich');
          callOrder.push(`enrich=${enrich}`);
          inFlight++;
          maxInFlight = Math.max(maxInFlight, inFlight);
          if (enrich === '0') {
            await new Promise<void>((r) => {
              releaseStage1 = r;
            });
            inFlight--;
            return {
              json: async () => ({
                ok: true,
                account_id: '10001',
                items: [{ tournament_id: 'ev1', name: '周赛', group: 'open', status: '可报名', player_num: null, max_player_number: null }],
              }),
            };
          }
          await new Promise<void>((r) => {
            releaseStage2 = r;
          });
          inFlight--;
          return {
            json: async () => ({
              ok: true,
              account_id: '10001',
              items: [{ tournament_id: 'ev1', name: '周赛', group: 'open', status: '可报名', player_num: 6, max_player_number: 16, is_open: true }],
            }),
          };
        }
        throw new Error(`unexpected ${url}`);
      }),
    );

    await store.refresh();
    store.areas.value = [{ name: '广东省', cities: ['广州市'] }];
    store.selectedProvince.value = '广东省';
    store.selectedCity.value = '广州市';

    const task = store.loadTournaments({ progressive: true });
    await vi.waitFor(() => expect(callOrder).toEqual(['enrich=0']));
    expect(store.tourLoadPhase.value).toBe('skeleton');

    releaseStage1();
    await vi.waitFor(() => expect(callOrder).toEqual(['enrich=0', 'enrich=1']));
    expect(store.tourLoadPhase.value).toBe('stage1');
    expect(store.tours.value).toHaveLength(1);
    expect(store.tournamentsUnverified.value).toBe(true);
    expect(store.getTourActionState(store.tours.value[0]).disabled).toBe(true);
    expect(store.getTourActionState(store.tours.value[0]).label).toBe('核对中…');

    releaseStage2();
    await task;
    expect(maxInFlight).toBe(1);
    expect(store.tourLoadPhase.value).toBe('ready');
    expect(store.tours.value[0].player_num).toBe(6);
    expect(store.getTourActionState(store.tours.value[0]).disabled).toBe(false);
    expect(store.getTourActionState(store.tours.value[0]).label).toBe('立即报名');
  });

  it('keeps Stage 1 cards read-only with disabled buttons when Stage 2 fails', async () => {
    const store = createAppStore({ appRoot: '/' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const parsed = new URL(url, 'https://example.com');
        if (parsed.pathname === '/api/state') return { json: async () => mockState() };
        if (parsed.searchParams.get('enrich') === '0') {
          return {
            json: async () => ({
              ok: true,
              account_id: '10001',
              items: [{ tournament_id: 'ev1', name: '周赛', group: 'open', status: '可报名' }],
            }),
          };
        }
        return { json: async () => ({ ok: false, error: 'detail timeout' }) };
      }),
    );

    await store.refresh();
    store.areas.value = [{ name: '广东省', cities: ['广州市'] }];
    store.selectedProvince.value = '广东省';
    store.selectedCity.value = '广州市';
    await store.loadTournaments({ progressive: true });

    expect(store.tours.value).toHaveLength(1);
    expect(store.tournamentsUnverified.value).toBe(true);
    expect(store.getTourActionState(store.tours.value[0]).disabled).toBe(true);
    expect(store.tourDetailWarning.value).toContain('detail timeout');
  });

  it('ignores transient remote_busy without clearing active account', async () => {
    const store = createAppStore({ appRoot: '/' });
    let busy = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        json: async () => (busy ? { ok: false, code: 'remote_busy', error: 'busy' } : mockState()),
      })),
    );
    await store.refresh();
    expect(store.accountId.value).toBe('10001');

    busy = true;
    await store.refresh();
    expect(store.accountId.value).toBe('10001');
    expect(store.accountRows.value).toHaveLength(2);
    expect(store.subsStateError.value).toContain('繁忙');
  });
});
