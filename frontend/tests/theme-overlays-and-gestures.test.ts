import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createOverlayStore } from '../src/stores/overlay';
import { createThemeStore, COLOR_SCHEME_KEY, ACCENT_KEY } from '../src/stores/theme';

describe('theme override stability and overlay history stack', () => {
  beforeEach(() => {
    localStorage.clear();
    document.head.innerHTML = '<meta name="color-scheme" content="light dark"><meta name="theme-color" content="#0f1116">';
  });

  it('keeps manual theme override when OS color scheme changes to match it', () => {
    const listeners: Array<(e: MediaQueryListEvent) => void> = [];
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => {
        listeners.push(fn);
      },
      removeEventListener: () => {},
    }));

    const theme = createThemeStore();
    const cleanup = theme.init();
    theme.setMode('dark');
    expect(localStorage.getItem(COLOR_SCHEME_KEY)).toBe('dark');

    // OS switches to dark -> manual 'dark' MUST remain stored
    for (const fn of listeners) fn({ matches: true } as MediaQueryListEvent);
    expect(localStorage.getItem(COLOR_SCHEME_KEY)).toBe('dark');
    expect(theme.mode.value).toBe('dark');
    cleanup();
  });

  it('syncs accent and scheme changes cleanly', () => {
    const theme = createThemeStore();
    theme.init();
    theme.setAccent('violet');
    expect(localStorage.getItem(ACCENT_KEY)).toBe('violet');
    expect(document.documentElement.dataset.accent).toBe('violet');
  });

  it('deduplicates repeated close calls for batch results and account sheet', () => {
    const overlay = createOverlayStore();
    const backSpy = vi.spyOn(history, 'back').mockImplementation(() => {});
    overlay.openAccountSheet();
    overlay.requestCloseAccountSheet();
    overlay.requestCloseAccountSheet();
    expect(backSpy).toHaveBeenCalledTimes(1);
    overlay.dismissAccountSheet();
    expect(overlay.accountSheetOpen.value).toBe(false);

    overlay.showBatchResult([], 'enroll', 'events');
    overlay.requestCloseBatchResult('events');
    overlay.requestCloseBatchResult('events');
    expect(backSpy).toHaveBeenCalledTimes(2);
    overlay.dismissBatchResult('events');
    expect(overlay.batchResult.value).toBeNull();
  });
});
