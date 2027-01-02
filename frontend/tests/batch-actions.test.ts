import { describe, expect, it, vi } from 'vitest';
import { createAppStore } from '../src/stores/appStore';

function state() {
  return {
    ok: true,
    active_account_id: '10001',
    accounts: [
      { account_id: '10001', uid: 10001, name: 'test-acct-a', nickname: 'test-acct-a', version: 1, active: true },
      { account_id: '10002', uid: 10002, name: 'test-acct-b', nickname: 'test-acct-b', version: 1, active: false },
    ],
    mine: ['ev1'],
    user: { role: 'admin', notify_configured: true, auth_mode: 'cloudflare' },
  };
}

describe('batch enroll and batch cancel contracts (M12/M14/M22)', () => {
  it('requires picks on both sides and hides batch bar on subs page or open modal', async () => {
    const store = createAppStore({ appRoot: '/' });
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => state() })));
    await store.refresh();

    expect(store.showBatchBar.value).toBe(false);
    store.pickedAccounts.add('10001');
    expect(store.showBatchBar.value).toBe(false);
    store.pickedTours.add('ev1');
    expect(store.showBatchBar.value).toBe(true);

    store.currentPage.value = 'subs';
    expect(store.showBatchBar.value).toBe(false);
    store.currentPage.value = 'events';
    store.overlay.openAccountSheet();
    expect(store.showBatchBar.value).toBe(false);
    store.overlay.dismissAccountSheet();
    expect(store.showBatchBar.value).toBe(true);
  });

  it('batch enroll clears only settled event picks when partial fail/pending occurs', async () => {
    const store = createAppStore({ appRoot: '/' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.startsWith('/api/state')) return { json: async () => state() };
        if (url.startsWith('/api/batch_enroll')) {
          return {
            json: async () => ({
              ok: true,
              results: [
                { account_id: '10001', tournament_id: 'ev1', result: 'ok' },
                { account_id: '10002', tournament_id: 'ev1', result: 'skip' },
                { account_id: '10001', tournament_id: 'ev2', result: 'ok' },
                { account_id: '10002', tournament_id: 'ev2', result: 'fail', reason: '已报满' },
              ],
            }),
          };
        }
        return { json: async () => ({ ok: true, account_id: '10001', items: [] }) };
      }),
    );

    await store.refresh();
    store.pickedAccounts.add('10001');
    store.pickedAccounts.add('10002');
    store.pickedTours.add('ev1');
    store.pickedTours.add('ev2');
    store.tours.value = [
      { tournament_id: 'ev1', name: '赛事1', group: 'open' },
      { tournament_id: 'ev2', name: '赛事2', group: 'open' },
    ];

    const task = store.runBatchAction('enroll');
    store.overlay.settleConfirm(true);
    await task;

    expect(store.overlay.batchResult.value?.title).toBe('批量报名结果');
    expect(store.overlay.batchResult.value?.counts).toEqual({ ok: 2, skip: 1, fail: 1, pending: 0 });
    expect(store.pickedTours.has('ev1')).toBe(false); // All settled
    expect(store.pickedTours.has('ev2')).toBe(true); // Partial failure kept
    expect(store.batchRunning.value).toBe(false);
  });

  it('batch cancel marks explicit validation rejection as fail and removes confirmed subscriptions on ok', async () => {
    const store = createAppStore({ appRoot: '/' });
    let mode = 'reject';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.startsWith('/api/state')) {
          return {
            json: async () => ({
              ...state(),
              subs_grouped: { '10001': [{ key: '10001|ev1', account_id: '10001', tournament_id: 'ev1', logs: [] }] },
              sub_count: 1,
            }),
          };
        }
        if (url.startsWith('/api/batch_cancel')) {
          if (mode === 'reject') {
            return { json: async () => ({ ok: false, code: 'batch_limit_exceeded', error: '超出上限' }) };
          }
          return {
            json: async () => ({
              ok: true,
              results: [{ account_id: '10001', tournament_id: 'ev1', result: 'ok' }],
            }),
          };
        }
        return { json: async () => ({ ok: true, account_id: '10001', items: [] }) };
      }),
    );

    await store.refresh();
    store.pickedAccounts.add('10001');
    store.pickedTours.add('ev1');
    store.tours.value = [{ tournament_id: 'ev1', name: '赛事1', group: 'mine' }];

    const t1 = store.runBatchAction('cancel');
    store.overlay.settleConfirm(true);
    await t1;
    expect(store.overlay.batchResult.value?.rows[0].result).toBe('fail');
    expect(store.overlay.batchResult.value?.rows[0].reason).toContain('超出上限');
    expect(store.pickedTours.has('ev1')).toBe(true);

    store.overlay.dismissBatchResult('events');
    mode = 'ok';
    const t2 = store.runBatchAction('cancel');
    store.overlay.settleConfirm(true);
    await t2;
    expect(store.overlay.batchResult.value?.title).toBe('批量取消结果');
    expect(store.pickedTours.has('ev1')).toBe(false);
    expect(store.mine.has('ev1')).toBe(false);
  });

  it('batch bar clear button clears picked tours while keeping selected accounts', async () => {
    const store = createAppStore({ appRoot: '/' });
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => state() })));
    await store.refresh();
    store.toggleSelectAllAccounts();
    store.pickedTours.add('ev1');
    store.clearBatchSelection();
    expect(store.pickedTours.size).toBe(0);
    expect(store.selectedAccountCount.value).toBe(2);
  });
});
