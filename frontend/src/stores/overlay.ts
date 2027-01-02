import { ref } from 'vue';
import { randomId } from '../api/client';
import type { BatchResultRow, ConfirmOptions } from '../api/types';

let supportsDisplayTransition: boolean | undefined;

export function canTransitionDisplay(): boolean {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (typeof window === 'undefined' || !window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransition;
}

export function supportsTopLayerExit(): boolean {
  return typeof window !== 'undefined' && Boolean(window.CSS?.supports?.('overlay', 'auto')) && canTransitionDisplay();
}

export async function closeDialogSmoothly(dialog: HTMLDialogElement | null): Promise<void> {
  if (!dialog || !dialog.open) return;
  if (!supportsTopLayerExit()) {
    dialog.setAttribute('data-closing', '');
    const anims = typeof dialog.getAnimations === 'function' ? dialog.getAnimations({ subtree: true }) : [];
    if (anims.length > 0) {
      await Promise.race([
        Promise.allSettled(anims.map((a) => a.finished)),
        new Promise<void>((r) => setTimeout(r, 400)),
      ]);
    }
    if (!dialog.hasAttribute('data-closing')) return;
    dialog.removeAttribute('data-closing');
  }
  if (typeof dialog.close === 'function') dialog.close();
  else dialog.removeAttribute('open');
}

export interface BatchResultState {
  mode: 'enroll' | 'cancel';
  title: string;
  summary: string;
  counts: { ok: number; skip: number; fail: number; pending: number };
  rows: BatchResultRow[];
  historyKey: string;
  focusEl: HTMLElement | null;
  scrollY: number;
  page: string;
  closing: boolean;
}

export interface ConfirmState extends ConfirmOptions {
  historyKey: string;
  closing: boolean;
  resolve: (accepted: boolean) => void;
}

function waitForPopState(timeoutMs = 80): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      window.removeEventListener('popstate', finish);
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    window.addEventListener('popstate', finish, { once: true });
  });
}

export function createOverlayStore() {
  const accountSheetOpen = ref(false);
  const accountSheetHistoryKey = ref<string | null>(null);
  let accountSheetClosing = false;
  let accountSheetOriginFocus: HTMLElement | null = null;

  const batchResult = ref<BatchResultState | null>(null);
  const confirmState = ref<ConfirmState | null>(null);

  function anyModalOpen(): boolean {
    return accountSheetOpen.value || batchResult.value !== null || confirmState.value !== null;
  }

  function pushOverlayState(key: string, field: 'accountSheet' | 'batchResult' | 'confirmDialog'): void {
    try {
      const next = Object.assign({}, (history.state && typeof history.state === 'object') ? history.state : {}, {
        [field]: key,
      });
      history.pushState(next, '', location.href);
    } catch {
      // Ignore history errors in restricted test sandboxes.
    }
  }

  function openAccountSheet(): void {
    if (accountSheetOpen.value) return;
    accountSheetOriginFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const key = randomId();
    accountSheetHistoryKey.value = key;
    accountSheetClosing = false;
    accountSheetOpen.value = true;
    pushOverlayState(key, 'accountSheet');
  }

  function dismissAccountSheet(): void {
    if (!accountSheetOpen.value) return;
    accountSheetOpen.value = false;
    accountSheetHistoryKey.value = null;
    accountSheetClosing = false;
    const target = accountSheetOriginFocus;
    accountSheetOriginFocus = null;
    if (target && target.isConnected && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  }

  function requestCloseAccountSheet(): void {
    if (!accountSheetOpen.value) return;
    if (accountSheetHistoryKey.value && history.state?.accountSheet === accountSheetHistoryKey.value) {
      if (!accountSheetClosing) {
        accountSheetClosing = true;
        history.back();
      }
      return;
    }
    dismissAccountSheet();
  }

  function showBatchResult(rows: BatchResultRow[], mode: 'enroll' | 'cancel', currentPage: string): void {
    const counts = { ok: 0, skip: 0, fail: 0, pending: 0 };
    for (const row of rows) counts[row.result]++;
    const summary = `成功 ${counts.ok} · 跳过 ${counts.skip} · 失败 ${counts.fail} · 待确认 ${counts.pending}`;
    const key = randomId();
    const origin: BatchResultState = {
      mode,
      title: mode === 'cancel' ? '批量取消结果' : '批量报名结果',
      summary,
      counts,
      rows,
      historyKey: key,
      focusEl: document.activeElement instanceof HTMLElement ? document.activeElement : null,
      scrollY: typeof window !== 'undefined' ? window.scrollY : 0,
      page: currentPage,
      closing: false,
    };
    batchResult.value = origin;
    pushOverlayState(key, 'batchResult');
  }

  function dismissBatchResult(currentPage: string): void {
    const origin = batchResult.value;
    if (!origin) return;
    batchResult.value = null;
    const target = origin.focusEl;
    if (target && target.isConnected && target !== document.body && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
    if (origin.page === currentPage && typeof window !== 'undefined') {
      window.scrollTo(0, origin.scrollY);
    }
  }

  function requestCloseBatchResult(currentPage: string): void {
    const origin = batchResult.value;
    if (!origin) return;
    if (history.state?.batchResult === origin.historyKey) {
      if (!origin.closing) {
        origin.closing = true;
        history.back();
      }
      return;
    }
    dismissBatchResult(currentPage);
  }

  function confirm(opts: ConfirmOptions): Promise<boolean> {
    if (confirmState.value) {
      confirmState.value.resolve(false);
      confirmState.value = null;
    }
    return new Promise<boolean>((resolve) => {
      const key = randomId();
      confirmState.value = {
        ...opts,
        confirmText: opts.confirmText || '确认',
        cancelText: opts.cancelText || '取消',
        historyKey: key,
        closing: false,
        resolve,
      };
      pushOverlayState(key, 'confirmDialog');
    });
  }

  function dismissConfirm(accepted: boolean): void {
    const st = confirmState.value;
    if (!st) return;
    confirmState.value = null;
    st.resolve(accepted);
  }

  function settleConfirm(accepted: boolean): void {
    const st = confirmState.value;
    if (!st) return;
    if (history.state?.confirmDialog === st.historyKey) {
      if (!st.closing) {
        st.closing = true;
        confirmState.value = null;
        // Wait for history.back() popstate before resolving so an immediately opened
        // follow-up modal (e.g. BatchResultDialog) is never popped by this delayed back.
        const done = waitForPopState(80);
        try {
          history.back();
        } catch {
          st.resolve(accepted);
          return;
        }
        void done.then(() => st.resolve(accepted));
      }
      return;
    }
    dismissConfirm(accepted);
  }

  function syncWithHistoryState(currentPage: string): void {
    if (confirmState.value && history.state?.confirmDialog !== confirmState.value.historyKey) {
      dismissConfirm(false);
    }
    if (batchResult.value && history.state?.batchResult !== batchResult.value.historyKey) {
      dismissBatchResult(currentPage);
    }
    if (accountSheetOpen.value && history.state?.accountSheet !== accountSheetHistoryKey.value) {
      dismissAccountSheet();
    }
  }

  return {
    accountSheetOpen,
    batchResult,
    confirmState,
    anyModalOpen,
    openAccountSheet,
    dismissAccountSheet,
    requestCloseAccountSheet,
    showBatchResult,
    dismissBatchResult,
    requestCloseBatchResult,
    confirm,
    settleConfirm,
    dismissConfirm,
    syncWithHistoryState,
  };
}

export type OverlayStore = ReturnType<typeof createOverlayStore>;
