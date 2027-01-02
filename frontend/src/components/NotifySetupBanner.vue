<script setup lang="ts">
import Icon from './Icon.vue';

defineProps<{
  visible: boolean;
}>();

const emit = defineEmits<{
  (e: 'setup'): void;
  (e: 'dismiss'): void;
}>();
</script>

<template>
  <Transition name="collapse">
    <div v-if="visible" id="notifySetupBanner" class="notify-banner" role="status">
      <div class="notify-banner-text">
        <Icon name="bell" :size="16" />
        <span>尚未配置消息接收，自动报名成功将无法推送通知。</span>
      </div>
      <div class="notify-banner-actions">
        <button id="btnGoNotifySetup" type="button" class="btn btn-primary btn-sm pressable" @click="emit('setup')">
          去配置
        </button>
        <button
          id="btnDismissNotifyBanner"
          type="button"
          class="btn btn-ghost btn-sm pressable"
          aria-label="关闭通知提示"
          @click="emit('dismiss')"
        >
          关闭
        </button>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.notify-banner {
  margin: 0 max(12px, env(safe-area-inset-right, 0px)) 4px max(12px, env(safe-area-inset-left, 0px));
  padding: 10px 12px 10px 14px;
  border-radius: var(--radius-block);
  background: var(--info-fill);
  color: var(--info);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

@media (min-width: 960px) {
  .notify-banner {
    margin: 0 28px 4px;
  }
}

.notify-banner-text {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 500;
  min-width: 0;
}

.notify-banner-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
</style>
