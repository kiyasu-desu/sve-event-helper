<script setup lang="ts">
import { computed, ref } from 'vue';
import { nativeCall } from '../api/client';
import { NOTIFY_FIELDS, REMOTE_FIELD_LABELS, type AppStore } from '../stores/appStore';
import { ACCENT_PRESETS, type ThemeMode } from '../stores/theme';
import Icon from '../components/Icon.vue';
import SegmentedControl from '../components/SegmentedControl.vue';

const props = defineProps<{ store: AppStore }>();

const notifyOpen = ref(false);

const themeOptions = computed(() => [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
]);

const remoteFieldsStatus = computed(() => {
  const fields = props.store.remoteState.value.fields || {};
  return Object.entries(REMOTE_FIELD_LABELS)
    .map(([key, label]) => {
      const st = fields[key] || {};
      return `${label}：${st.configured ? '已配置' : '未配置'}${st.source === 'env' ? '（环境变量，只读）' : ''}`;
    })
    .join(' · ');
});

const notifySummary = computed(() => {
  const ch = props.store.notifyConfig.value?.channels || {};
  return ['pushplus', 'email']
    .map((name) => `${name === 'pushplus' ? 'PushPlus' : '邮件'}：${ch[name]?.enabled ? '已启用' : '未启用'}`)
    .join(' · ');
});

const fieldHints: Record<string, string> = {
  token: '请输入通知密钥',
  authcode: '请输入邮件授权码',
  smtp_host: '请输入 SMTP 服务器',
  smtp_port: '请输入端口',
  username: '请输入邮件账号',
  from_addr: '请输入发件人',
  to_addrs: '请输入收件人',
};

function isFieldDisabled(channel: 'pushplus' | 'email', field: string): boolean {
  const row = props.store.notifyConfig.value?.channels?.[channel] || {};
  return row[`${field}__source`] === 'env' || row[`${field}__editable`] === false;
}

function fieldMetaText(channel: 'pushplus' | 'email', field: string): string {
  const row = props.store.notifyConfig.value?.channels?.[channel] || {};
  const fromEnv = row[`${field}__source`] === 'env';
  if (field === 'enabled' || field === 'use_ssl') {
    return fromEnv ? '（环境变量，只读）' : '（可编辑）';
  }
  const setLabel = row[`${field}__set`] ? '已配置' : '未配置';
  return `（${setLabel}，${fromEnv ? '环境变量，只读' : '可编辑'}）`;
}

function onNotifyToggle(e: Event): void {
  const open = (e.target as HTMLDetailsElement).open;
  notifyOpen.value = open;
  if (open && !props.store.notifyConfig.value) {
    void props.store.loadNotifyConfig();
  }
}

function remoteInputKey(key: string): 'host' | 'user' | 'key' | 'ssh_port' | 'local_port' {
  return key as 'host' | 'user' | 'key' | 'ssh_port' | 'local_port';
}
</script>

