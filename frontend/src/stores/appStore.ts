import { computed, reactive, ref } from 'vue';
import {
  BOUND_ROUTES,
  getAppRoot,
  getAppVersionCode,
  inApp,
  nativeCall,
  netErr,
  randomId,
  readProjectRepositoryUrl,
  requestJson,
  safeGetStorage,
  safeRemoveStorage,
  safeSetStorage,
} from '../api/client';
import type {
  AccountRow,
  AccountSelectState,
  ApiStateResponse,
  BatchResultRow,
  DeletedAccountRow,
  EventTab,
  LoginState,
  NotifyConfigResponse,
  PageName,
  ProvinceArea,
  RemoteConfigView,
  SubscriptionItem,
  TourGroup,
  TourLoadPhase,
  TournamentItem,
  UserState,
} from '../api/types';
import { createOverlayStore, type OverlayStore } from './overlay';
import { createThemeStore, type ThemeStore } from './theme';

export const GROUP_LABEL: Record<string, string> = {
  open: '可报名',
  bookable: '可预约',
  mine: '我的',
  full: '已报满',
  checkin: '签到中',
  running: '赛事中',
  ended: '已结束',
  other: '其它',
};

export const HIDDEN_GROUPS = new Set<string>(['ended', 'cancelled', 'running']);
export const MANUAL_REFRESH_TIMEOUT = 30000;
export const BATCH_TIMEOUT = 120000;
export const CONFIRM_GRACE_MS = 15000;
export const ENROLL_GRACE_MS = 120000;

export const AREA_STORAGE_KEY = 'sve.area.v1';
export const NOTIFY_BANNER_DISMISSED_KEY = 'sve.notify_banner_dismissed.v1';

export const WEB_LOGIN_GUIDANCE_TEXT =
  '当前为网页端，受浏览器跨域限制无法直接读取网易登录凭据；请打开手机 App 登录当前账号后点击「新增账号」。';

export const NOTIFY_FIELDS: Record<'pushplus' | 'email', Array<[string, string]>> = {
  pushplus: [
    ['enabled', '启用'],
    ['token', 'Token'],
  ],
  email: [
    ['enabled', '启用'],
    ['smtp_host', 'SMTP 服务器'],
    ['smtp_port', '端口'],
    ['use_ssl', 'SSL'],
    ['username', '账号'],
    ['authcode', '授权码'],
    ['from_addr', '发件人'],
    ['to_addrs', '收件人（逗号分隔）'],
  ],
};

export const REMOTE_FIELD_LABELS: Record<string, string> = {
  host: '服务器地址',
  user: '登录用户',
  key: '私钥路径',
  ssh_port: 'SSH 端口',
  local_port: '转发端口',
};

export function groupOf(status?: string): TourGroup {
  if (!status) return 'other';
  if (status === '可报名') return 'open';
  // 补录必须放在 startsWith("签到") 之前，否则「签到中-可补录」会被误归为 checkin
  if (status.includes('补录')) return 'open';
  if (status === '可预约') return 'bookable';
  // 「签到中」（无「-未报名」/「-未中签」后缀）= 已报名正在签到
  if (status.startsWith('签到') && !status.includes('未报名') && !status.includes('未中签')) return 'mine';
  if (status === '已报名' || status === '已预约') return 'mine';
  if (status === '已报满') return 'full';
  if (status.startsWith('签到')) return 'checkin';
  if (status.startsWith('赛事中')) return 'running';
  if (status === '已结束') return 'ended';
  return 'other';
}

export function formatProfileText(a: AccountRow): string {
  const last = a.profile_updated_at ? new Date(a.profile_updated_at * 1000).toLocaleString() : '尚无成功刷新记录';
  const errors: Record<string, string> = {
    identity_mismatch: '官方身份不符',
    upstream_error: '官方接口暂不可用',
    invalid_response: '资料格式异常',
  };
  const next = a.profile_next_refresh_at ? new Date(a.profile_next_refresh_at * 1000).toLocaleTimeString() : '稍后';
  const state = a.profile_refreshing
    ? '刷新中'
    : a.profile_error
      ? errors[a.profile_error] || '刷新失败'
      : '等待刷新';
  return `最近成功：${last} · ${state} · 下次：${next}`;
}

export function settingsMessage(result: { code?: string; fields?: Record<string, unknown> } | null, fallback: string): string {
  const labels: Record<string, string> = {
    host: '服务器地址',
    user: '登录用户',
    key: '私钥路径',
    ssh_port: 'SSH 端口',
    local_port: '转发端口',
    'pushplus.token': '通知密钥',
    'email.smtp_host': 'SMTP 服务器',
    'email.smtp_port': '邮件端口',
    'email.username': '邮件账号',
    'email.authcode': '邮件授权码',
    'email.from_addr': '发件人',
    'email.to_addrs': '收件人',
  };
  if (result?.code === 'validation_failed') {
    const fields = Object.keys(result.fields || {})
      .map((key) => labels[key])
      .filter(Boolean);
    return fields.length ? '请检查或补充：' + fields.join('、') : '请检查设置字段';
  }
  if (result?.code === 'execution_handover_required') return '本机仍有缓存订阅，暂不能安全切换执行位置';
  if (result?.code === 'remote_busy') return '连接正在使用或切换，请稍后重试';
  return fallback;
}

export interface StatusBanner {
  message: string;
  kind: 'info' | 'ok' | 'err';
}

export interface AppStoreOptions {
  theme?: ThemeStore;
  overlay?: OverlayStore;
  appRoot?: string;
}

