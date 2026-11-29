(() => {
  'use strict';

  const key = 'alien-shooter.profile.v1';
  const backupKey = key + '.backup';
  const recoveryKey = key + '.before-import';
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
      if (!Array.isArray(profile?.unlocked) || !profile.unlocked.length) return null;
      const timestamp = Number.isSafeInteger(profile.saveTimestamp) && profile.saveTimestamp >= 0 ? profile.saveTimestamp : 0;
      return { data, timestamp };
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
      try {
        if (!local) return false;
        local.setItem(name, value);
        return true;
      } catch { return false; }
    };

    const database = await openDatabase();
    database?.addEventListener('versionchange', () => database.close());
    let stored;
    if (database) {
      stored = await limitWait(new Promise(resolve => {
        try {
          const request = database.transaction(storeName).objectStore(storeName).get(key);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => resolve(null);
        } catch { resolve(null); }
      }));
    }

    const localSaves = [readLocal(key), readLocal(backupKey)];
    const latest = [...localSaves, stored].map(validSave).filter(Boolean)
      .sort((a, b) => b.timestamp - a.timestamp)[0];
    let saved = latest?.data ?? null;
    let timestamp = latest?.timestamp ?? 0;

    let queued = null;
    let writing = null;

    function writeDatabase(name, data, minimumTimestamp) {
      if (!database) return Promise.resolve(false);
      return new Promise(resolve => {
        try {
          const transaction = database.transaction(storeName, 'readwrite');
          const store = transaction.objectStore(storeName);
          let committed = minimumTimestamp === undefined;
          transaction.oncomplete = () => resolve(committed);
          transaction.onerror = transaction.onabort = () => resolve(false);
          if (minimumTimestamp === undefined) {
            store.put(data, name);
            return;
          }
          const request = store.get(name);
          request.onsuccess = () => {
            if ((validSave(request.result)?.timestamp ?? 0) <= minimumTimestamp) {
              store.put(data, name);
              committed = true;
            }
          };
        } catch { resolve(false); }
      });
    }

    function queueDatabase(data, version) {
      queued = { data, version };
      if (!writing) writing = (async () => {
        let success = false;
        while (queued) {
          const next = queued;
          queued = null;
          success = await writeDatabase(key, next.data, next.version);
        }
        writing = null;
        return success;
      })();
      return writing;
    }

    if (saved) {
      if (localSaves[0] !== saved) writeLocal(key, saved);
      if (!validSave(localSaves[1])) writeLocal(backupKey, saved);
      if (stored !== saved) queueDatabase(saved, timestamp);
    }

    function storeSave(value) {
      const profile = JSON.parse(value);
      timestamp = Math.max(Date.now(), timestamp + 1);
      const next = JSON.stringify({ ...profile, saveTimestamp: timestamp });
      if (saved) writeLocal(backupKey, saved);
      saved = next;
      const localSaved = writeLocal(key, saved);
      if (!readLocal(backupKey)) writeLocal(backupKey, saved);
      return { localSaved, databaseSaved: queueDatabase(saved, timestamp) };
    }

    function limitWait(promise, timeout = 1800) {
      return new Promise(resolve => {
        const timer = setTimeout(() => resolve(false), timeout);
        promise.then(value => { clearTimeout(timer); resolve(value); }, () => { clearTimeout(timer); resolve(false); });
      });
    }

    return {
      getItem(name) {
        return name === key || name === backupKey ? saved : readLocal(name);
      },
      setItem(name, value) {
        if (name === key) storeSave(value);
        else if (name !== backupKey) writeLocal(name, value);
      },
      flush() { return writing ? limitWait(writing) : Promise.resolve(true); },
      exportSave() { return saved; },
      async importSave(value) {
        if (!validSave(value)) return false;
        if (saved) {
          const source = saved;
          if (!writeLocal(recoveryKey, source) && !await limitWait(writeDatabase(recoveryKey, source))) return false;
        }
        const { localSaved, databaseSaved } = storeSave(value);
        return localSaved || await limitWait(databaseSaved);
      }
    };
  };
})();