<template>
  <section id="settingsPage" class="settings-page">
    <div v-if="store.settingsConnectionVisible.value" id="settingsConnectionStatus" class="fl-banner fl-banner-info" role="status">
      {{ store.settingsConnectionError.value }}
    </div>

    <div
      v-if="store.settingsActionStatus.value"
      id="settingsActionStatus"
      class="fl-banner"
      :class="`fl-banner-${store.settingsActionStatus.value.kind}`"
      role="status"
    >
      {{ store.settingsActionStatus.value.message }}
    </div>

    <!-- 1. 外观与主题 -->
    <div class="bento-card settings-group">
      <h2 class="bento-section-title">
        <Icon name="palette" :size="16" />
        <span>外观与主题</span>
      </h2>

      <div class="settings-item">
        <div class="settings-label">
          明暗模式
          <span class="dim" style="font-weight: 500; margin-left: 6px">
            当前系统：{{ store.theme.osDark.value ? '深色' : '浅色' }}
          </span>
        </div>
        <SegmentedControl
          :model-value="store.theme.mode.value"
          :options="themeOptions"
          aria-label="明暗模式"
          @update:model-value="store.theme.setMode($event as ThemeMode)"
        />
      </div>

      <div class="settings-item">
        <div class="settings-label">主题强调色</div>
        <div class="accent-row" role="radiogroup" aria-label="主题强调色">
          <button
            v-for="preset in ACCENT_PRESETS"
            :key="preset.id"
            type="button"
            class="accent-chip pressable"
            :class="{ active: store.theme.accent.value === preset.id }"
            :aria-checked="store.theme.accent.value === preset.id"
            role="radio"
            @click="store.theme.setAccent(preset.id)"
          >
            <span class="accent-swatch" :style="{ background: preset.swatch, color: preset.id === 'amber' ? '#1b1102' : '#ffffff' }" aria-hidden="true">
              <Icon v-if="store.theme.accent.value === preset.id" name="check" :size="12" />
            </span>
            <span>{{ preset.label }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- 2. 客户端服务器地址 (Android App only) -->
    <div v-if="store.isNativeApp.value" id="appServerSection" class="bento-card settings-group">
      <h2 class="bento-section-title">
        <Icon name="server" :size="16" />
        <span>客户端服务器地址</span>
      </h2>
      <p class="muted" style="margin: 0">仅用于当前 Android 客户端连接的服务端地址。</p>
      <button id="btnAppServer" type="button" class="btn btn-soft pressable" @click="nativeCall('server')">
        更换服务器地址
      </button>
    </div>

    <!-- 3. 自动报名执行位置 (Admin only) -->
    <div v-if="store.showRemoteSection.value" id="remoteSection" class="bento-card settings-group">
      <h2 class="bento-section-title">
        <Icon name="server" :size="16" />
        <span>自动报名执行位置</span>
      </h2>

      <div id="remoteBox" class="fl-banner fl-banner-info">
        执行位置：<b>{{ store.remoteOn.value ? '服务器' : '本机' }}</b>
        <template v-if="store.remoteOn.value">
          · {{ store.remoteState.value.agent_ok === true ? '服务器代理在线' : '连接状态待确认' }}
        </template>
        <template v-else> · 本机调度器执行</template>
      </div>

      <details class="bento-block settings-details">
        <summary class="details-summary">服务器连接设置</summary>
        <div class="details-body">
          <div v-for="(label, key) in REMOTE_FIELD_LABELS" :key="key" class="field-group">
            <label :for="`rm_${key}`" class="muted">{{ label }}</label>
            <input
              :id="`rm_${key}`"
              :type="key === 'key' ? 'password' : key === 'ssh_port' || key === 'local_port' ? 'number' : 'text'"
              class="fl-input"
              :value="store.remoteInputs[remoteInputKey(key)]"
              :disabled="store.remoteState.value.fields?.[key]?.editable === false"
              :min="key === 'ssh_port' || key === 'local_port' ? 1 : undefined"
              :max="key === 'ssh_port' || key === 'local_port' ? 65535 : undefined"
              :placeholder="key === 'key' ? '留空保留；未配置时使用系统身份' : `请输入${label}`"
              autocomplete="off"
              @input="store.setRemoteInputValue(remoteInputKey(key), ($event.target as HTMLInputElement).value)"
            />
          </div>

          <p class="dim" style="margin: 0">文本和端口留空保留原配置；首次配置默认 SSH 端口 22、转发端口 8901。</p>
          <div id="remoteFieldsStatus" class="dim" role="status">{{ remoteFieldsStatus }}</div>

          <div class="btn-row">
            <button
              id="btnRemoteOn"
              type="button"
              class="btn btn-primary pressable"
              :disabled="store.remoteSettingsBusy.value"
              @click="store.saveRemoteSettings(true)"
            >
              启用远端执行
            </button>
            <button
              id="btnRemoteOff"
              type="button"
              class="btn pressable"
              :disabled="store.remoteSettingsBusy.value"
              @click="store.saveRemoteSettings(false)"
            >
              切回本机执行
            </button>
          </div>

          <div class="btn-row">
            <button
              id="btnPushAccounts"
              type="button"
              class="btn btn-soft pressable"
              :disabled="store.pushAccountsBusy.value"
              @click="store.compareRemoteAccounts()"
            >
              {{ store.pushAccountsBusy.value ? '比较中…' : '比较两端账号' }}
            </button>
            <span class="dim">不覆盖或删除服务器账号；新增/更新会话请重新登录。</span>
          </div>
        </div>
      </details>
    </div>

    <!-- 4. 通知设置 -->
    <div class="bento-card settings-group">
      <h2 class="bento-section-title">
        <Icon name="bell" :size="16" />
        <span>通知设置</span>
      </h2>

      <div id="notifyBox" role="status">
        <div v-if="store.notifyLoadError.value" class="fl-banner fl-banner-err">
        {{ store.notifyLoadError.value }}
      </div>
        <div v-else-if="store.notifyConfig.value" class="fl-banner fl-banner-info">
          {{ notifySummary }}
        </div>
        <div v-else class="fl-banner fl-banner-info">正在读取通知设置…</div>
      </div>

      <details id="notifyDetails" class="bento-block settings-details" :open="notifyOpen" @toggle="onNotifyToggle">
        <summary class="details-summary">编辑通知渠道</summary>
        <div id="notifyForm" class="details-body">
          <div
            v-for="chName in (['pushplus', 'email'] as const)"
            :key="chName"
            class="bento-card notify-channel-card"
          >
            <h3 class="notify-channel-title">
              {{ chName === 'pushplus' ? 'PushPlus（微信推送）' : '邮件（SMTP）' }}
            </h3>
            <div v-for="[field, label] in NOTIFY_FIELDS[chName]" :key="field" class="field-group">
              <label v-if="field === 'enabled' || field === 'use_ssl'" class="check-row">
                <input
                  type="checkbox"
                  class="fl-check"
                  :checked="Boolean(store.notifyFormValues[`${chName}.${field}`])"
                  :disabled="!store.notifyConfig.value || Boolean(store.notifyLoadError.value) || isFieldDisabled(chName, field)"
                  @change="store.setNotifyFieldValue(chName, field, ($event.target as HTMLInputElement).checked)"
                />
                <span class="muted">{{ label }}{{ fieldMetaText(chName, field) }}</span>
              </label>
              <template v-else>
                <label :for="`nf_${chName}_${field}`" class="muted">
                  {{ label }}{{ fieldMetaText(chName, field) }}
                </label>
                <input
                  :id="`nf_${chName}_${field}`"
                  :type="field === 'token' || field === 'authcode' ? 'password' : field === 'smtp_port' ? 'number' : 'text'"
                  class="fl-input"
                  :value="String(store.notifyFormValues[`${chName}.${field}`] ?? '')"
                  :placeholder="fieldHints[field]"
                  :disabled="!store.notifyConfig.value || Boolean(store.notifyLoadError.value) || isFieldDisabled(chName, field)"
                  :min="field === 'smtp_port' ? 1 : undefined"
                  :max="field === 'smtp_port' ? 65535 : undefined"
                  autocomplete="off"
                  @input="store.setNotifyFieldValue(chName, field, ($event.target as HTMLInputElement).value)"
                />
              </template>
            </div>
          </div>

          <div class="btn-row">
            <button
              id="btnNotifySave"
              type="button"
              class="btn btn-primary pressable"
              :disabled="store.notifySaving.value || !store.notifyConfig.value || Boolean(store.notifyLoadError.value)"
              @click="store.saveNotifyConfig()"
            >
              {{ store.notifySaving.value ? '保存中…' : '保存' }}
            </button>
            <button
              id="btnNotifyTest"
              type="button"
              class="btn btn-soft pressable"
              :disabled="store.notifyTesting.value"
              @click="store.testNotify()"
            >
              {{ store.notifyTesting.value ? '发送中…' : '发送测试通知' }}
            </button>
          </div>

          <p class="dim" style="margin: 0">
            文本、密钥和端口<b>留空表示不修改</b>，成功保存后输入清空。环境变量字段只读；SMTP 首次未填写端口时默认 465。
          </p>
        </div>
      </details>
    </div>

    <!-- 5. 应用与账号 -->
    <div class="bento-card settings-group">
      <h2 class="bento-section-title">
        <Icon name="shield" :size="16" />
        <span>应用与账号</span>
      </h2>

      <a
        v-if="store.projectRepoUrl.value"
        class="list-row pressable"
        :href="store.projectRepoUrl.value"
        target="_self"
        rel="noreferrer"
      >
        <span class="list-row-left">
          <Icon name="github" :size="19" />
          <span>项目 GitHub 仓库</span>
        </span>
        <Icon name="chevron-right" :size="17" />
      </a>

      <button
        v-if="store.showLogoutButton.value"
        id="btnLogout"
        type="button"
        class="list-row list-row-danger pressable"
        @click="store.logoutAccount()"
      >
        <span class="list-row-left">
          <Icon name="logout" :size="18" />
          <span>退出登录</span>
        </span>
        <Icon name="chevron-right" :size="17" />
      </button>
    </div>
  </section>
</template>

<style scoped>
.settings-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-width: 780px;
  margin: 0 auto;
}