export function createAppStore(options: AppStoreOptions = {}) {
  const appRoot = options.appRoot ?? (typeof location !== 'undefined' ? getAppRoot(location.pathname) : '/');
  const theme = options.theme ?? createThemeStore();
  const overlay = options.overlay ?? createOverlayStore();

  // Environment / App shell flags (updated on MainActivity.onPageFinished hook)
  const isNativeApp = ref<boolean>(inApp());
  const appVersionCode = ref<number>(getAppVersionCode());
  const projectRepoUrl = ref<string>(readProjectRepositoryUrl());

  function refreshAppShellState(): void {
    isNativeApp.value = inApp();
    appVersionCode.value = getAppVersionCode();
    projectRepoUrl.value = readProjectRepositoryUrl();
  }

  // Navigation & scroll
  const currentPage = ref<PageName>('events');
  const eventTab = ref<EventTab>('open');
  const pageVisit = ref<number>(0);
  const scrollPositions: Record<PageName, number> = { events: 0, subs: 0, settings: 0 };
  let pendingEventsScroll: { offset: number; observed: number } | null = null;
  const sidebarCollapsed = ref<boolean>(false);

  // Account & identity state
  const accountId = ref<string | null>(null);
  let accountEpoch = 0;
  let lastActive: string | null | undefined = undefined;
  let refreshSequence = 0;
  let settledRefreshSequence = 0;
  let tourSequence = 0;
  const accountRows = ref<AccountRow[]>([]);
  const deletedAccounts = ref<DeletedAccountRow[]>([]);
  const pendingCount = ref<number>(0);
  const canServerLogin = ref<boolean>(true);
  const loginState = ref<LoginState>({});
  const webLoginGuidanceVisible = ref<boolean>(false);
  const connectionError = ref<string>('');
  const isOfflineError = ref<boolean>(false);

  // Selection sets (reactive arrays/sets mirrored via Vue reactive Sets)
  const pickedAccounts = reactive(new Set<string>());
  const pickedTours = reactive(new Set<string>());

  // Tournaments & 2-stage loading
  const areas = ref<ProvinceArea[]>([]);
  const selectedProvince = ref<string>('');
  const selectedCity = ref<string>('');
  let areasRequest: Promise<void> | null = null;
  const tours = ref<TournamentItem[]>([]);
  const tourLoadPhase = ref<TourLoadPhase>('idle');
  const tournamentsUnverified = ref<boolean>(false);
  const requiredEventStateSequence = ref<number | null>(null);
  const tournamentQueryError = ref<string>('');
  const tourDetailWarning = ref<string>('');
  const listCollapsedReason = ref<string>('');
  const tourReloadHint = ref<string>('');

  // Optimistic states & grace windows
  const mine = reactive(new Set<string>());
  const pendingActions = reactive(new Map<string, 'subscribe' | 'unsub' | 'enroll' | 'cancel'>());
  const subscriptionBusy = reactive(new Set<string>());
  const confirmedSub = new Map<string, { want: boolean; until: number }>();
  const enrolledGrace = new Map<string, { want: boolean; until: number }>();

  // Status banners
  const actionStatus = ref<StatusBanner | null>(null);
  const subsStatus = ref<StatusBanner | null>(null);
  let actionStatusTimer: ReturnType<typeof setTimeout> | null = null;
  let subsStatusTimer: ReturnType<typeof setTimeout> | null = null;

  // Batch state
  const batchRunning = ref<boolean>(false);
  const batchAction = ref<'enroll' | 'cancel' | null>(null);

  // Subscriptions state
  const latestSubsState = ref<ApiStateResponse | null>(null);
  const subsStateError = ref<string>('');
  const expandedSubKeys = reactive(new Set<string>());

  // User, remote & settings
  const userState = ref<UserState>({ role: 'admin', notify_configured: true });
  const remoteState = ref<RemoteConfigView>({ enabled: false });
  const remoteOn = computed(() => Boolean(remoteState.value.enabled));
  const settingsConnectionError = ref<string>('正在读取最新设置状态…');
  const settingsConnectionVisible = ref<boolean>(true);
  const settingsActionStatus = ref<StatusBanner | null>(null);
  const remoteSettingsBusy = ref<boolean>(false);
  const pushAccountsBusy = ref<boolean>(false);
  const remoteInputs = reactive({ host: '', user: '', key: '', ssh_port: '', local_port: '' });
  let remoteEditVersion = 0;

  const notifyConfig = ref<NotifyConfigResponse | null>(null);
  const notifyLoadError = ref<string>('');
  const notifyFormDirty = ref<boolean>(false);
  const notifyFormValues = reactive<Record<string, string | boolean>>({});
  const notifySaving = ref<boolean>(false);
  const notifyTesting = ref<boolean>(false);
  let notifySequence = 0;
  let notifyEditVersion = 0;

  // Remote-lock contention guard
  let proxiedBusyCount = 0;

  // Notify banner dismissal
  const notifyBannerDismissed = ref<boolean>(safeGetStorage(NOTIFY_BANNER_DISMISSED_KEY) === '1');

  // Pull-to-refresh cancellation hook
  let activePullAbort: AbortController | null = null;
  let activePullTimedOut = false;

  // Derived helpers
  const accountMap = computed(() => {
    const m = new Map<string, AccountRow>();
    for (const row of accountRows.value) m.set(String(row.account_id), row);
    return m;
  });

  const activeAccount = computed(() => (accountId.value ? accountMap.value.get(accountId.value) || null : null));

  const totalAccountCount = computed(() => accountRows.value.length);
  const selectedAccountCount = computed(() => {
    let count = 0;
    for (const id of pickedAccounts) {
      if (accountMap.value.has(id)) count++;
    }
    return count;
  });

  const accountSelectState = computed<AccountSelectState>(() => {
    if (totalAccountCount.value === 0 || selectedAccountCount.value === 0) return 'none';
    if (selectedAccountCount.value >= totalAccountCount.value) return 'all';
    return 'partial';
  });

  const currentArea = computed(() => {
    if (!selectedProvince.value || !selectedCity.value) return '';
    return `${selectedProvince.value}-${selectedCity.value}`;
  });

  const currentCities = computed(() => {
    const prov = areas.value.find((p) => p.name === selectedProvince.value);
    return prov?.cities || [];
  });

  function isMineOrSubscribed(t: TournamentItem): boolean {
    return t.group === 'mine' || mine.has(String(t.tournament_id));
  }

  const visibleTours = computed(() => tours.value.filter((t) => !HIDDEN_GROUPS.has(t.group)));
  const openTours = computed(() => visibleTours.value.filter((t) => !isMineOrSubscribed(t)));
  const mineTours = computed(() => visibleTours.value.filter((t) => isMineOrSubscribed(t)));

  const listInfoText = computed(() => {
    if (tournamentQueryError.value) return tournamentQueryError.value;
    if (listCollapsedReason.value) return listCollapsedReason.value;
    if (tourReloadHint.value) return tourReloadHint.value;
    return `可订阅 / 报名 ${openTours.value.length} 场（共 ${tours.value.length} 场；已订阅、已报名或不可处理的 ${tours.value.length - openTours.value.length} 场在「已订阅 / 报名」或已隐藏）`;
  });

  const myInfoText = computed(() => {
    if (tournamentQueryError.value) return tournamentQueryError.value;
    const area = currentArea.value;
    if (!mineTours.value.length) return `${area}：当前地区没有已订阅或已报名的赛事`;
    const enrolled = mineTours.value.filter((t) => t.group === 'mine').length;
    return `${area}：已报名 ${enrolled} 场 · 已订阅待报名 ${mineTours.value.length - enrolled} 场`;
  });

  const eventActionsUnverified = computed(() => tournamentsUnverified.value || requiredEventStateSequence.value !== null);

  const showNotifyBanner = computed(() => {
    return (
      userState.value.notify_configured === false &&
      currentPage.value !== 'settings' &&
      !notifyBannerDismissed.value
    );
  });

  const showRemoteSection = computed(() => userState.value.role === 'admin');
  const showLogoutButton = computed(() => userState.value.auth_mode !== 'single');

  const hasBatchSelection = computed(() => {
    return (
      currentPage.value === 'events' &&
      !overlay.anyModalOpen() &&
      selectedAccountCount.value > 0 &&
      pickedTours.size > 0
    );
  });

  const showBatchBar = computed(() => {
    if (!hasBatchSelection.value) return false;
    if (!batchRunning.value && eventActionsUnverified.value) return false;
    return true;
  });

  const subsGrouped = computed<Record<string, SubscriptionItem[]>>(() => latestSubsState.value?.subs_grouped || {});
  const subsSortedAccountIds = computed(() => Object.keys(subsGrouped.value).sort((a, b) => a.localeCompare(b, 'zh')));
  const subsTotalCount = computed(() => latestSubsState.value?.sub_count || 0);
  const subsSummaryText = computed(() => {
    if (!latestSubsState.value) {
      return subsStateError.value || '正在读取订阅资料…';
    }
    return (
      subsStateError.value ||
      `共 ${subsTotalCount.value} 条订阅 · ${Object.keys(subsGrouped.value).length} 个账号 · 按账号分组，与当前登录账号无关`
    );
  });

  const showWebLoginGuidance = computed(() => {
    return webLoginGuidanceVisible.value && !isNativeApp.value && !canServerLogin.value;
  });

  function accountLabel(id: string | number): string {
    const row = accountMap.value.get(String(id));
    return row ? `${row.nickname || row.name} (UID ${row.account_id})` : `UID ${id}`;
  }

  function subscriptionKey(aid: string, tid: string): string {
    return `${aid}|${tid}`;
  }

  function setStatus(message: string, kind: 'info' | 'ok' | 'err' = 'info'): void {
    actionStatus.value = { message, kind };
    if (actionStatusTimer) clearTimeout(actionStatusTimer);
    actionStatusTimer = setTimeout(() => {
      actionStatus.value = null;
    }, 9000);
  }

  function setSubsStatus(message: string, kind: 'info' | 'ok' | 'err' = 'info'): void {
    subsStatus.value = { message, kind };
    if (subsStatusTimer) clearTimeout(subsStatusTimer);
    subsStatusTimer = setTimeout(() => {
      subsStatus.value = null;
    }, 9000);
  }

  function setSettingsStatus(message: string, kind: 'info' | 'ok' | 'err' = 'info'): void {
    settingsActionStatus.value = { message, kind };
  }

  function isProxiedPath(path: string): boolean {
    const clean = path.split('?')[0];
    return BOUND_ROUTES.has(clean) || clean === '/api/batch_enroll' || clean === '/api/batch_cancel' || clean === '/api/account/forget' || clean === '/api/account/profile/refresh';
  }

  async function api<T = Record<string, unknown>>(path: string, opts: RequestInit = {}): Promise<T> {
    const reqOpts: RequestInit = Object.assign({}, opts);
    const original = path.split('?')[0];
    let targetPath = path;

    if (BOUND_ROUTES.has(original)) {
      if (!accountId.value) return { ok: false, error: '请先选择账号' } as T;
      if (reqOpts.method === 'POST') {
        const payload = JSON.parse(String(reqOpts.body || '{}')) as Record<string, unknown>;
        if (!payload.account_id) payload.account_id = accountId.value;
        const row = accountMap.value.get(String(payload.account_id));
        payload.expected_version = row?.version;
        reqOpts.body = JSON.stringify(payload);
      } else {
        targetPath += (targetPath.includes('?') ? '&' : '?') + 'account_id=' + encodeURIComponent(accountId.value);
      }
    }
    if (original === '/api/state' && accountId.value) {
      targetPath += '?account_id=' + encodeURIComponent(accountId.value);
    }

    const trackBusy = isProxiedPath(original);
    if (trackBusy) proxiedBusyCount++;
    try {
      return await requestJson<T>(targetPath, reqOpts, appRoot);
    } finally {
      if (trackBusy) proxiedBusyCount = Math.max(0, proxiedBusyCount - 1);
    }
  }

  function toggleSelectAccount(id: string, checked?: boolean): void {
    const key = String(id);
    if (!accountMap.value.has(key)) return;
    const next = checked ?? !pickedAccounts.has(key);
    if (next) pickedAccounts.add(key);
    else pickedAccounts.delete(key);
  }

  function toggleSelectAllAccounts(): void {
    if (totalAccountCount.value === 0) return;
    if (accountSelectState.value === 'all') {
      pickedAccounts.clear();
    } else {
      for (const row of accountRows.value) {
        pickedAccounts.add(String(row.account_id));
      }
    }
  }

  function toggleSelectTour(tid: string, checked?: boolean): void {
    const key = String(tid);
    const next = checked ?? !pickedTours.has(key);
    if (next) pickedTours.add(key);
    else pickedTours.delete(key);
  }

  function clearBatchSelection(): void {
    pickedTours.clear();
  }

  function discardMovedEventsScroll(): void {
    if (typeof window === 'undefined') return;
    if (currentPage.value === 'events' && pendingEventsScroll && window.scrollY !== pendingEventsScroll.observed) {
      pendingEventsScroll = null;
    }
  }

  function clearAccountView(reason: string): void {
    tournamentQueryError.value = '';
    tourDetailWarning.value = '';
    tourReloadHint.value = '';
    pendingActions.clear();
    confirmedSub.clear();
    enrolledGrace.clear();
    mine.clear();
    pickedTours.clear();
    tours.value = [];
    listCollapsedReason.value = reason;
    tourLoadPhase.value = accountId.value ? 'skeleton' : 'idle';
  }

  function requireEventState(sequence: number): void {
    requiredEventStateSequence.value = Math.max(requiredEventStateSequence.value ?? 0, sequence);
  }

  function beginTournamentValidation(): number {
    tournamentsUnverified.value = true;
    return ++tourSequence;
  }

  function confirmState(tid: string, want: boolean): void {
    confirmedSub.set(String(tid), { want: Boolean(want), until: Date.now() + CONFIRM_GRACE_MS });
  }

  function confirmUnsubscription(tid: string): void {
    mine.delete(String(tid));
    confirmState(tid, false);
  }

  function confirmEnroll(tid: string, want: boolean): void {
    enrolledGrace.set(String(tid), { want: Boolean(want), until: Date.now() + ENROLL_GRACE_MS });
  }

  function reconcileEnrolled(): void {
    const now = Date.now();
    for (const [tid, rec] of Array.from(enrolledGrace)) {
      if (now > rec.until) {
        enrolledGrace.delete(tid);
        continue;
      }
      const t = tours.value.find((x) => String(x.tournament_id) === tid);
      if (!t) continue;
      if ((groupOf(t.status) === 'mine') === rec.want) {
        enrolledGrace.delete(tid);
      }
    }
  }

  function isEnrollForced(tid: string): 'enrolled' | 'not_enrolled' | null {
    const rec = enrolledGrace.get(String(tid));
    if (!rec) return null;
    if (Date.now() > rec.until) {
      enrolledGrace.delete(String(tid));
      return null;
    }
    return rec.want ? 'enrolled' : 'not_enrolled';
  }

  function getTourActionState(t: TournamentItem): {
    label: string;
    kind: 'busy' | 'unverified' | 'cancel_enroll' | 'unsub' | 'enroll' | 'makeup' | 'subscribe' | 'none';
    disabled: boolean;
    primary: boolean;
  } {
    const tid = String(t.tournament_id);
    if (pendingActions.has(tid) || (accountId.value && subscriptionBusy.has(subscriptionKey(accountId.value, tid)))) {
      return { label: '处理中…', kind: 'busy', disabled: true, primary: false };
    }
    if (eventActionsUnverified.value) {
      const label = tourLoadPhase.value === 'stage1' || tourLoadPhase.value === 'refreshing' ? '核对中…' : '待核对';
      return { label, kind: 'unverified', disabled: true, primary: false };
    }
    const forced = isEnrollForced(tid);
    if (forced === 'enrolled') {
      return { label: '取消报名', kind: 'cancel_enroll', disabled: false, primary: false };
    }
    if (mine.has(tid)) {
      return { label: '取消订阅', kind: 'unsub', disabled: false, primary: false };
    }
    if (t.group === 'open' && t.is_open === false) {
      return { label: '订阅', kind: 'subscribe', disabled: false, primary: true };
    }
    if (t.group === 'open') {
      if (t.makeup) return { label: '立即补录', kind: 'makeup', disabled: false, primary: true };
      return { label: '立即报名', kind: 'enroll', disabled: false, primary: true };
    }
    if (t.group === 'mine' && forced !== 'not_enrolled') {
      return {
        label: t.status === '已预约' ? '取消预约' : '取消报名',
        kind: 'cancel_enroll',
        disabled: false,
        primary: false,
      };
    }
    if (t.group === 'ended' || t.group === 'cancelled' || t.group === 'running') {
      return { label: '—', kind: 'none', disabled: true, primary: false };
    }
    return { label: '订阅', kind: 'subscribe', disabled: false, primary: true };
  }

  function setSubscriptionBusy(aid: string, tid: string, busy: boolean): boolean {
    const key = subscriptionKey(aid, tid);
    if (busy) {
      if (subscriptionBusy.has(key)) return false;
      subscriptionBusy.add(key);
    } else {
      subscriptionBusy.delete(key);
    }
    return true;
  }

  function removeConfirmedSubscription(aid: string, tid: string): void {
    const key = subscriptionKey(aid, tid);
    settledRefreshSequence = ++refreshSequence;
    const prev = latestSubsState.value?.subs_grouped;
    if (!prev) return;
    const rows = prev[aid];
    if (!rows?.some((r) => r.key === key)) return;
    const grouped = { ...prev };
    const remaining = rows.filter((r) => r.key !== key);
    if (remaining.length) grouped[aid] = remaining;
    else delete grouped[aid];
    latestSubsState.value = {
      ...latestSubsState.value!,
      subs_grouped: grouped,
      sub_count: Object.values(grouped).flat().length,
    };
  }

  function markSettingsUnavailable(): void {
    settingsConnectionError.value = '无法取得最新设置状态，请检查网络后重试。当前执行位置尚未确认。';
    settingsConnectionVisible.value = true;
  }

  function resetSettingsInputs(): void {
    notifyEditVersion++;
    remoteEditVersion++;
    notifySequence++;
    remoteInputs.host = '';
    remoteInputs.user = '';
    remoteInputs.key = '';
    remoteInputs.ssh_port = '';
    remoteInputs.local_port = '';
    notifyConfig.value = null;
    notifyLoadError.value = '';
    notifyFormDirty.value = false;
    for (const k of Object.keys(notifyFormValues)) delete notifyFormValues[k];
    settingsActionStatus.value = null;
  }

  function populateNotifyFormFromConfig(cfg: NotifyConfigResponse): void {
    const ch = cfg.channels || {};
    for (const name of ['pushplus', 'email'] as const) {
      const row = ch[name] || {};
      for (const [field] of NOTIFY_FIELDS[name]) {
        const key = `${name}.${field}`;
        if (field === 'enabled' || field === 'use_ssl') {
          notifyFormValues[key] = Boolean(row[field]);
        } else {
          notifyFormValues[key] = '';
        }
      }
    }
  }

  function setNotifyFieldValue(channel: 'pushplus' | 'email', field: string, value: string | boolean): void {
    notifyFormValues[`${channel}.${field}`] = value;
    notifyFormDirty.value = true;
    notifyEditVersion++;
  }

  function setRemoteInputValue(field: keyof typeof remoteInputs, value: string): void {
    remoteInputs[field] = value;
    remoteEditVersion++;
  }

  function dismissNotifyBanner(): void {
    notifyBannerDismissed.value = true;
    safeSetStorage(NOTIFY_BANNER_DISMISSED_KEY, '1');
  }

  function resetNotifyBannerDismissed(): void {
    notifyBannerDismissed.value = false;
    safeRemoveStorage(NOTIFY_BANNER_DISMISSED_KEY);
  }

  // ---- Core API refresh ----
  async function refresh(opts: { signal?: AbortSignal; reloadEventsOnAccountChange?: boolean; fromInterval?: boolean } = {}): Promise<void> {
    if (opts.fromInterval && remoteOn.value && proxiedBusyCount > 0) {
      return;
    }
    const reloadEventsOnAccountChange = opts.reloadEventsOnAccountChange ?? true;
    const visit = pageVisit.value;
    const sequence = ++refreshSequence;
    const epoch = accountEpoch;
    try {
      const s = await api<ApiStateResponse>('/api/state', { signal: opts.signal });
      if (opts.signal?.aborted || sequence < settledRefreshSequence || epoch !== accountEpoch) return;
      settledRefreshSequence = sequence;

      if (s.ok) {
        latestSubsState.value = s;
        subsStateError.value = '';
      } else {
        // Remote lock contention is transient: never wipe ACCOUNT_ID or bump ACCOUNT_EPOCH.
        if (s.code === 'remote_busy') {
          subsStateError.value = '远端连接繁忙，稍后自动重试';
          return;
        }
        subsStateError.value = s.error || '订阅资料暂不可用';
        markSettingsUnavailable();
        requireEventState(sequence + 1);
        connectionError.value = '暂时无法取得最新资料，请检查连接或存储';
        isOfflineError.value = true;
        if (s.code === 'identity_conflict' && accountId.value) {
          accountId.value = null;
          accountEpoch++;
          lastActive = null;
          clearAccountView('账号身份已变化，正在重新读取账号列表…');
        }
        if (s.code === 'storage_unavailable') {
          accountId.value = null;
          accountEpoch++;
          lastActive = null;
          clearAccountView('存储待核对，执行已暂停');
          setStatus('存储待核对，执行已暂停', 'err');
        }
        return;
      }

      connectionError.value = '';
      isOfflineError.value = false;
      settingsConnectionVisible.value = false;

      accountRows.value = s.accounts || [];
      deletedAccounts.value = s.deleted_accounts || [];
      pendingCount.value = s.pending_count || 0;

      // Prune deleted accounts from PICK_ACCTS; never auto-select new accounts.
      const validIds = new Set(accountRows.value.map((a) => String(a.account_id)));
      for (const id of Array.from(pickedAccounts)) {
        if (!validIds.has(id)) pickedAccounts.delete(id);
      }

      const nextAccountId = s.active_account_id || null;
      accountId.value = nextAccountId;

      if (lastActive !== undefined && nextAccountId !== lastActive) {
        lastActive = nextAccountId;
        accountEpoch++;
        webLoginGuidanceVisible.value = false;
        if (nextAccountId) {
          clearAccountView(`已切换为账号「${accountLabel(nextAccountId)}」，正在加载赛事列表…`);
          if (reloadEventsOnAccountChange && currentPage.value === 'events') {
            void loadTournaments({ progressive: true });
          }
        } else {
          clearAccountView('当前未登录账号。请先登录。');
        }
      } else if (lastActive === undefined) {
        lastActive = nextAccountId;
        if (
          nextAccountId &&
          reloadEventsOnAccountChange &&
          currentPage.value === 'events' &&
          (tourLoadPhase.value === 'error' || (tours.value.length === 0 && Boolean(tournamentQueryError.value)))
        ) {
          void queryEvents(undefined, true);
        }
      }

      canServerLogin.value = s.can_login !== false;
      const lg = s.login || {};
      if (lg.running || lg.ok || lg.error || lg.notice) {
        webLoginGuidanceVisible.value = false;
      }
      loginState.value = lg;

      remoteState.value = s.remote || { enabled: false };
      userState.value = s.user || { role: 'admin', notify_configured: true };

      // Merge server mine set with unconfirmed optimistic actions and grace windows
      const nextMine = new Set((s.mine || []).map(String));
      for (const [tid, kind] of pendingActions) {
        if (kind === 'subscribe') nextMine.add(tid);
        else if (kind === 'unsub') nextMine.delete(tid);
      }
      const now = Date.now();
      for (const [tid, rec] of Array.from(confirmedSub)) {
        if (now > rec.until) {
          confirmedSub.delete(tid);
          continue;
        }
        if (nextMine.has(tid) === rec.want) {
          confirmedSub.delete(tid);
          continue;
        }
        if (rec.want) nextMine.add(tid);
        else nextMine.delete(tid);
      }
      mine.clear();
      for (const tid of nextMine) mine.add(tid);

      if (requiredEventStateSequence.value !== null && sequence >= requiredEventStateSequence.value) {
        requiredEventStateSequence.value = null;
      }
    } catch {
      if (opts.signal?.aborted && !activePullTimedOut) return;
      if ((!opts.signal || visit === pageVisit.value) && sequence >= settledRefreshSequence && epoch === accountEpoch) {
        settledRefreshSequence = sequence;
        requireEventState(sequence + 1);
        subsStateError.value = '网络不可用，正在显示最近取得的订阅资料';
        connectionError.value = '网络不可用，正在显示最近取得的账号资料';
        isOfflineError.value = true;
        markSettingsUnavailable();
      }
    }
  }

  // ---- Areas ----
  function readSavedArea(): { province: string; city?: string } | null {
    const raw = safeGetStorage(AREA_STORAGE_KEY);
    if (!raw) return null;
    try {
      const obj = JSON.parse(raw);
      if (obj && typeof obj.province === 'string') return obj;
    } catch {
      return null;
    }
    return null;
  }

  function saveSelectedArea(province: string, city: string): void {
    if (!province || !city) return;
    safeSetStorage(AREA_STORAGE_KEY, JSON.stringify({ province, city }));
  }

  function fillCities(prefer?: string): void {
    const prov = areas.value.find((p) => p.name === selectedProvince.value);
    const cities = prov?.cities || [];
    if (prefer && cities.includes(prefer)) selectedCity.value = prefer;
    else if (cities.length) selectedCity.value = cities[0];
    else selectedCity.value = '';
  }

  async function loadAreas(): Promise<void> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), MANUAL_REFRESH_TIMEOUT);
    let r: { ok?: boolean; provinces?: ProvinceArea[] } | null = null;
    try {
      r = await api('/api/areas', { signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }
    if (!r?.ok || !r.provinces?.length) return;
    areas.value = r.provinces;
    const saved = readSavedArea();
    const savedIdx = saved ? areas.value.findIndex((p) => p.name === saved.province) : -1;
    if (savedIdx >= 0) {
      selectedProvince.value = areas.value[savedIdx].name;
      fillCities(saved?.city || '');
    } else {
      const gi = areas.value.findIndex((p) => p.name === '广东省');
      const idx = gi >= 0 ? gi : 0;
      selectedProvince.value = areas.value[idx].name;
      fillCities('广州市');
    }
  }

  // ---- Two-stage progressive tournament loading ----
  function mergeTournamentItems(incoming: TournamentItem[]): void {
    // Replace item objects so omitted optional fields (e.g. makeup) never leak from older responses.
    // Vue's :key="item.tournament_id" still preserves DOM nodes and FLIP transitions.
    tours.value = incoming.map((raw) => ({ ...raw, tournament_id: String(raw.tournament_id) }));
  }

  async function loadTournaments(opts: { signal?: AbortSignal; progressive?: boolean } = {}): Promise<void> {
    if (!selectedProvince.value || !selectedCity.value) {
      tourReloadHint.value = '请先选择省市';
      return;
    }
    const area = currentArea.value;
    const visit = pageVisit.value;
    const aid = accountId.value;
    const epoch = accountEpoch;
    const sequence = beginTournamentValidation();

    const isStale = () =>
      visit !== pageVisit.value ||
      aid !== accountId.value ||
      epoch !== accountEpoch ||
      sequence !== tourSequence ||
      area !== currentArea.value;

    const isExpectedAbort = () => Boolean(opts.signal?.aborted && !activePullTimedOut);

    const handleRemoteBusy = () => {
      tourDetailWarning.value = '远端连接繁忙，请稍后重试';
      tournamentsUnverified.value = true;
      tourReloadHint.value = '';
      tourLoadPhase.value = tours.value.length > 0 ? 'stage1' : 'error';
    };

    const useProgressive = opts.progressive ?? tours.value.length === 0;
    tourDetailWarning.value = '';
    listCollapsedReason.value = '';

    if (useProgressive) {
      tourLoadPhase.value = tours.value.length === 0 ? 'skeleton' : 'stage1';
      tourReloadHint.value = `查询 ${area} 中…`;

      // Stage 1: fast list without detail enrichment
      const r1 = await api<{ ok: boolean; code?: string; account_id?: string; items?: TournamentItem[]; error?: string }>(
        `/api/tournaments?area=${encodeURIComponent(area)}&enrich=0`,
        { signal: opts.signal },
      ).catch(netErr);

      if (isExpectedAbort()) return;
      if (opts.signal?.aborted && r1.ok) return;
      if (isStale()) return;
      if (r1.ok && r1.account_id && String(r1.account_id) !== String(aid)) return;

      if (!r1.ok) {
        if (r1.code === 'remote_busy') {
          handleRemoteBusy();
          return;
        }
        discardMovedEventsScroll();
        const scrollY = typeof window !== 'undefined' ? window.scrollY : 0;
        tournamentQueryError.value = r1.error || '查询失败';
        tours.value = [];
        tourLoadPhase.value = 'error';
        tourReloadHint.value = '';
        if (currentPage.value === 'events' && typeof window !== 'undefined' && window.scrollY < scrollY) {
          pendingEventsScroll = { offset: pendingEventsScroll?.offset ?? scrollY, observed: window.scrollY };
        }
        return;
      }

      tournamentQueryError.value = '';
      mergeTournamentItems(r1.items || []);
      // Stage 1 keeps buttons safely disabled until Stage 2 confirms windows & makeup eligibility!
      tourLoadPhase.value = 'stage1';
      tournamentsUnverified.value = true;
      tourReloadHint.value = `正在核对 ${area} 名额与报名窗口…`;

      // Stage 2: STRICTLY SERIAL after Stage 1 completes (avoids remote REMOTE_LOCK collision)
      const r2 = await api<{ ok: boolean; code?: string; account_id?: string; items?: TournamentItem[]; error?: string }>(
        `/api/tournaments?area=${encodeURIComponent(area)}&enrich=1`,
        { signal: opts.signal },
      ).catch(netErr);

      if (isExpectedAbort()) return;
      if (opts.signal?.aborted && r2.ok) return;
      if (isStale()) return;
      if (r2.ok && r2.account_id && String(r2.account_id) !== String(aid)) return;

      if (!r2.ok) {
        if (r2.code === 'remote_busy') {
          handleRemoteBusy();
          return;
        }
        // Keep Stage 1 cards visible read-only with buttons disabled!
        tourDetailWarning.value = `详情核对失败：${r2.error || '请稍后重试'}（当前为只读预览，请重试核对后再操作）`;
        tournamentsUnverified.value = true;
        tourLoadPhase.value = 'error';
        tourReloadHint.value = '';
        return;
      }

      mergeTournamentItems(r2.items || []);
    } else {
      // Same-region refresh / tab return / reloadAll(): keep cards visible, no clearing!
      tourLoadPhase.value = 'refreshing';
      tourReloadHint.value = `正在刷新 ${area} 最新名额与状态…`;
      const r = await api<{ ok: boolean; code?: string; account_id?: string; items?: TournamentItem[]; error?: string }>(
        `/api/tournaments?area=${encodeURIComponent(area)}&enrich=1`,
        { signal: opts.signal },
      ).catch(netErr);

      if (isExpectedAbort()) return;
      if (opts.signal?.aborted && r.ok) return;
      if (isStale()) return;
      if (r.ok && r.account_id && String(r.account_id) !== String(aid)) return;

      if (!r.ok) {
        if (r.code === 'remote_busy') {
          handleRemoteBusy();
          return;
        }
        discardMovedEventsScroll();
        const scrollY = typeof window !== 'undefined' ? window.scrollY : 0;
        tournamentQueryError.value = r.error || '查询失败';
        tours.value = [];
        tourLoadPhase.value = 'error';
        tourReloadHint.value = '';
        if (currentPage.value === 'events' && typeof window !== 'undefined' && window.scrollY < scrollY) {
          pendingEventsScroll = { offset: pendingEventsScroll?.offset ?? scrollY, observed: window.scrollY };
        }
        return;
      }

      tournamentQueryError.value = '';
      mergeTournamentItems(r.items || []);
    }

    const available = new Set(tours.value.filter((t) => !HIDDEN_GROUPS.has(t.group)).map((t) => String(t.tournament_id)));
    for (const id of Array.from(pickedTours)) {
      if (!available.has(id)) pickedTours.delete(id);
    }
    tournamentsUnverified.value = false;
    tourDetailWarning.value = '';
    tourReloadHint.value = '';
    tourLoadPhase.value = 'ready';
    discardMovedEventsScroll();
    reconcileEnrolled();
    if (currentPage.value === 'events' && pendingEventsScroll && typeof window !== 'undefined') {
      window.scrollTo(0, pendingEventsScroll.offset);
      pendingEventsScroll = null;
    }
  }

  async function queryEvents(signal?: AbortSignal, progressive?: boolean): Promise<void> {
    if (areas.value.length) return loadTournaments({ signal, progressive });
    const visit = pageVisit.value;
    const sequence = beginTournamentValidation();
    if (!areasRequest) {
      areasRequest = loadAreas()
        .catch(() => {})
        .finally(() => {
          areasRequest = null;
        });
    }
    await areasRequest;
    if (signal?.aborted || visit !== pageVisit.value || sequence !== tourSequence) return;
    if (areas.value.length) return loadTournaments({ signal, progressive });
    tourReloadHint.value = '暂时无法加载省市，请重试';
    tourLoadPhase.value = 'error';
  }

  function changeProvince(province: string): Promise<void> {
    selectedProvince.value = province;
    fillCities();
    return changeArea();
  }

  function changeCity(city: string): Promise<void> {
    selectedCity.value = city;
    return changeArea();
  }

  function changeArea(): Promise<void> {
    if (selectedProvince.value && selectedCity.value) {
      saveSelectedArea(selectedProvince.value, selectedCity.value);
    }
    pendingEventsScroll = null;
    tournamentQueryError.value = '';
    tourDetailWarning.value = '';
    pickedTours.clear();
    tours.value = [];
    tourLoadPhase.value = 'skeleton';
    return queryEvents(undefined, true);
  }

  async function reloadAll(): Promise<void> {
    const visit = pageVisit.value;
    await refresh();
    if (visit === pageVisit.value && currentPage.value === 'events') {
      await loadTournaments({ progressive: tours.value.length === 0 });
    }
  }

  // ---- Account actions ----
  async function selectAcct(id: string): Promise<void> {
    const previousId = accountId.value;
    accountEpoch++;
    refreshSequence++;
    clearAccountView('正在切换账号…');
    let result: { ok: boolean; error?: string };
    try {
      result = await api<{ ok: boolean; error?: string }>('/api/account/select', {
        method: 'POST',
        body: JSON.stringify({ account_id: id }),
      });
    } catch (e) {
      result = netErr(e);
    }
    if (!result.ok) {
      accountId.value = previousId;
      setStatus(result.error || '切换失败', 'err');
      await refresh({ reloadEventsOnAccountChange: false });
      await loadTournaments({ progressive: true });
      return;
    }
    accountId.value = id;
    lastActive = id;
    await refresh({ reloadEventsOnAccountChange: false });
    await loadTournaments({ progressive: true });
  }

  async function refreshProfile(id: string): Promise<void> {
    const row = accountMap.value.get(id);
    if (!row) return;
    try {
      const r = await api<{ ok: boolean; error?: string }>('/api/account/profile/refresh', {
        method: 'POST',
        body: JSON.stringify({ account_id: id, expected_version: row.version }),
      });
      setStatus(r.ok ? '资料刷新已排队' : r.error || '资料刷新失败', r.ok ? 'ok' : 'err');
    } catch {
      setStatus('网络不可用，保留最近资料', 'err');
    }
    await refresh();
  }

  async function forgetAcct(id: string): Promise<void> {
    const row = accountMap.value.get(id);
    if (!row) return;
    const ok = await overlay.confirm({
      title: '删除账号',
      message: `删除 ${accountLabel(id)}？该账号的自动报名订阅将停止，历史记录会保留。`,
      confirmText: '确认删除',
      cancelText: '取消',
      destructive: true,
    });
    if (!ok) return;
    if (!accountMap.value.has(id)) return;
    const result = await api<{ ok: boolean; error?: string }>('/api/account/forget', {
      method: 'POST',
      body: JSON.stringify({
        account_id: id,
        expected_version: row.version,
        operation_id: randomId(),
      }),
    });
    if (!result.ok) {
      setStatus(result.error || '删除失败', 'err');
      return;
    }
    pickedAccounts.delete(id);
    if (accountId.value === id) {
      accountId.value = null;
      accountEpoch++;
      lastActive = null;
      clearAccountView('账号已删除，正在重新读取账号列表…');
    }
    await refresh();
  }

  async function restoreAcct(id: string, version: number): Promise<void> {
    const ok = await overlay.confirm({
      title: '恢复账号',
      message: `恢复 UID ${id}？请登录该 UID 对应的官方账号；旧订阅不会自动恢复。`,
      confirmText: '去登录恢复',
      cancelText: '取消',
    });
    if (!ok) return;
    await startLogin({ restore_account_id: id, expected_version: version });
  }

  async function startLogin(opts: Record<string, unknown> = {}): Promise<void> {
    if (!isNativeApp.value && !canServerLogin.value) {
      webLoginGuidanceVisible.value = true;
      return;
    }
    const intent = await api<{ ok: boolean; error?: string }>('/api/login/intent', {
      method: 'POST',
      body: JSON.stringify(opts),
    });
    if (!intent.ok) {
      setStatus(intent.error || '无法发起登录', 'err');
      return;
    }
    if (nativeCall('login')) {
      loginState.value = { notice: '正在打开登录页…请在页面内完成登录（含验证码/滑块）。' };
      return;
    }
    loginState.value = { notice: '正在尝试用本机浏览器登录…' };
    const r = await api<{ ok: boolean }>('/api/login/start', { method: 'POST' });
    if (!r.ok) {
      loginState.value = {
        error: '此环境无法新增账号：请在手机 App 内点击本按钮，或在新版电脑客户端登录后提交单个会话到本服务。',
      };
    }
    await refresh();
  }

  // ---- Event actions ----
  async function enroll(tid: string): Promise<void> {
    if (eventActionsUnverified.value) return;
    const aid = accountId.value;
    const epoch = accountEpoch;
    pendingActions.set(tid, 'enroll');
    setStatus('正在报名…', 'info');
    let r: { ok: boolean; message?: string; error?: string };
    try {
      r = await api('/api/enroll', { method: 'POST', body: JSON.stringify({ tournament_id: tid }) });
    } catch (e) {
      r = netErr(e);
    }
    if (aid !== accountId.value || epoch !== accountEpoch) return;
    if (r.ok) confirmEnroll(tid, true);
    pendingActions.delete(tid);
    setStatus(r.ok ? r.message || '报名成功' : `报名未成功：${r.error || '未知原因'}`, r.ok ? 'ok' : 'err');
    try {
      await reloadAll();
    } catch {
      // Preserve action feedback
    }
  }

  async function cancelEnroll(tid: string, name: string, status: string): Promise<void> {
    if (eventActionsUnverified.value) return;
    const aid = accountId.value;
    const epoch = accountEpoch;
    const act = status === '已预约' ? '取消预约' : '取消报名';
    const ok = await overlay.confirm({
      title: act,
      message: `赛事：${name}\n当前状态：${status}\n确认后会立即提交到服务器，名额将释放，可能被他人占用。`,
      confirmText: `确认${act}`,
      cancelText: '返回',
      destructive: true,
    });
    if (!ok) return;
    if (aid !== accountId.value || epoch !== accountEpoch || eventActionsUnverified.value) return;
    pendingActions.set(tid, 'cancel');
    setStatus(`正在${act}…`, 'info');
    let r: { ok: boolean; message?: string; error?: string };
    try {
      r = await api('/api/cancel', { method: 'POST', body: JSON.stringify({ tournament_id: tid }) });
    } catch (e) {
      r = netErr(e);
    }
    if (aid !== accountId.value || epoch !== accountEpoch) return;
    if (r.ok) confirmEnroll(tid, false);
    pendingActions.delete(tid);
    setStatus(r.ok ? r.message || `${act}成功` : `${act}未成功：${r.error || '未知原因'}`, r.ok ? 'ok' : 'err');
    try {
      await reloadAll();
    } catch {
      // Preserve action feedback
    }
  }

  async function subscribe(tid: string): Promise<void> {
    if (eventActionsUnverified.value) return;
    const aid = accountId.value;
    const epoch = accountEpoch;
    if (!aid) return;
    const key = String(tid);
    if (!setSubscriptionBusy(aid, key, true)) return;
    const wasSubscribed = mine.has(key);
    pendingActions.set(key, 'subscribe');
    let r: { ok: boolean; account_id?: string; already?: boolean; error?: string };
    try {
      r = await api('/api/subscribe', { method: 'POST', body: JSON.stringify({ tournament_id: tid }) });
    } catch (e) {
      r = netErr(e);
    } finally {
      setSubscriptionBusy(aid, key, false);
    }
    if (aid !== accountId.value || epoch !== accountEpoch) return;
    const who = r.account_id ? `「${accountLabel(r.account_id)}」` : '';
    if (r.ok) {
      mine.add(key);
      confirmState(key, true);
      setStatus(r.already ? `该赛事已由 ${who} 订阅（未做改动）` : `已用 ${who} 加入自动报名列表`, 'ok');
    } else {
      if (wasSubscribed) mine.add(key);
      else mine.delete(key);
      setStatus(`订阅失败：${r.error || '未知原因'}`, 'err');
    }
    pendingActions.delete(key);
    try {
      await reloadAll();
    } catch {
      // Preserve status
    }
  }

  async function unsub(tid: string): Promise<void> {
    if (eventActionsUnverified.value) return;
    const aid = accountId.value;
    const epoch = accountEpoch;
    if (!aid) return;
    const key = String(tid);
    if (!setSubscriptionBusy(aid, key, true)) return;
    const wasSubscribed = mine.has(key);
    pendingActions.set(key, 'unsub');
    let r: { ok: boolean; error?: string };
    try {
      r = await api<{ ok: boolean; error?: string }>('/api/unsubscribe', {
        method: 'POST',
        body: JSON.stringify({ tournament_id: tid }),
      }).catch(netErr);
      if (r.ok) removeConfirmedSubscription(aid, key);
    } finally {
      setSubscriptionBusy(aid, key, false);
    }
    if (aid !== accountId.value || epoch !== accountEpoch) return;
    if (!r.ok) {
      if (wasSubscribed) mine.add(key);
      else mine.delete(key);
      setStatus(`取消订阅失败：${r.error || '未知原因'}`, 'err');
    } else {
      confirmUnsubscription(key);
      setStatus('已取消订阅', 'ok');
    }
    pendingActions.delete(key);
    try {
      await reloadAll();
    } catch {
      // Preserve status
    }
  }

  // ---- Subscription tab actions ----
  function toggleSubCard(key: string): void {
    if (expandedSubKeys.has(key)) expandedSubKeys.delete(key);
    else expandedSubKeys.add(key);
  }

  function toggleExpandAllSubs(): void {
    const keys = Object.values(subsGrouped.value)
      .flat()
      .map((r) => r.key);
    const anyClosed = keys.some((k) => !expandedSubKeys.has(k));
    for (const k of keys) {
      if (anyClosed) expandedSubKeys.add(k);
      else expandedSubKeys.delete(k);
    }
  }

  async function unsubFromSubsPage(key: string): Promise<void> {
    const sep = key.indexOf('|');
    const acc = key.slice(0, sep);
    const tid = key.slice(sep + 1);
    const epochAtStart = acc === accountId.value ? accountEpoch : null;
    if (subscriptionBusy.has(key) || !latestSubsState.value?.subs_grouped?.[acc]?.some((r) => r.key === key)) {
      return;
    }
    const ok = await overlay.confirm({
      title: '取消订阅',
      message: `账号：${accountLabel(acc)}\n赛事 ID：${tid}\n确认后该账号不再自动报名这场赛事（已产生的报名不受影响）。`,
      confirmText: '确认取消订阅',
      cancelText: '返回',
      destructive: true,
    });
    if (!ok) return;
    if (subscriptionBusy.has(key) || !latestSubsState.value?.subs_grouped?.[acc]?.some((r) => r.key === key)) {
      return;
    }
    if (!setSubscriptionBusy(acc, tid, true)) return;
    let r: { ok: boolean; error?: string };
    try {
      r = await requestJson<{ ok: boolean; error?: string }>(
        '/api/unsubscribe',
        { method: 'POST', body: JSON.stringify({ account_id: acc, tournament_id: tid }) },
        appRoot,
      ).catch(netErr);
      if (r.ok) removeConfirmedSubscription(acc, tid);
    } finally {
      setSubscriptionBusy(acc, tid, false);
    }
    if (!r.ok) {
      setSubsStatus(`取消订阅失败：${r.error || '未知原因'}`, 'err');
      return;
    }
    if (acc === accountId.value && epochAtStart === accountEpoch) {
      confirmUnsubscription(tid);
    }
    setSubsStatus(`已取消订阅（${acc}）`, 'ok');
    await refresh();
  }

  // ---- Batch actions ----
  function tourName(tid: string): string {
    const found = tours.value.find((x) => String(x.tournament_id) === String(tid));
    return found?.name || String(tid);
  }

  async function runBatchAction(mode: 'enroll' | 'cancel'): Promise<void> {
    if (batchRunning.value || !hasBatchSelection.value || eventActionsUnverified.value) return;
    const isCancel = mode === 'cancel';
    const accts = Array.from(pickedAccounts).filter((id) => accountMap.value.has(id));
    const tourIds = Array.from(pickedTours);
    if (!accts.length || !tourIds.length) return;

    const tourNames = new Map(tourIds.map((id) => [id, tourName(id)]));
    const accountNames = new Map(accts.map((id) => [id, accountLabel(id)]));
    const snapshot = accts.flatMap((id) =>
      tourIds.map((tid) => ({
        account_id: id,
        tournament_id: tid,
        accountLabel: accountNames.get(id)!,
        tourName: tourNames.get(tid)!,
      })),
    );
    const count = snapshot.length;
    const details = snapshot.map((p) => `${p.accountLabel} → ${p.tourName}`);

    const accepted = await overlay.confirm({
      title: isCancel ? '批量取消报名' : '批量报名',
      message: `${accts.length} 个账号 × ${tourIds.length} 场赛事 = ${count} 次提交。${isCancel ? '未报名的会自动跳过。' : '已报名的会自动跳过。'}`,
      details,
      confirmText: isCancel ? '确认批量取消' : '确认批量报名',
      cancelText: '取消',
      destructive: isCancel,
    });
    if (!accepted) return;
    if (batchRunning.value || eventActionsUnverified.value) return;

    const aid = accountId.value;
    const epoch = accountEpoch;
    batchRunning.value = true;
    batchAction.value = mode;
    setStatus(isCancel ? `正在批量取消（最多 ${count} 次）…` : `正在批量报名（最多 ${count} 次）…`, 'info');
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const r = await Promise.race([
        api<{ ok?: boolean; code?: string; error?: string; results?: Array<{ account_id: string; tournament_id: string; result: string; reason?: string }> }>(
          isCancel ? '/api/batch_cancel' : '/api/batch_enroll',
          {
            method: 'POST',
            body: JSON.stringify({ account_ids: accts, tournaments: tourIds }),
            signal: controller.signal,
          },
        ).catch(() => null),
        new Promise<null>((resolve) => {
          timeout = setTimeout(() => {
            controller.abort();
            resolve(null);
          }, BATCH_TIMEOUT);
        }),
      ]);

      const received = r?.ok && Array.isArray(r.results) ? r.results : [];
      const requestError = r?.ok === false && typeof r.error === 'string' ? r.error.trim() : '';
      const rejection = Boolean(requestError && ['batch_selection_required', 'batch_limit_exceeded'].includes(r?.code || ''));

      const rows: BatchResultRow[] = snapshot.map((pair) => {
        if (rejection) return { ...pair, result: 'fail', reason: `请求被拒绝：${requestError}` };
        const matches = received.filter(
          (row) => row && String(row.account_id) === pair.account_id && String(row.tournament_id) === pair.tournament_id,
        );
        const row = matches.length === 1 ? matches[0] : null;
        const result: BatchResultRow['result'] =
          row && ['ok', 'skip', 'fail'].includes(row.result) ? (row.result as BatchResultRow['result']) : 'pending';
        const reason =
          result === 'fail'
            ? String(row?.reason || (isCancel ? '取消失败，未提供原因' : '报名失败，未提供原因'))
            : result === 'pending'
              ? requestError || '未取得明确结果'
              : isCancel && result === 'skip' && typeof row?.reason === 'string'
                ? row.reason.trim()
                : '';
        return { ...pair, result, reason };
      });

      overlay.showBatchResult(rows, mode, currentPage.value);

      if (aid === accountId.value && epoch === accountEpoch) {
        const prefix = isCancel ? '批量取消结果' : '批量报名结果';
        setStatus(
          `${prefix}：${overlay.batchResult.value?.summary || ''}`,
          rows.some((row) => row.result === 'fail' || row.result === 'pending') ? 'err' : 'ok',
        );
        const settledTours = new Set(tourIds);
        for (const row of rows) {
          if (row.result === 'fail' || row.result === 'pending') settledTours.delete(row.tournament_id);
          if (row.result === 'ok') {
            if (isCancel) removeConfirmedSubscription(row.account_id, row.tournament_id);
            if (row.account_id === aid) {
              confirmEnroll(row.tournament_id, !isCancel);
              if (isCancel && (mine.has(row.tournament_id) || confirmedSub.has(row.tournament_id))) {
                confirmUnsubscription(row.tournament_id);
              }
            }
          }
        }
        for (const tid of settledTours) pickedTours.delete(tid);
      }
    } finally {
      if (timeout) clearTimeout(timeout);
      batchRunning.value = false;
      batchAction.value = null;
    }

    if (aid === accountId.value && epoch === accountEpoch) {
      try {
        await reloadAll();
      } catch {
        // Keep batch summary visible
      }
    }
  }

  // ---- Settings actions ----
  async function loadNotifyConfig(signal?: AbortSignal): Promise<void> {
    const sequence = ++notifySequence;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), MANUAL_REFRESH_TIMEOUT);
    let r: NotifyConfigResponse | null = null;
    try {
      r = await api<NotifyConfigResponse>('/api/notify/config', { signal: signal || controller.signal });
    } catch {
      r = { ok: false };
    } finally {
      clearTimeout(timeout);
    }
    if (sequence !== notifySequence || signal?.aborted) return;
    if (!r?.ok) {
      notifyLoadError.value = '无法取得最新通知设置，请检查网络后重试。已输入内容保留。';
      return;
    }
    notifyLoadError.value = '';
    notifyConfig.value = r;
    if (!notifyFormDirty.value) populateNotifyFormFromConfig(r);
  }

  async function saveNotifyConfig(): Promise<void> {
    if (notifySaving.value || !notifyConfig.value || notifyLoadError.value) return;
    const version = notifyEditVersion;
    const ch: Record<string, Record<string, string | boolean>> = {};
    const cfgChannels = notifyConfig.value?.channels || {};
    for (const name of ['pushplus', 'email'] as const) {
      const row: Record<string, string | boolean> = {};
      const metaRow = cfgChannels[name] || {};
      for (const [field] of NOTIFY_FIELDS[name]) {
        if (metaRow[`${field}__source`] === 'env' || metaRow[`${field}__editable`] === false) continue;
        const val = notifyFormValues[`${name}.${field}`];
        if (field === 'enabled' || field === 'use_ssl') {
          row[field] = Boolean(val);
        } else if (typeof val === 'string' && val.trim() !== '') {
          row[field] = val.trim();
        }
      }
      ch[name] = row;
    }
    notifySaving.value = true;
    try {
      const r = await api<NotifyConfigResponse>('/api/notify/config', {
        method: 'POST',
        body: JSON.stringify({ channels: ch }),
      });
      setSettingsStatus(
        r.ok ? '通知配置已保存' : settingsMessage(r, '通知配置保存未确认，请检查配置或网络'),
        r.ok ? 'ok' : 'err',
      );
      if (r.ok) {
        notifySequence++;
        notifyConfig.value = r;
        notifyLoadError.value = '';
        userState.value = {
          ...userState.value,
          notify_configured: Boolean(r.channels?.pushplus?.enabled || r.channels?.email?.enabled),
        };
        if (version === notifyEditVersion) {
          notifyFormDirty.value = false;
          populateNotifyFormFromConfig(r);
        }
      }
    } catch {
      setSettingsStatus('网络不可用，通知配置未确认保存，请检查网络。', 'err');
    } finally {
      notifySaving.value = false;
    }
  }

  async function testNotify(): Promise<void> {
    if (notifyTesting.value) return;
    notifyTesting.value = true;
    let r: { ok: boolean; results?: Array<{ channel: string; ok: boolean }> };
    try {
      r = await api('/api/notify/test', { method: 'POST' });
    } catch {
      r = { ok: false };
    }
    notifyTesting.value = false;
    if (r.ok) {
      const detail = (r.results || [])
        .map((x) => `${x.channel === 'email' ? '邮件' : x.channel === 'pushplus' ? 'PushPlus' : '通知'}=${x.ok ? '成功' : '失败'}`)
        .join(' ');
      setSettingsStatus(`测试通知已发送：${detail}`, 'ok');
    } else {
      setSettingsStatus('测试发送失败：请检查通知配置或网络，发送结果待确认', 'err');
    }
  }

  async function saveRemoteSettings(enabled: boolean): Promise<void> {
    if (remoteSettingsBusy.value) return;
    if (!enabled) {
      const ok = await overlay.confirm({
        title: '切回本机执行',
        message: '服务器已有订阅仍会独立运行；若本机存在缓存订阅，系统将拒绝切换以防止双执行。',
        confirmText: '确认切回本机',
        cancelText: '取消',
        destructive: true,
      });
      if (!ok) return;
      if (remoteSettingsBusy.value) return;
    }
    const version = remoteEditVersion;
    const body: Record<string, string | boolean> = { enabled };
    if (enabled) {
      const fields = remoteState.value.fields || {};
      (Object.keys(remoteInputs) as Array<keyof typeof remoteInputs>).forEach((k) => {
        if (fields[k]?.editable === false) return;
        const val = remoteInputs[k].trim();
        if (val) body[k] = val;
      });
    }
    remoteSettingsBusy.value = true;
    try {
      const r = await api<{ ok: boolean; code?: string; fields?: Record<string, unknown> }>('/api/remote/config', {
        method: 'POST',
        body: JSON.stringify(body),
      }).catch((): { ok: boolean; code?: string; fields?: Record<string, unknown> } => ({ ok: false }));
      setSettingsStatus(
        r.ok
          ? enabled
            ? '连接配置已保存，正在核对服务器状态'
            : '已切回本机执行'
          : settingsMessage(r, '连接配置未生效，请检查连接或运行环境'),
        r.ok ? 'ok' : 'err',
      );
      if (r.ok && version === remoteEditVersion) {
        remoteInputs.host = '';
        remoteInputs.user = '';
        remoteInputs.key = '';
        remoteInputs.ssh_port = '';
        remoteInputs.local_port = '';
      }
    } finally {
      remoteSettingsBusy.value = false;
    }
    await refresh();
  }

  async function compareRemoteAccounts(): Promise<void> {
    if (pushAccountsBusy.value) return;
    pushAccountsBusy.value = true;
    try {
      type CompareRes = {
        ok: boolean;
        code?: string;
        fields?: Record<string, unknown>;
        local_total?: number;
        total?: number;
        local_only?: unknown[];
        remote_only?: unknown[];
        conflicts?: unknown[];
      };
      const r = await api<CompareRes>('/api/remote/push_accounts', { method: 'POST' }).catch(
        (): CompareRes => ({ ok: false }),
      );
      if (r.ok) {
        setSettingsStatus(
          `只读比较：本机 ${r.local_total ?? 0} 个，服务器 ${r.total ?? 0} 个；仅本机 ${(r.local_only || []).length} 个，仅服务器 ${(r.remote_only || []).length} 个，身份冲突 ${(r.conflicts || []).length} 个。新增或更新会话请重新登录。`,
          'ok',
        );
      } else {
        setSettingsStatus(settingsMessage(r, '账号比较失败，请检查服务器连接'), 'err');
      }
    } finally {
      pushAccountsBusy.value = false;
    }
    await refresh();
  }

  async function logoutAccount(): Promise<void> {
    const ok = await overlay.confirm({
      title: '退出登录',
      message: '确认退出当前登录账号？退出后需要重新完成访问认证。',
      confirmText: '退出登录',
      cancelText: '取消',
      destructive: true,
    });
    if (!ok) return;
    resetNotifyBannerDismissed();
    webLoginGuidanceVisible.value = false;
    let res: { logout_url?: string } | null = null;
    try {
      res = await api('/api/auth/logout', { method: 'POST' });
    } catch {
      res = null;
    }
    refreshAppShellState();
    if (isNativeApp.value && appVersionCode.value >= 4 && nativeCall('logout')) return;
    const target = res?.logout_url || (userState.value.auth_mode === 'single' ? './' : '/cdn-cgi/access/logout');
    if (typeof location !== 'undefined') location.href = target;
  }

  // ---- Navigation & history ----
  function pageFromUrl(pathname = typeof location !== 'undefined' ? location.pathname : '/'): PageName {
    if (pathname === `${appRoot}settings`) return 'settings';
    return pathname === `${appRoot}subs` ? 'subs' : 'events';
  }

  function navigate(page: PageName, opts: { replace?: boolean } = {}): void {
    const suffix = page === 'events' ? '' : page;
    const nextUrl = `${appRoot}${suffix}`;
    if (page === currentPage.value) {
      if (overlay.accountSheetOpen.value) overlay.requestCloseAccountSheet();
      return;
    }
    try {
      if (opts.replace) history.replaceState(null, '', nextUrl);
      else history.pushState(null, '', nextUrl);
    } catch {
      // Ignore history mutation errors in restricted environments
    }
    showLocation(page);
  }

  function showLocation(explicitPage?: PageName): void {
    const page = explicitPage ?? pageFromUrl();
    overlay.syncWithHistoryState(currentPage.value);
    if (page === currentPage.value && pageVisit.value > 0) {
      refreshAppShellState();
      return;
    }
    discardMovedEventsScroll();
    if (pageVisit.value > 0 && typeof window !== 'undefined') {
      const pending = currentPage.value === 'events' ? pendingEventsScroll?.offset : null;
      scrollPositions[currentPage.value] = pending ?? Math.max(0, window.scrollY);
    }
    if (currentPage.value === 'settings' && page !== 'settings') {
      resetSettingsInputs();
    }
    currentPage.value = page;
    const visit = ++pageVisit.value;
    if (activePullAbort) {
      activePullAbort.abort();
      activePullAbort = null;
    }
    refreshAppShellState();

    if (typeof window !== 'undefined') {
      window.scrollTo(0, scrollPositions[page]);
      if (page === 'events' && pendingEventsScroll) {
        pendingEventsScroll.observed = window.scrollY;
      }
    }

    if (page === 'events') {
      requiredEventStateSequence.value = refreshSequence + 1;
      beginTournamentValidation();
      // Cold start: kick off /api/areas in parallel with /api/state
      if (!areas.value.length && !areasRequest) {
        areasRequest = loadAreas()
          .catch(() => {})
          .finally(() => {
            areasRequest = null;
          });
      }
      if (tours.value.length === 0) tourLoadPhase.value = 'skeleton';
      void refresh().then(() => {
        if (visit !== pageVisit.value) return undefined;
        if (
          !accountId.value &&
          (isOfflineError.value || subsStateError.value === '远端连接繁忙，稍后自动重试')
        ) {
          tournamentQueryError.value = isOfflineError.value
            ? '暂时无法取得最新资料，请检查连接或存储'
            : '远端连接繁忙，请稍后重试';
          tourLoadPhase.value = 'error';
          tourReloadHint.value = '';
          return undefined;
        }
        return queryEvents(undefined, tours.value.length === 0);
      });
    } else {
      void refresh();
      if (page === 'settings') {
        resetSettingsInputs();
        settingsConnectionError.value = '正在读取最新设置状态…';
        settingsConnectionVisible.value = true;
        void loadNotifyConfig();
      }
    }
  }

  async function pullToRefresh(): Promise<string> {
    const visit = pageVisit.value;
    const page = currentPage.value;
    if (activePullAbort) {
      activePullTimedOut = false;
      activePullAbort.abort();
    }
    const controller = new AbortController();
    activePullAbort = controller;
    activePullTimedOut = false;
    const timer = setTimeout(() => {
      activePullTimedOut = true;
      controller.abort();
    }, MANUAL_REFRESH_TIMEOUT);
    let message = '';
    try {
      await refresh({ signal: controller.signal, reloadEventsOnAccountChange: false });
      if (!controller.signal.aborted && visit === pageVisit.value && page === 'events') {
        await queryEvents(controller.signal, tours.value.length === 0);
      }
      if (!controller.signal.aborted && visit === pageVisit.value && page === 'settings') {
        await loadNotifyConfig(controller.signal);
      }
      if (activePullTimedOut) message = '刷新超时，请重试';
    } catch {
      message = activePullTimedOut ? '刷新超时，请重试' : '刷新失败，请重试';
    } finally {
      clearTimeout(timer);
      if (activePullAbort === controller) {
        activePullAbort = null;
        activePullTimedOut = false;
      }
    }
    return message;
  }

  function goToNotifySetup(): void {
    navigate('settings');
  }

  function cancelPendingPull(): void {
    if (activePullAbort) {
      activePullTimedOut = false;
      activePullAbort.abort();
      activePullAbort = null;
    }
  }

  return {
    // Sub-stores
    theme,
    overlay,
    // Env
    appRoot,
    isNativeApp,
    appVersionCode,
    projectRepoUrl,
    refreshAppShellState,
    // Navigation
    currentPage,
    eventTab,
    pageVisit,
    sidebarCollapsed,
    pageFromUrl,
    navigate,
    showLocation,
    goToNotifySetup,
    // Accounts & Select All
    accountId,
    accountRows,
    accountMap,
    activeAccount,
    deletedAccounts,
    pendingCount,
    canServerLogin,
    loginState,
    showWebLoginGuidance,
    connectionError,
    isOfflineError,
    pickedAccounts,
    totalAccountCount,
    selectedAccountCount,
    accountSelectState,
    accountLabel,
    toggleSelectAccount,
    toggleSelectAllAccounts,
    selectAcct,
    refreshProfile,
    forgetAcct,
    restoreAcct,
    startLogin,
    // Tournaments & 2-stage loading
    areas,
    selectedProvince,
    selectedCity,
    currentCities,
    currentArea,
    tours,
    visibleTours,
    openTours,
    mineTours,
    tourLoadPhase,
    tournamentsUnverified,
    requiredEventStateSequence,
    tournamentQueryError,
    tourDetailWarning,
    listCollapsedReason,
    listInfoText,
    myInfoText,
    eventActionsUnverified,
    pickedTours,
    mine,
    pendingActions,
    subscriptionBusy,
    toggleSelectTour,
    clearBatchSelection,
    isMineOrSubscribed,
    getTourActionState,
    loadAreas,
    loadTournaments,
    queryEvents,
    changeProvince,
    changeCity,
    changeArea,
    reloadAll,
    enroll,
    cancelEnroll,
    subscribe,
    unsub,
    // Batch
    batchRunning,
    batchAction,
    hasBatchSelection,
    showBatchBar,
    runBatchAction,
    // Subscriptions
    latestSubsState,
    subsStateError,
    subsGrouped,
    subsSortedAccountIds,
    subsTotalCount,
    subsSummaryText,
    expandedSubKeys,
    toggleSubCard,
    toggleExpandAllSubs,
    unsubFromSubsPage,
    // Settings & auth
    userState,
    remoteState,
    remoteOn,
    showRemoteSection,
    showLogoutButton,
    showNotifyBanner,
    notifyBannerDismissed,
    dismissNotifyBanner,
    resetNotifyBannerDismissed,
    settingsConnectionError,
    settingsConnectionVisible,
    settingsActionStatus,
    remoteSettingsBusy,
    pushAccountsBusy,
    remoteInputs,
    setRemoteInputValue,
    saveRemoteSettings,
    compareRemoteAccounts,
    notifyConfig,
    notifyLoadError,
    notifyFormDirty,
    notifyFormValues,
    notifySaving,
    notifyTesting,
    setNotifyFieldValue,
    loadNotifyConfig,
    saveNotifyConfig,
    testNotify,
    resetSettingsInputs,
    logoutAccount,
    // Status & misc
    actionStatus,
    subsStatus,
    setStatus,
    setSubsStatus,
    setSettingsStatus,
    refresh,
    pullToRefresh,
    cancelPendingPull,
  };
}

export type AppStore = ReturnType<typeof createAppStore>;
