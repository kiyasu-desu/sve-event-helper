export type PageName = 'events' | 'subs' | 'settings';
export type EventTab = 'open' | 'mine';
export type TourGroup = 'open' | 'bookable' | 'mine' | 'full' | 'checkin' | 'running' | 'ended' | 'cancelled' | 'other';
export type TourLoadPhase = 'idle' | 'skeleton' | 'stage1' | 'refreshing' | 'ready' | 'error';
export type AccountSelectState = 'none' | 'partial' | 'all';

export interface AccountRow {
  account_id: string;
  uid?: number | string;
  name?: string;
  nickname?: string;
  label?: string;
  version: number;
  active?: boolean;
  profile_updated_at?: number;
  profile_next_refresh_at?: number;
  profile_refreshing?: boolean;
  profile_error?: string;
}

export interface DeletedAccountRow {
  account_id: string;
  version: number;
  label: string;
}

export interface TournamentItem {
  tournament_id: string;
  name?: string;
  status?: string;
  group: TourGroup;
  cls?: string;
  cls_label?: string;
  type?: string;
  org_name?: string;
  rule_name?: string;
  fee?: number | string | null;
  location_area?: string;
  location_detail?: string;
  signup_time?: string;
  start_time?: string;
  checkin_time?: string;
  player_num?: number | null;
  max_player_number?: number | null;
  window_kind?: string;
  window?: string;
  is_open?: boolean | null;
  opens_at?: string;
  signup_start_time?: string;
  signup_end_time?: string;
  makeup?: boolean;
}

export interface SubscriptionItem {
  key: string;
  account_id: string;
  account?: string;
  uid?: number | string;
  tournament_id: string;
  name?: string;
  status?: string;
  player_num?: number | null;
  max?: number | null;
  window?: string;
  completed?: boolean;
  running?: boolean;
  attempts?: number;
  orphan?: boolean;
  logs?: string[];
}

export interface LoginState {
  running?: boolean;
  ok?: boolean;
  error?: string;
  notice?: string;
  message?: string;
}

export interface RemoteFieldState {
  configured?: boolean;
  source?: string;
  editable?: boolean;
}

export interface RemoteConfigView {
  enabled?: boolean;
  agent_ok?: boolean;
  restricted?: boolean;
  fields?: Record<string, RemoteFieldState>;
}

export interface UserState {
  role?: 'admin' | 'user' | string;
  notify_configured?: boolean;
  auth_mode?: 'single' | 'cloudflare' | string;
}

export interface ApiStateResponse {
  ok: boolean;
  code?: string;
  error?: string;
  active_account_id?: string | null;
  accounts?: AccountRow[];
  deleted_accounts?: DeletedAccountRow[];
  pending_count?: number;
  subs_grouped?: Record<string, SubscriptionItem[]>;
  sub_count?: number;
  mine?: Array<string | number>;
  can_login?: boolean;
  login?: LoginState;
  remote?: RemoteConfigView;
  user?: UserState;
}

export interface ProvinceArea {
  name: string;
  cities: string[];
}

export interface NotifyChannelConfig {
  enabled?: boolean;
  use_ssl?: boolean;
  [key: string]: unknown;
}

export interface NotifyConfigResponse {
  ok: boolean;
  code?: string;
  error?: string;
  fields?: Record<string, string>;
  channels?: {
    pushplus?: NotifyChannelConfig;
    email?: NotifyChannelConfig;
    [key: string]: NotifyChannelConfig | undefined;
  };
}

export interface BatchResultRow {
  account_id: string;
  tournament_id: string;
  accountLabel: string;
  tourName: string;
  result: 'ok' | 'skip' | 'fail' | 'pending';
  reason: string;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  details?: string[];
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
}
