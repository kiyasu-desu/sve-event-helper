import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppStore } from '../src/stores/appStore';

function state(overrides: Record<string, unknown> = {}) {
  return {
    ok: true,
    active_account_id: '10001',
    accounts: [
      { account_id: '10001', uid: 10001, name: 'test-shared', nickname: 'test-shared', version: 1, active: true },
      { account_id: '10002', uid: 10002, name: 'test-shared', nickname: 'test-shared', version: 1, active: false },
    ],
    login: {},
    remote: { enabled: false },
    mine: [],
    can_login: false,
    user: { role: 'admin', notify_configured: true, auth_mode: 'cloudflare' },
    ...overrides,
  };
}

describe('events navigation, races, and M26 makeup contracts', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returning to events reloads cards, keeps selected area and valid picks, and blocks actions until ready', async () => {
    const store = createAppStore({ appRoot: '/' });
    const calls: URL[] = [];
    let releaseTours!: () => void;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        const url = new URL(path, 'https://example.com');
        calls.push(url);
        if (url.pathname === '/api/state') return { json: async () => state() };
        return new Promise((resolve) => {
          releaseTours = () =>
            resolve({
              json: async () => ({
                ok: true,
                account_id: '10001',
                items: [
                  { tournament_id: 'ev-open', name: 'ev-open', group: 'open', status: '可报名', is_open: true, player_num: 3, max_player_number: 16 },
                  { tournament_id: 'ev-enrolling', name: 'ev-enrolling', group: 'mine', status: '已报名', player_num: 4, max_player_number: 16 },
                ],
              }),
            });
        });
      }),
    );

    store.currentPage.value = 'subs';
    store.areas.value = [{ name: '测试省', cities: ['测试市'] }];
    store.selectedProvince.value = '测试省';
    store.selectedCity.value = '测试市';
    store.pickedAccounts.add('10001');
    store.pickedTours.add('ev-open');
    store.pickedTours.add('ev-removed');
    store.tours.value = [
      { tournament_id: 'ev-open', name: 'ev-open', group: 'open', status: '可报名', is_open: false },
      { tournament_id: 'ev-enrolling', name: 'ev-enrolling', group: 'open', status: '可报名' },
      { tournament_id: 'ev-removed', name: 'ev-removed', group: 'open', status: '可报名' },
    ];

    store.showLocation('events');
    expect(store.eventActionsUnverified.value).toBe(true);
    expect(store.getTourActionState(store.tours.value[0]).disabled).toBe(true);
    await Promise.all([
      store.subscribe('ev-open'),
      store.unsub('ev-open'),
      store.enroll('ev-open'),
      store.cancelEnroll('ev-open', 'ev-open', '已报名'),
    ]);
    expect(store.pickedTours.size).toBe(2);

    await vi.waitFor(() => expect(calls.map((u) => u.pathname)).toEqual(['/api/state', '/api/tournaments']));
    releaseTours();
    await vi.waitFor(() => expect(store.tourLoadPhase.value).toBe('ready'));

    expect(calls[1].searchParams.get('area')).toBe('测试省-测试市');
    expect(calls[1].searchParams.get('account_id')).toBe('10001');
    expect(store.openTours.value.map((t) => t.tournament_id)).toEqual(['ev-open']);
    expect(store.mineTours.value.map((t) => t.tournament_id)).toEqual(['ev-enrolling']);
    expect(store.pickedTours.has('ev-open')).toBe(true);
    expect(store.pickedTours.has('ev-removed')).toBe(false);
    expect(store.eventActionsUnverified.value).toBe(false);
  });

  it('ignores obsolete tournament responses from earlier visit or earlier account', async () => {
    const store = createAppStore({ appRoot: '/' });
    const stateResolvers: Array<(v: unknown) => void> = [];
    const tourResolvers: Array<(v: unknown) => void> = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(
        (path: string) =>
          new Promise((resolve) => {
            if (path.startsWith('/api/state')) stateResolvers.push((data) => resolve({ json: async () => data }));
            else tourResolvers.push((data) => resolve({ json: async () => data }));
          }),
      ),
    );

    store.areas.value = [{ name: '广东省', cities: ['广州市'] }];
    store.selectedProvince.value = '广东省';
    store.selectedCity.value = '广州市';
    store.showLocation('events');
    store.showLocation('subs');
    store.showLocation('events');

    stateResolvers[2](state());
    await vi.waitFor(() => expect(tourResolvers.length).toBe(1));
    stateResolvers[0](state());
    stateResolvers[1](state());
    await new Promise((r) => setTimeout(r, 10));
    expect(tourResolvers.length).toBe(1);

    // Wrong account_id in tournament response is ignored
    tourResolvers[0]({ ok: true, account_id: '10002', items: [{ tournament_id: 'bad', group: 'open' }] });
    await new Promise((r) => setTimeout(r, 10));
    expect(store.tours.value).toEqual([]);
  });

  it('waits for state recovery before unlocking actions after tournament query succeeds', async () => {
    const store = createAppStore({ appRoot: '/' });
    let stateFail = true;
    const posts: string[] = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, opts?: RequestInit) => {
        if (opts?.method === 'POST') posts.push(path);
        if (path.startsWith('/api/state')) {
          if (stateFail) throw new Error('offline');
          return { json: async () => state() };
        }
        return {
          json: async () => ({
            ok: true,
            account_id: '10001',
            items: [{ tournament_id: 'ev1', name: 'ev1', group: 'mine', status: '已报名' }],
          }),
        };
      }),
    );

    store.areas.value = [{ name: '广东省', cities: ['广州市'] }];
    store.selectedProvince.value = '广东省';
    store.selectedCity.value = '广州市';
    store.mine.add('ev1');
    store.accountId.value = '10001';
    store.showLocation('events');
    await vi.waitFor(() => expect(store.tours.value).toHaveLength(1));

    expect(store.eventActionsUnverified.value).toBe(true);
    expect(store.getTourActionState(store.tours.value[0]).disabled).toBe(true);
    await store.unsub('ev1');
    expect(posts).toEqual([]);

    stateFail = false;
    await store.refresh();
    expect(store.eventActionsUnverified.value).toBe(false);
    expect(store.getTourActionState(store.tours.value[0]).label).toBe('取消报名');
  });

  it('remembers last selected area in localStorage with Guangzhou fallback', async () => {
    const store = createAppStore({ appRoot: '/' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path.startsWith('/api/areas')) {
          return {
            json: async () => ({
              ok: true,
              provinces: [
                { name: '浙江省', cities: ['杭州市', '宁波市'] },
                { name: '广东省', cities: ['深圳市', '广州市'] },
              ],
            }),
          };
        }
        return { json: async () => ({ ok: true, items: [] }) };
      }),
    );

    await store.loadAreas();
    expect(store.selectedProvince.value).toBe('广东省');
    expect(store.selectedCity.value).toBe('广州市');

    await store.changeProvince('浙江省');
    expect(store.selectedCity.value).toBe('杭州市');
    expect(JSON.parse(localStorage.getItem('sve.area.v1') || '{}')).toEqual({ province: '浙江省', city: '杭州市' });

    const store2 = createAppStore({ appRoot: '/' });
    await store2.loadAreas();
    expect(store2.selectedProvince.value).toBe('浙江省');
    expect(store2.selectedCity.value).toBe('杭州市');
  });

  it('renders 立即补录 and calls /api/enroll for makeup checkin events (M26)', async () => {
    const store = createAppStore({ appRoot: '/' });
    const calls: Array<{ url: string; method?: string }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, opts?: RequestInit) => {
        calls.push({ url, method: opts?.method });
        if (url.startsWith('/api/state')) return { json: async () => state() };
        if (url.startsWith('/api/enroll')) return { json: async () => ({ ok: true, message: '补录成功' }) };
        return { json: async () => ({ ok: true, account_id: '10001', items: [] }) };
      }),
    );

    await store.refresh();
    store.areas.value = [{ name: '广东省', cities: ['广州市'] }];
    store.selectedProvince.value = '广东省';
    store.selectedCity.value = '广州市';
    const makeupTour = {
      tournament_id: 'mk-1',
      name: '补录赛',
      group: 'open' as const,
      status: '签到中-未报名',
      is_open: true,
      makeup: true,
    };
    const act = store.getTourActionState(makeupTour);
    expect(act.label).toBe('立即补录');
    expect(act.kind).toBe('makeup');
    expect(act.disabled).toBe(false);

    await store.enroll('mk-1');
    expect(calls.some((c) => c.url.includes('/api/enroll') && c.method === 'POST')).toBe(true);
    expect(calls.some((c) => c.url.includes('/api/subscribe'))).toBe(false);
  });

  it('protects optimistic enroll/subscribe actions from late poll overrides and wrong account epoch', async () => {
    const store = createAppStore({ appRoot: '/' });
    let resolveSub!: (v: unknown) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.startsWith('/api/state')) return { json: async () => state() };
        if (url.startsWith('/api/subscribe')) {
          return new Promise((r) => {
            resolveSub = (d) => r({ json: async () => d });
          });
        }
        return { json: async () => ({ ok: true, account_id: '10001', items: [] }) };
      }),
    );

    await store.refresh();
    const pending = store.subscribe('ev-9');
    expect(store.pendingActions.get('ev-9')).toBe('subscribe');
    await store.refresh();
    expect(store.mine.has('ev-9')).toBe(true);

    resolveSub({ ok: true, account_id: '10001' });
    await pending;
    await store.refresh();
    // Grace window preserves subscribed state even though server state returned mine: []
    expect(store.mine.has('ev-9')).toBe(true);
  });

  it('works cleanly with prefixed deployment mount path', async () => {
    const store = createAppStore({ appRoot: '/sve/' });
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(url);
        return { json: async () => state() };
      }),
    );
    expect(store.pageFromUrl('/sve/subs')).toBe('subs');
    expect(store.pageFromUrl('/sve/settings')).toBe('settings');
    await store.refresh();
    expect(urls[0].startsWith('/sve/api/state')).toBe(true);
  });

  it('handles offline failures keeping account data and refreshes on recovery', async () => {
    const store = createAppStore({ appRoot: '/' });
    let fail = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        if (fail) throw new Error('network down');
        return { json: async () => state() };
      }),
    );
    await store.refresh();
    expect(store.accountRows.value).toHaveLength(2);

    fail = true;
    await store.refresh();
    expect(store.isOfflineError.value).toBe(true);
    expect(store.accountRows.value).toHaveLength(2);
    expect(store.connectionError.value).toContain('网络不可用');

    fail = false;
    await store.refresh();
    expect(store.isOfflineError.value).toBe(false);
    expect(store.connectionError.value).toBe('');
  });

  it('late home failure cannot supersede a newer settled response', async () => {
    const store = createAppStore({ appRoot: '/' });
    const resolvers: Array<{ ok: (v: unknown) => void; err: (e: Error) => void }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise((resolve, reject) => {
            resolvers.push({ ok: (v) => resolve({ json: async () => v }), err: reject });
          }),
      ),
    );
    const p1 = store.refresh();
    const p2 = store.refresh();
    resolvers[1].ok(state());
    await p2;
    resolvers[0].err(new Error('late timeout'));
    await p1;
    expect(store.isOfflineError.value).toBe(false);
    expect(store.accountRows.value).toHaveLength(2);
  });
});
