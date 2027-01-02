<script setup lang="ts">
defineProps<{
  name:
    | 'events'
    | 'subs'
    | 'settings'
    | 'users'
    | 'check'
    | 'chevron-right'
    | 'chevron-down'
    | 'refresh'
    | 'plus'
    | 'trash'
    | 'arrow-up'
    | 'github'
    | 'logout'
    | 'sun'
    | 'moon'
    | 'monitor'
    | 'sidebar'
    | 'close'
    | 'server'
    | 'bell'
    | 'palette'
    | 'map-pin'
    | 'clock'
    | 'shield'
    | 'info';
  size?: number;
}>();
</script>

<template>
  <svg
    :width="size || 18"
    :height="size || 18"
    viewBox="0 0 24 24"
    fill="none"
    :stroke="name === 'github' ? 'none' : 'currentColor'"
    :fill-rule="name === 'github' ? 'evenodd' : undefined"
    stroke-width="1.9"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <template v-if="name === 'events'">
      <rect x="3" y="4.5" width="18" height="16.5" rx="4" />
      <path d="M8 2.5v4M16 2.5v4M3 10h18" />
    </template>
    <template v-else-if="name === 'subs'">
      <path d="M13 2.5 4.5 13.5h6.2L9.8 21.5l9.7-11.5h-6.4L13 2.5Z" />
    </template>
    <template v-else-if="name === 'settings'">
      <circle cx="12" cy="12" r="3.2" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 .92-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51.92H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </template>
    <template v-else-if="name === 'users'">
      <path d="M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="3.5" />
      <path d="M22 20v-2a3.5 3.5 0 0 0-2.6-3.38M16.5 3.6a3.5 3.5 0 0 1 0 6.8" />
    </template>
    <template v-else-if="name === 'check'">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </template>
    <template v-else-if="name === 'chevron-right'">
      <path d="m9 6 6 6-6 6" />
    </template>
    <template v-else-if="name === 'chevron-down'">
      <path d="m6 9 6 6 6-6" />
    </template>
    <template v-else-if="name === 'refresh'">
      <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8" />
      <path d="M21 3v5h-5" />
    </template>
    <template v-else-if="name === 'plus'">
      <path d="M12 5v14M5 12h14" />
    </template>
    <template v-else-if="name === 'trash'">
      <path d="M3 6h18M8 6V4h8v2M6 6l1 14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-14" />
    </template>
    <template v-else-if="name === 'arrow-up'">
      <path d="M12 19V5M5 12l7-7 7 7" />
    </template>
    <template v-else-if="name === 'github'">
      <path
        fill="currentColor"
        d="M 12 2 C 6.47 2 2 6.47 2 12 c 0 4.42 2.86 8.17 6.84 9.49 0.5 0.09 0.68 -0.22 0.68 -0.48 0 -0.24 -0.01 -0.87 -0.01 -1.71 -2.78 0.6 -3.37 -1.34 -3.37 -1.34 -0.45 -1.15 -1.11 -1.46 -1.11 -1.46 -0.91 -0.62 0.07 -0.61 0.07 -0.61 1 0.07 1.53 1.03 1.53 1.03 0.9 1.52 2.34 1.08 2.91 0.83 0.09 -0.65 0.35 -1.09 0.63 -1.34 -2.22 -0.25 -4.56 -1.11 -4.56 -4.95 0 -1.09 0.39 -1.98 1.03 -2.68 -0.1 -0.25 -0.45 -1.27 0.1 -2.65 0 0 0.84 -0.27 2.75 1.02 A 9.56 9.56 0 0 1 12 6.84 c 0.85 0 1.7 0.11 2.5 0.33 1.91 -1.29 2.75 -1.02 2.75 -1.02 0.55 1.38 0.2 2.4 0.1 2.65 0.64 0.7 1.03 1.59 1.03 2.68 0 3.85 -2.34 4.7 -4.57 4.94 0.36 0.31 0.68 0.92 0.68 1.85 0 1.34 -0.01 2.42 -0.01 2.75 0 0.27 0.18 0.58 0.69 0.48 A 10 10 0 0 0 22 12 c 0 -5.53 -4.47 -10 -10 -10 Z"
      />
    </template>
    <template v-else-if="name === 'logout'">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5M21 12H9" />
    </template>
    <template v-else-if="name === 'sun'">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </template>
    <template v-else-if="name === 'moon'">
      <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z" />
    </template>
    <template v-else-if="name === 'monitor'">
      <rect x="2" y="3.5" width="20" height="13.5" rx="2.5" />
      <path d="M8 21h8M12 17v4" />
    </template>
    <template v-else-if="name === 'sidebar'">
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M9 4v16" />
    </template>
    <template v-else-if="name === 'close'">
      <path d="m6 6 12 12M18 6 6 18" />
    </template>
    <template v-else-if="name === 'server'">
      <rect x="3" y="4" width="18" height="7" rx="2.5" />
      <rect x="3" y="13" width="18" height="7" rx="2.5" />
      <circle cx="7.5" cy="7.5" r="1" />
      <circle cx="7.5" cy="16.5" r="1" />
    </template>
    <template v-else-if="name === 'bell'">
      <path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
      <path d="M13.73 20a2 2 0 0 1-3.46 0" />
    </template>
    <template v-else-if="name === 'palette'">
      <path d="M12 3a9 9 0 0 0 0 18h1.2a2 2 0 0 0 1.4-3.4 2 2 0 0 1 1.4-3.4H18a3 3 0 0 0 3-3A8.2 8.2 0 0 0 12 3Z" />
      <circle cx="7.5" cy="10.5" r="1" />
      <circle cx="10.5" cy="7.5" r="1" />
      <circle cx="14.5" cy="7.5" r="1" />
    </template>
    <template v-else-if="name === 'map-pin'">
      <path d="M20 10c0 6-8 11.5-8 11.5S4 16 4 10a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="2.7" />
    </template>
    <template v-else-if="name === 'clock'">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </template>
    <template v-else-if="name === 'shield'">
      <path d="M12 3 4 6.5v5.5c0 4.9 3.4 8.6 8 10 4.6-1.4 8-5.1 8-10V6.5L12 3Z" />
    </template>
    <template v-else-if="name === 'info'">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </template>
  </svg>
</template>
