/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>;
  export default component;
}

interface Window {
  __SVE_APP__?: boolean;
  __SVE_VER__?: { name?: string; code?: number };
  configureAppServerSwitch?: () => void;
}
