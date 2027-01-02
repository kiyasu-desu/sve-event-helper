import { computed, ref } from 'vue';
import { safeGetStorage, safeRemoveStorage, safeSetStorage } from '../api/client';

export type ThemeMode = 'system' | 'light' | 'dark';
export type AccentId = 'blue' | 'amber' | 'emerald' | 'violet' | 'rose';

export const COLOR_SCHEME_KEY = 'sve.color_scheme.v1';
export const ACCENT_KEY = 'sve.accent.v1';

export const ACCENT_PRESETS: Array<{ id: AccentId; label: string; swatch: string }> = [
  { id: 'blue', label: '晴空蓝', swatch: '#007aff' },
  { id: 'amber', label: '暖珀橙', swatch: '#f59e0b' },
  { id: 'emerald', label: '翡翠绿', swatch: '#10b981' },
  { id: 'violet', label: '紫罗兰', swatch: '#8b5cf6' },
  { id: 'rose', label: '珊瑚粉', swatch: '#f43f5e' },
];

const VALID_ACCENTS = new Set<string>(ACCENT_PRESETS.map((p) => p.id));

function readStoredMode(): ThemeMode {
  const raw = safeGetStorage(COLOR_SCHEME_KEY);
  return raw === 'light' || raw === 'dark' ? raw : 'system';
}

function readStoredAccent(): AccentId {
  const raw = safeGetStorage(ACCENT_KEY);
  return raw && VALID_ACCENTS.has(raw) ? (raw as AccentId) : 'blue';
}

function readOsDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function createThemeStore() {
  const mode = ref<ThemeMode>(readStoredMode());
  const accent = ref<AccentId>(readStoredAccent());
  const osDark = ref<boolean>(readOsDark());

  const resolvedScheme = computed<'light' | 'dark'>(() => {
    if (mode.value === 'light') return 'light';
    if (mode.value === 'dark') return 'dark';
    return osDark.value ? 'dark' : 'light';
  });

  function applyToDocument(): void {
    if (typeof document === 'undefined') return;
    const metaScheme = document.querySelector('meta[name="color-scheme"]');
    if (metaScheme) {
      metaScheme.setAttribute('content', mode.value === 'system' ? 'light dark' : mode.value);
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', resolvedScheme.value === 'dark' ? '#121318' : '#f2f3f7');
    }
    document.documentElement.dataset.accent = accent.value;
  }

  function setMode(next: ThemeMode): void {
    mode.value = next;
    if (next === 'system') {
      safeRemoveStorage(COLOR_SCHEME_KEY);
    } else {
      safeSetStorage(COLOR_SCHEME_KEY, next);
    }
    applyToDocument();
  }

  function setAccent(next: AccentId): void {
    accent.value = VALID_ACCENTS.has(next) ? next : 'blue';
    safeSetStorage(ACCENT_KEY, accent.value);
    applyToDocument();
  }

  let cleanup: (() => void) | null = null;

  function init(): () => void {
    if (cleanup) return cleanup;
    applyToDocument();

    const mql = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

    const onMediaChange = (e: MediaQueryListEvent) => {
      // Never remove a manually stored override when OS changes to match it.
      osDark.value = e.matches;
      applyToDocument();
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === COLOR_SCHEME_KEY || e.key === null) {
        mode.value = readStoredMode();
        applyToDocument();
      }
      if (e.key === ACCENT_KEY || e.key === null) {
        accent.value = readStoredAccent();
        applyToDocument();
      }
    };

    mql?.addEventListener?.('change', onMediaChange);
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', onStorage);
    }

    cleanup = () => {
      mql?.removeEventListener?.('change', onMediaChange);
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage);
      }
      cleanup = null;
    };
    return cleanup;
  }

  return {
    mode,
    accent,
    osDark,
    resolvedScheme,
    setMode,
    setAccent,
    applyToDocument,
    init,
  };
}

export type ThemeStore = ReturnType<typeof createThemeStore>;
