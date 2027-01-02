import { createApp } from 'vue';
import './styles/tokens.css';
import './styles/motion.css';
import './styles/layout.css';
import App from './App.vue';
import { createAppStore } from './stores/appStore';

const store = createAppStore();

// Installed Android APKs inject window.__SVE_APP__ / __SVE_VER__ and invoke this
// global hook inside MainActivity.onPageFinished().
window.configureAppServerSwitch = () => {
  store.refreshAppShellState();
};

createApp(App, { store }).mount('#app');
