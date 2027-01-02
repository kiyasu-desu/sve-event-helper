import { describe, expect, it, vi } from 'vitest';
import { createAppStore } from '../src/stores/appStore';

describe('progressive 2-stage loading and remote_busy coordination', () => {
  it('pauses interval /api/state poll while remote tournament query is in flight', async () => {
    const store = createAppStore({ appRoot: '/' });
    let stateCalls = 0;
    let releaseTour!: () => void;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.startsWith('/api/state')) {
          stateCalls++;
          return {
            json: async () => ({
              ok: true,
              active_account_id: '10001',
              accounts: [{ account_id: '10001', uid: 10001, name: 'test-acct-a', nickname: 'test-acct-a', version: 1, active: true }],
              remote: { enabled: true, agent_ok: true },
              mine: [],
            }),
          };
        }
        await new Promise<void>((r) => {
          releaseTour = r;
        });
        return { json: async () => ({ ok: true, account_id: '10001', items: [] }) };
      }),
    );

    await store.refresh();
    expect(stateCalls).toBe(1);
    store.areas.value = [{ name: '广东省', cities: ['广州市'] }];
    store.selectedProvince.value = '广东省';
    store.selectedCity.value = '广州市';
    store.tours.value = [{ tournament_id: 'ev1', name: 'ev1', group: 'open' }];

    const loadTask = store.loadTournaments({ progressive: false });
    await vi.waitFor(() => expect(releaseTour).toBeDefined());

    // Interval poll MUST be skipped while remote tournament query is in flight
    await store.refresh({ fromInterval: true });
    expect(stateCalls).toBe(1);

    releaseTour();
    await loadTask;

    // After query finishes, interval poll resumes normally
    await store.refresh({ fromInterval: true });
    expect(stateCalls).toBe(2);
  });

  it('keeps existing cards visible during same-region refresh (no clearing flash)', async () => {
    const store = createAppStore({ appRoot: '/' });
    let releaseRefresh!: () => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.startsWith('/api/state')) {
          return {
            json: async () => ({
              ok: true,
              active_account_id: '10001',
              accounts: [{ account_id: '10001', uid: 10001, name: 'test-acct-a', nickname: 'test-acct-a', version: 1, active: true }],
              mine: [],
            }),
          };
        }
        await new Promise<void>((r) => {
          releaseRefresh = r;
        });
        return {
          json: async () => ({
            ok: true,
            account_id: '10001',
            items: [{ tournament_id: 'ev1', name: 'ev1', group: 'open', status: '可报名', player_num: 12, max_player_number: 16 }],
          }),
        };
      }),
    );

    await store.refresh();
    store.areas.value = [{ name: '广东省', cities: ['广州市'] }];
    store.selectedProvince.value = '广东省';
    store.selectedCity.value = '广州市';
    store.tours.value = [{ tournament_id: 'ev1', name: 'ev1', group: 'open', status: '可报名', player_num: 5, max_player_number: 16 }];

    const task = store.loadTournaments({ progressive: false });
    await vi.waitFor(() => expect(store.tourLoadPhase.value).toBe('refreshing'));
    expect(store.tours.value).toHaveLength(1); // Still visible!
    expect(store.getTourActionState(store.tours.value[0]).disabled).toBe(true);

    releaseRefresh();
    await task;
    expect(store.tourLoadPhase.value).toBe('ready');
    expect(store.tours.value[0].player_num).toBe(12);
  });

  it('aborts pull refresh cleanly when switching tabs without reporting connection error', async () => {
    const store = createAppStore({ appRoot: '/' });
    const signals: Array<AbortSignal | null | undefined> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, opts?: RequestInit) => {
        signals.push(opts?.signal);
        return new Promise(() => {});
      }),
    );
    const pull = store.pullToRefresh();
    store.showLocation('subs');
    expect(signals[0]?.aborted).toBe(true);
    expect(store.connectionError.value).toBe('');
    void pull;
  });
});