.settings-group {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.settings-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.settings-label {
  font-size: 13.5px;
  font-weight: 600;
}

.accent-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.accent-chip {
  appearance: none;
  border: 1px solid var(--line-strong);
  background: var(--surface-block);
  color: var(--fg);
  padding: 7px 11px 7px 8px;
  border-radius: var(--radius-full);
  font: 600 12.5px/1.2 var(--font-sans);
  display: inline-flex;
  align-items: center;
  gap: 7px;
  cursor: pointer;
}

.accent-chip.active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent-text);
}

.accent-swatch {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #ffffff;
}

.settings-details {
  padding: 12px 14px;
}

.details-summary {
  cursor: pointer;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--fg);
}

.details-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 12px;
}

.notify-channel-card {
  padding: 14px;
  box-shadow: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.notify-channel-title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
}

.field-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.check-row {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  min-height: 36px;
}

.btn-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.list-row {
  width: 100%;
  appearance: none;
  border: 0;
  background: var(--surface-block);
  color: var(--fg);
  border-radius: var(--radius-block);
  padding: 13px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font: 600 14px/1.2 var(--font-sans);
  text-decoration: none;
  cursor: pointer;
}

.list-row:hover {
  background: var(--surface-inset);
}

.list-row-left {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.list-row-danger {
  color: var(--err);
  background: var(--err-fill);
}

.list-row-danger:hover {
  background: color-mix(in oklab, var(--err-solid) 22%, transparent);
}
</style>
