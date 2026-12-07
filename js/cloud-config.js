(() => {
  'use strict';

  const GATE_KEY = 'alien-shooter.update-gate';
  const GATE_CODE = 'ADMIN99';
  let gateUnlockedMem = false;

  try {
    const params = new URLSearchParams(location.search);
    if (params.get('code') === GATE_CODE) {
      gateUnlockedMem = true;
      try { localStorage.setItem(GATE_KEY, '1'); } catch {}
      params.delete('code');
      const query = params.toString();
      history.replaceState(null, '', location.pathname + (query ? '?' + query : '') + location.hash);
    }
  } catch {}

  // Flip UPDATE_GATE_ENABLED to false when ready to remove the ADMIN99 gate publicly.
  window.AG.UPDATE_GATE_ENABLED = true;
  window.AG.UPDATE_ACCESS_CODE = GATE_CODE;
  window.AG.updateUnlocked = () => {
    if (!window.AG.UPDATE_GATE_ENABLED) return true;
    if (gateUnlockedMem) return true;
    try { return localStorage.getItem(GATE_KEY) === '1'; } catch { return false; }
  };
  window.AG.unlockUpdateGate = code => {
    if (String(code ?? '').trim() !== GATE_CODE) return false;
    gateUnlockedMem = true;
    try { localStorage.setItem(GATE_KEY, '1'); } catch {}
    return true;
  };
  window.AG.lockUpdateGate = () => {
    gateUnlockedMem = false;
    try { localStorage.removeItem(GATE_KEY); } catch {}
  };

  // Paste your Firebase Web App config from Firebase Console -> Project settings -> Your apps
  // to enable username/password accounts and cross-browser Firestore cloud saves.
  window.AG.FIREBASE_CONFIG = {
    apiKey: '',
    authDomain: '',
    projectId: '',
    storageBucket: '',
    messagingSenderId: '',
    appId: ''
  };

  window.AG.firebaseConfigured = () => {
    const c = window.AG.FIREBASE_CONFIG;
    return Boolean(c && c.apiKey && c.authDomain && c.projectId);
  };

  window.AG.browserStoreFallback = () =>
    !window.AG.firebaseConfigured() && !window.AG.CLOUD_API_BASE && Boolean(window.AG.UPDATE_GATE_ENABLED);

  window.AG.cloudConfigured = () =>
    window.AG.firebaseConfigured() || Boolean(window.AG.CLOUD_API_BASE) || window.AG.browserStoreFallback();

  window.AG.cloudProviderKind = () =>
    window.AG.firebaseConfigured() ? 'firebase' :
      window.AG.CLOUD_API_BASE ? 'http' :
        window.AG.browserStoreFallback() ? 'browser-test' : 'none';
})();
