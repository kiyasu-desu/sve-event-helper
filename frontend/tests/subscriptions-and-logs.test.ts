import { describe, expect, it, vi } from 'vitest';
import { createAppStore } from '../src/stores/appStore';

describe('subscriptions monitoring, log stability, and shared busy lock', () => {
  it('sorts account groups independently of active account and expands/collapses all', async () => {
    const store = createAppStore({ appRoot: '/' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        json: async () => ({
          ok: true,
          active_account_id: '10002',
          accounts: [
            { account_id: '10001', uid: 10001, name: 'test-acct-a', nickname: 'test-acct-a', version: 1, active: false },
            { account_id: '10002', uid: 10002, name: 'test-acct-b', nickname: 'test-acct-b', version: 1, active: true },
          ],
          sub_count: 2,
          subs_grouped: {
            '10002': [{ key: '10002|ev2', account_id: '10002', tournament_id: 'ev2', name: 'E2', logs: ['l2'] }],
            '10001': [{ key: '10001|ev1', account_id: '10001', tournament_id: 'ev1', name: 'E1', logs: ['l1'] }],
          },
        }),
      })),
    );
    await store.refresh();
    expect(store.subsSortedAccountIds.value).toEqual(['10001', '10002']);

    store.toggleExpandAllSubs();
    expect(store.expandedSubKeys.has('10001|ev1')).toBe(true);
    expect(store.expandedSubKeys.has('10002|ev2')).toBe(true);

    store.toggleExpandAllSubs();
    expect(store.expandedSubKeys.size).toBe(0);
  });

  it('removes confirmed cancelled card immediately and guards matching account+event busy lock', async () => {
    const store = createAppStore({ appRoot: '/' });
    let resolveUnsub!: (v: unknown) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.startsWith('/api/unsubscribe')) {
          return new Promise((r) => {
            resolveUnsub = (d) => r({ json: async () => d });
          });
        }
        return {
          json: async () => ({
            ok: true,
            active_account_id: '10001',
            accounts: [{ account_id: '10001', uid: 10001, name: 'test-acct-a', nickname: 'test-acct-a', version: 1, active: true }],
            mine: ['ev1'],
            sub_count: 1,
            subs_grouped: {
              '10001': [{ key: '10001|ev1', account_id: '10001', tournament_id: 'ev1', name: 'E1', logs: [] }],
            },
          }),
        };
      }),
    );

    await store.refresh();
    const task = store.unsubFromSubsPage('10001|ev1');
    store.overlay.settleConfirm(true);
    await vi.waitFor(() => expect(store.subscriptionBusy.has('10001|ev1')).toBe(true));

    resolveUnsub({ ok: true });
    await task;
    expect(store.subscriptionBusy.has('10001|ev1')).toBe(false);
    expect(store.subsStatus.value?.kind).toBe('ok');
  });

  it('keeps last successful subscription snapshot when offline', async () => {
    const store = createAppStore({ appRoot: '/' });
    let offline = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        if (offline) throw new Error('offline');
        return {
          json: async () => ({
            ok: true,
            sub_count: 1,
            subs_grouped: {
              '10001': [{ key: '10001|ev1', account_id: '10001', tournament_id: 'ev1', name: 'E1', logs: ['ok'] }],
            },
          }),
        };
      }),
    );
    await store.refresh();
    offline = true;
    await store.refresh();
    expect(store.subsTotalCount.value).toBe(1);
    expect(store.subsStateError.value).toContain('网络不可用');
  });
});
