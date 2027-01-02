import { describe, expect, it, vi } from 'vitest';
import { createAppStore } from '../src/stores/appStore';

function state(overrides: Record<string, unknown> = {}) {
  return {
    ok: true,
    active_account_id: '10001',
    accounts: [
      { account_id: '10001', uid: 10001, name: 'test-shared', nickname: 'test-shared', version: 2, active: true },
      { account_id: '10002', uid: 10002, name: 'test-shared', nickname: 'test-shared', version: 1, active: false },
    ],
    deleted_accounts: [{ account_id: '10003', version: 4, label: '已删账号 (UID 10003)' }],
    pending_count: 2,
    login: {},
    remote: { enabled: false },
    mine: [],
    can_login: false,
    user: { role: 'admin', notify_configured: true, auth_mode: 'cloudflare' },
    ...overrides,
  };
}

describe('accounts, same nicknames, select-all, and M25 web login guidance', () => {
  it('excludes deleted accounts from Select All count and toggles cleanly', async () => {
    const store = createAppStore({ appRoot: '/' });
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => state() })));
    await store.refresh();

    expect(store.totalAccountCount.value).toBe(2);
    expect(store.deletedAccounts.value).toHaveLength(1);
    store.toggleSelectAllAccounts();
    expect(store.pickedAccounts.has('10001')).toBe(true);
    expect(store.pickedAccounts.has('10002')).toBe(true);
    expect(store.pickedAccounts.has('10003')).toBe(false);
    expect(store.accountSelectState.value).toBe('all');

    store.toggleSelectAccount('10001', false);
    expect(store.accountSelectState.value).toBe('partial');
    expect(store.selectedAccountCount.value).toBe(1);

    // Clicking while partial selects all remaining
    store.toggleSelectAllAccounts();
    expect(store.accountSelectState.value).toBe('all');
    expect(store.selectedAccountCount.value).toBe(2);

    // Clicking while all clears all
    store.toggleSelectAllAccounts();
    expect(store.accountSelectState.value).toBe('none');
  });

  it('distinguishes identical nicknames by UID and preserves selection after rename', async () => {
    const store = createAppStore({ appRoot: '/' });
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => state() })));
    await store.refresh();
    expect(store.accountLabel('10001')).toBe('test-shared (UID 10001)');
    expect(store.accountLabel('10002')).toBe('test-shared (UID 10002)');
    store.toggleSelectAccount('10001', true);

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        json: async () =>
          state({
            accounts: [
              { account_id: '10001', uid: 10001, name: 'test-renamed', nickname: 'test-renamed', version: 3, active: true },
              { account_id: '10002', uid: 10002, name: 'test-shared', nickname: 'test-shared', version: 1, active: false },
            ],
          }),
      })),
    );
    await store.refresh();
    expect(store.accountLabel('10001')).toBe('test-renamed (UID 10001)');
    expect(store.pickedAccounts.has('10001')).toBe(true);
  });

  it('clears view immediately on manual account switch and on deleting selected account', async () => {
    const store = createAppStore({ appRoot: '/' });
    const bodies: Array<{ url: string; body?: string }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, opts?: RequestInit) => {
        bodies.push({ url, body: opts?.body ? String(opts.body) : undefined });
        if (url.startsWith('/api/state')) return { json: async () => state() };
        return { json: async () => ({ ok: true, items: [] }) };
      }),
    );

    await store.refresh();
    store.tours.value = [{ tournament_id: 'old-ev', name: 'old', group: 'open' }];
    store.areas.value = [{ name: '广东省', cities: ['广州市'] }];
    store.selectedProvince.value = '广东省';
    store.selectedCity.value = '广州市';

    const switchPromise = store.selectAcct('10002');
    expect(store.tours.value).toEqual([]);
    expect(store.tourLoadPhase.value).toBe('skeleton');
    await switchPromise;

    const forgetPromise = store.forgetAcct('10001');
    store.overlay.settleConfirm(true);
    await forgetPromise;
    const forgetCall = bodies.find((b) => b.url.includes('/api/account/forget'));
    expect(forgetCall).toBeDefined();
    const parsed = JSON.parse(forgetCall!.body || '{}');
    expect(parsed.account_id).toBe('10001');
    expect(parsed.expected_version).toBe(2);
    expect(typeof parsed.operation_id).toBe('string');
  });

  it('manual profile refresh sends clicked ID and version even after another account is selected', async () => {
    const store = createAppStore({ appRoot: '/' });
    let captured = '';
    let resolveProfile!: () => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, opts?: RequestInit) => {
        if (url.includes('/api/account/profile/refresh')) {
          captured = String(opts?.body || '');
          await new Promise<void>((r) => {
            resolveProfile = r;
          });
          return { json: async () => ({ ok: true, account_id: '10002', nickname: 'test-shared' }) };
        }
        return { json: async () => state() };
      }),
    );
    await store.refresh();
    const refreshTask = store.refreshProfile('10002');
    // Switch active account while profile refresh is in flight
    await store.selectAcct('10001');
    resolveProfile();
    await refreshTask;
    expect(JSON.parse(captured)).toEqual({ account_id: '10002', expected_version: 1 });
  });

  it('preserves web login App guidance across 2s polls when can_login is false', async () => {
    const store = createAppStore({ appRoot: '/' });
    const fetchMock = vi.fn(async () => ({ json: async () => state({ can_login: false, login: {} }) }));
    vi.stubGlobal('fetch', fetchMock);
    await store.refresh();

    await store.startLogin();
    expect(store.showWebLoginGuidance.value).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1); // No /api/login/intent or /api/login/start sent

    await store.refresh();
    expect(store.showWebLoginGuidance.value).toBe(true);
  });

  it('handles native App login scheme and server switch hook cleanly', async () => {
    window.__SVE_APP__ = true;
    window.__SVE_VER__ = { name: '1.7', code: 4 };
    const store = createAppStore({ appRoot: '/' });
    store.refreshAppShellState();
    expect(store.isNativeApp.value).toBe(true);
    expect(store.appVersionCode.value).toBe(4);
    delete window.__SVE_APP__;
    delete window.__SVE_VER__;
  });
});
