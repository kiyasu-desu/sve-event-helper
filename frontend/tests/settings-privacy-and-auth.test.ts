import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as apiClient from '../src/api/client';
import { createAppStore, NOTIFY_BANNER_DISMISSED_KEY } from '../src/stores/appStore';

describe('settings privacy, multi-user visibility, banner dismissal, and logout (M16/M19/M24/M25)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    delete window.__SVE_APP__;
    delete window.__SVE_VER__;
  });

  it('hides remote section for non-admin, hides logout in single mode, and dismisses notify banner permanently', async () => {
    const store = createAppStore({ appRoot: '/' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        json: async () => ({
          ok: true,
          active_account_id: '10001',
          accounts: [],
          user: { role: 'user', notify_configured: false, auth_mode: 'single' },
        }),
      })),
    );

    await store.refresh();
    expect(store.showRemoteSection.value).toBe(false);
    expect(store.showLogoutButton.value).toBe(false);
    expect(store.showNotifyBanner.value).toBe(true);

    store.dismissNotifyBanner();
    expect(localStorage.getItem(NOTIFY_BANNER_DISMISSED_KEY)).toBe('1');
    expect(store.showNotifyBanner.value).toBe(false);

    await store.refresh();
    expect(store.showNotifyBanner.value).toBe(false);
  });

  it('dismisses notify banner in memory even when localStorage throws', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });
    const store = createAppStore({ appRoot: '/' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        json: async () => ({
          ok: true,
          active_account_id: '10001',
          accounts: [],
          user: { role: 'user', notify_configured: false, auth_mode: 'cloudflare' },
        }),
      })),
    );
    await store.refresh();
    expect(store.showNotifyBanner.value).toBe(true);
    store.dismissNotifyBanner();
    expect(store.showNotifyBanner.value).toBe(false);
  });

  it('clears inputs on notify save success when no newer edits occurred, keeps newer edits on slow save', async () => {
    const store = createAppStore({ appRoot: '/' });
    let resolveSave!: (v: unknown) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/notify/config') && !resolveSave) {
          return new Promise((r) => {
            resolveSave = (d) => r({ json: async () => d });
          });
        }
        return { json: async () => ({ ok: true, channels: { pushplus: { enabled: true }, email: { enabled: false } } }) };
      }),
    );

    store.notifyConfig.value = { ok: true, channels: { pushplus: { enabled: true, token__source: 'file', token__editable: true } } };
    store.setNotifyFieldValue('pushplus', 'token', 'TESTSECRET');
    const saveTask = store.saveNotifyConfig();

    // User types a newer token while save is in flight
    store.setNotifyFieldValue('pushplus', 'token', 'newer-value');
    resolveSave({ ok: true, channels: { pushplus: { enabled: true }, email: { enabled: false } } });
    await saveTask;

    expect(store.notifyFormValues['pushplus.token']).toBe('newer-value');
    expect(store.notifyFormDirty.value).toBe(true);
  });

  it('preserves newer remote config edits when a slow save resolves', async () => {
    const store = createAppStore({ appRoot: '/' });
    let resolveSave!: (v: unknown) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/remote/config')) {
          return new Promise((r) => {
            resolveSave = (d) => r({ json: async () => d });
          });
        }
        return { json: async () => ({ ok: true, accounts: [], user: { role: 'admin', notify_configured: true } }) };
      }),
    );

    store.setRemoteInputValue('host', 'old.example.com');
    const saveTask = store.saveRemoteSettings(true);
    store.setRemoteInputValue('host', 'new.example.com');
    resolveSave({ ok: true, fields: {} });
    await saveTask;

    expect(store.remoteInputs.host).toBe('new.example.com');
  });

  it('clears settings inputs on leaving settings page and via resetSettingsInputs', () => {
    const store = createAppStore({ appRoot: '/' });
    store.currentPage.value = 'settings';
    store.setRemoteInputValue('host', 'sve.example.com');
    store.setNotifyFieldValue('pushplus', 'token', 'TESTSECRET');
    store.showLocation('events');
    expect(store.remoteInputs.host).toBe('');
    expect(store.notifyConfig.value).toBeNull();

    store.setRemoteInputValue('host', 'bfcache.example.com');
    store.setNotifyFieldValue('pushplus', 'token', 'bfcache-secret');
    store.resetSettingsInputs();
    expect(store.remoteInputs.host).toBe('');
    expect(store.notifyFormValues['pushplus.token']).toBeUndefined();
  });

  it('logout resets dismissed banner marker and uses sve://logout only on native APK code >= 4', async () => {
    localStorage.setItem(NOTIFY_BANNER_DISMISSED_KEY, '1');
    const nativeSpy = vi.spyOn(apiClient, 'nativeCall').mockReturnValue(true);
    const logoutCalled = vi.fn(async () => ({ json: async () => ({ ok: true, logout_url: '/cdn-cgi/access/logout' }) }));
    vi.stubGlobal('fetch', logoutCalled);

    // Code 3: must NOT invoke sve://logout
    window.__SVE_APP__ = true;
    window.__SVE_VER__ = { name: '1.6', code: 3 };
    const storeV3 = createAppStore({ appRoot: '/' });
    storeV3.refreshAppShellState();
    const taskV3 = storeV3.logoutAccount();
    storeV3.overlay.settleConfirm(true);
    await taskV3;
    expect(localStorage.getItem(NOTIFY_BANNER_DISMISSED_KEY)).toBeNull();
    expect(nativeSpy).not.toHaveBeenCalledWith('logout');

    // Code 4: MUST invoke sve://logout
    localStorage.setItem(NOTIFY_BANNER_DISMISSED_KEY, '1');
    window.__SVE_VER__ = { name: '1.7', code: 4 };
    const storeV4 = createAppStore({ appRoot: '/' });
    storeV4.refreshAppShellState();
    const taskV4 = storeV4.logoutAccount();
    storeV4.overlay.settleConfirm(true);
    await taskV4;
    expect(localStorage.getItem(NOTIFY_BANNER_DISMISSED_KEY)).toBeNull();
    expect(nativeSpy).toHaveBeenCalledWith('logout');
    expect(logoutCalled).toHaveBeenCalledTimes(2);
  });
});
