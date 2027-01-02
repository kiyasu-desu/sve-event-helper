<script setup lang="ts">
defineProps<{ count?: number }>();
</script>

<template>
  <div class="cards-stack" aria-busy="true" aria-label="正在加载赛事">
    <div v-for="i in count || 4" :key="i" class="bento-card skeleton-card">
      <div class="skel-row">
        <div class="shimmer skel-check" />
        <div class="skel-body">
          <div class="shimmer skel-title" />
          <div class="shimmer skel-line" />
          <div class="shimmer skel-line short" />
          <div class="shimmer skel-bar" />
        </div>
        <div class="shimmer skel-btn" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.skeleton-card {
  padding: 16px;
}

.skel-row {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr) 84px;
  gap: 12px;
  align-items: start;
}

.skel-check {
  width: 20px;
  height: 20px;
  border-radius: 6px;
}

.skel-body {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.skel-title {
  height: 16px;
  width: 72%;
  border-radius: 8px;
}

.skel-line {
  height: 12px;
  width: 90%;
  border-radius: 6px;
}

.skel-line.short {
  width: 56%;
}

.skel-bar {
  height: 6px;
  width: 100%;
  border-radius: var(--radius-full);
}

.skel-btn {
  width: 84px;
  height: 36px;
  border-radius: 12px;
}
</style>
