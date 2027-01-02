export const NATIVE_SCHEME = 'sve://';

export const BOUND_ROUTES = new Set([
  '/api/tournaments',
  '/api/my_tournaments',
  '/api/detail',
  '/api/enroll',
  '/api/cancel',
  '/api/subscribe',
  '/api/unsubscribe',
]);

export function getAppRoot(pathname = location.pathname): string {
  return pathname.replace(/^\/+/, '/').replace(/[^/]*$/, '');
}

export function inApp(): boolean {
  return typeof window !== 'undefined' && Boolean(window.__SVE_APP__);
}

export function getAppVersionCode(): number {
  if (typeof window === 'undefined') return 0;
  return Number(window.__SVE_VER__?.code) || 0;
}

export function nativeCall(action: string): boolean {
  if (!inApp()) return false;
  try {
    location.href = NATIVE_SCHEME + action;
    return true;
  } catch {
    return false;
  }
}

export function netErr(err: unknown): { ok: false; code?: string; error: string } {
  const msg = err && typeof err === 'object' && 'message' in err ? String((err as Error).message) : String(err);
  return { ok: false, error: `网络异常（${msg}）` };
}

export function safeGetStorage(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

export function safeSetStorage(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    // Restricted storage environments fall back to memory state.
  }
}

export function safeRemoveStorage(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors.
  }
}

export function isValidRepoUrl(url: string): boolean {
  return /^https:\/\/github\.com\/[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/.test(url);
}

export function readProjectRepositoryUrl(): string {
  if (typeof document === 'undefined') return '';
  const raw = document.querySelector('meta[name="sve-repository"]')?.getAttribute('content') || '';
  return isValidRepoUrl(raw) ? raw : '';
}

export function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function requestJson<T = Record<string, unknown>>(
  path: string,
  opts: RequestInit = {},
  appRoot = getAppRoot(),
): Promise<T> {
  const sep = path.includes('?') ? '&' : '?';
  const url = `${appRoot}${path.slice(1)}${sep}_=${Date.now()}`;
  const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
  const res = await fetch(url, Object.assign({}, opts, { headers }));
  return (await res.json()) as T;
}
