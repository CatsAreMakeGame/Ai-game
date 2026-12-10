(async () => {
  'use strict';
  const grantKey = 'alien-shooter.update-preview';
  const requiredGrant = 'ui-polish-1';
  const status = document.getElementById('game-loading-status');
  const progress = document.getElementById('game-loading-progress');
  const back = document.getElementById('preview-public-link');
  let authorized = false;
  try {
    authorized = sessionStorage.getItem(grantKey) === requiredGrant;
  } catch {}

  if (!authorized) {
    status.textContent = 'Enter the update access code under Settings → Admin Panel in the public game.';
    progress.hidden = true;
    back.hidden = false;
    return;
  }

  document.querySelectorAll('[data-exit-preview]').forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      try { sessionStorage.removeItem(grantKey); } catch {}
      location.replace(link.href);
    });
  });

  try {
    for (const entry of document.querySelectorAll('script[data-preview-source]')) {
      const source = entry.dataset.previewSource;
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = source;
        script.onload = resolve;
        script.onerror = reject;
        document.head.append(script);
      });
      if (source.startsWith('preview/js/data.js?')) {
        // Preview accounts and saves are independent of the public game.
        Object.assign(window.AG, {
          updatePreview: true,
          updateUnlocked: () => true,
          cloudConfigured: () => false,
          cloudProviderKind: () => 'none'
        });
      }
    }
  } catch {
    status.textContent = 'The update preview could not load.';
    progress.hidden = true;
    back.hidden = false;
  }
})();
