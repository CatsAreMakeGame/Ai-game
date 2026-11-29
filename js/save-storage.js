(() => {
  'use strict';

  const key = 'alien-shooter.profile.v1';
  const backupKey = key + '.backup';
  const storeName = 'profiles';

  function openDatabase() {
    return new Promise(resolve => {
      let finished = false;
      const complete = database => {
        if (finished) {
          database?.close();
          return;
        }
        finished = true;
        clearTimeout(timeout);
        resolve(database);
      };
      const timeout = setTimeout(() => complete(null), 1500);
      try {
        const request = window.indexedDB.open('alien-shooter-saves', 1);
        request.onupgradeneeded = () => request.result.createObjectStore(storeName);
        request.onsuccess = () => complete(request.result);
        request.onerror = request.onblocked = () => complete(null);
      } catch {
        complete(null);
      }
    });
  }

  function validSave(data) {
    try {
      const profile = JSON.parse(data);
      return Array.isArray(profile?.unlocked) ? { data, timestamp: profile.saveTimestamp ?? 0 } : null;
    } catch {
      return null;
    }
  }

  window.AG.openSaveStorage = async function () {
    let local;
    try { local = window.localStorage; } catch {}

    const readLocal = name => {
      try { return local?.getItem(name) ?? null; } catch { return null; }
    };
    const writeLocal = (name, value) => {
      try { local?.setItem(name, value); } catch {}
    };

    const database = await openDatabase();
    database?.addEventListener('versionchange', () => database.close());
    let stored;
    if (database) {
      stored = await new Promise(resolve => {
        try {
          const request = database.transaction(storeName).objectStore(storeName).get(key);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => resolve(null);
        } catch { resolve(null); }
      });
    }

    const localSaves = [readLocal(key), readLocal(backupKey)];
    const latest = [...localSaves, stored].map(validSave).filter(Boolean)
      .sort((a, b) => b.timestamp - a.timestamp)[0];
    let saved = latest?.data ?? null;
    let timestamp = latest?.timestamp ?? 0;

    function writeBackup(data, timestamp) {
      try {
        const store = database?.transaction(storeName, 'readwrite').objectStore(storeName);
        if (!store) return;
        const request = store.get(key);
        request.onsuccess = () => {
          if ((validSave(request.result)?.timestamp ?? 0) <= timestamp) store.put(data, key);
        };
      } catch {}
    }

    if (saved) {
      if (localSaves[0] !== saved) writeLocal(key, saved);
      if (localSaves[1] !== saved) writeLocal(backupKey, saved);
      if (stored !== saved) writeBackup(saved, timestamp);
    }

    return {
      getItem(name) {
        return name === key || name === backupKey ? saved : readLocal(name);
      },
      setItem(name, value) {
        if (name === key) {
          timestamp = Math.max(Date.now(), timestamp + 1);
          saved = JSON.stringify({ ...JSON.parse(value), saveTimestamp: timestamp });
          writeLocal(key, saved);
          writeBackup(saved, timestamp);
        } else writeLocal(name, name === backupKey ? saved : value);
      }
    };
  };
})();
