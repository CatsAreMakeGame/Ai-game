(() => {
  'use strict';

  const DEFAULT_KEY = 'alien-shooter.profile.v1';
  const LEGACY_BACKUP_SUFFIX = '.backup';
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

  window.AG.openSaveStorage = async function (initialNamespace = DEFAULT_KEY) {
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

    function limitWait(promise, timeout = 1800) {
      return new Promise(resolve => {
        const timer = setTimeout(() => resolve(false), timeout);
        promise.then(value => { clearTimeout(timer); resolve(value); }, () => { clearTimeout(timer); resolve(false); });
      });
    }

    async function readDatabaseKey(nsKey) {
      if (!database) return null;
      return limitWait(new Promise(resolve => {
        try {
          const request = database.transaction(storeName).objectStore(storeName).get(nsKey);
          request.onsuccess = () => resolve(request.result ?? null);
          request.onerror = () => resolve(null);
        } catch { resolve(null); }
      }));
    }

    function writeDatabase(nsKey, data, minimumTimestamp) {
      if (!database) return Promise.resolve(false);
      return new Promise(resolve => {
        try {
          const transaction = database.transaction(storeName, 'readwrite');
          const store = transaction.objectStore(storeName);
          let committed = minimumTimestamp === undefined;
          transaction.oncomplete = () => resolve(committed);
          transaction.onerror = transaction.onabort = () => resolve(false);
          if (minimumTimestamp === undefined) {
            store.put(data, nsKey);
            return;
          }
          const request = store.get(nsKey);
          request.onsuccess = () => {
            if ((validSave(request.result)?.timestamp ?? 0) <= minimumTimestamp) {
              store.put(data, nsKey);
              committed = true;
            }
          };
        } catch { resolve(false); }
      });
    }

    async function readNamespace(nsKey) {
      const backupKey = nsKey + LEGACY_BACKUP_SUFFIX;
      const stored = await readDatabaseKey(nsKey);
      const candidates = [readLocal(nsKey), readLocal(backupKey), stored].map(validSave).filter(Boolean);
      candidates.sort((a, b) => b.timestamp - a.timestamp);
      return candidates[0] ?? null;
    }

    let activeKey = initialNamespace;
    let activeBackupKey = activeKey + LEGACY_BACKUP_SUFFIX;
    let saved = null;
    let timestamp = 0;

    let queued = null;
    let writing = null;
    let cloudSync = null;
    let cloudTimer = null;
    let cloudPendingData = null;
    let cloudPendingTs = 0;
    let cloudInFlight = null;
    let cloudRetryDelay = 0;
    let cloudGeneration = 0;

    function queueDatabase(nsKey, data, version) {
      queued = { nsKey, data, version };
      if (!writing) writing = (async () => {
        let success = false;
        while (queued) {
          const next = queued;
          queued = null;
          success = await writeDatabase(next.nsKey, next.data, next.version);
        }
        writing = null;
        return success;
      })();
      return writing;
    }

    function triggerCloudSync(immediate = false) {
      if (!cloudSync || !cloudPendingData) return cloudInFlight ?? Promise.resolve(true);
      if (cloudTimer && !immediate) return Promise.resolve(true);
      if (cloudTimer) { clearTimeout(cloudTimer); cloudTimer = null; }
      const generation = cloudGeneration;
      const run = async () => {
        if (generation !== cloudGeneration) return true;
        const data = cloudPendingData;
        const ts = cloudPendingTs;
        cloudPendingData = null;
        if (!data || !cloudSync) return true;
        let ok = false;
        try {
          ok = Boolean(await cloudSync(data, ts));
        } catch {
          ok = false;
        }
        if (generation !== cloudGeneration) return true;
        if (ok) {
          cloudRetryDelay = 0;
          if (cloudPendingData && cloudSync && !cloudTimer) {
            triggerCloudSync(false);
          }
        } else {
          if (!cloudPendingData) {
            cloudPendingData = data;
            cloudPendingTs = ts;
          }
          if (cloudSync && !cloudTimer) {
            cloudRetryDelay = cloudRetryDelay ? Math.min(20000, cloudRetryDelay * 2) : 3000;
            cloudTimer = setTimeout(() => {
              cloudTimer = null;
              triggerCloudSync(true);
            }, cloudRetryDelay);
          }
        }
        return ok;
      };
      const enqueue = () => {
        const pending = (cloudInFlight ?? Promise.resolve(true)).then(run).finally(() => {
          if (cloudInFlight === pending) cloudInFlight = null;
        });
        cloudInFlight = pending;
        return pending;
      };
      if (immediate) return enqueue();
      cloudTimer = setTimeout(() => {
        cloudTimer = null;
        enqueue();
      }, 1000);
      return Promise.resolve(true);
    }

    async function loadIntoActive(nsKey, cloudSeed = null) {
      activeKey = nsKey;
      activeBackupKey = nsKey + LEGACY_BACKUP_SUFFIX;
      const localLatest = await readNamespace(activeKey);
      const validCloud = cloudSeed?.data ? validSave(cloudSeed.data) : null;
      const cloudTs = validCloud ? (Number.isFinite(cloudSeed.timestamp) ? cloudSeed.timestamp : validCloud.timestamp) : -1;
      const localTs = localLatest ? localLatest.timestamp : -1;
      const useCloud = validCloud && cloudTs > localTs;

      if (useCloud) {
        saved = validCloud.data;
        timestamp = cloudTs;
        writeLocal(activeKey, saved);
        writeLocal(activeBackupKey, saved);
        queueDatabase(activeKey, saved, timestamp);
      } else if (localLatest) {
        saved = localLatest.data;
        timestamp = localLatest.timestamp;
        if (readLocal(activeKey) !== saved) writeLocal(activeKey, saved);
        if (!validSave(readLocal(activeBackupKey))) writeLocal(activeBackupKey, saved);
        queueDatabase(activeKey, saved, timestamp);
      } else {
        saved = null;
        timestamp = 0;
      }

      return {
        data: saved,
        timestamp,
        localNewer: Boolean(localLatest && (!validCloud || localTs > cloudTs))
      };
    }

    await loadIntoActive(initialNamespace);

    function storeSave(value) {
      const profile = JSON.parse(value);
      timestamp = Math.max(Date.now(), timestamp + 1);
      const next = JSON.stringify({ ...profile, saveTimestamp: timestamp });
      if (saved) writeLocal(activeBackupKey, saved);
      saved = next;
      const localSaved = writeLocal(activeKey, saved);
      if (!readLocal(activeBackupKey)) writeLocal(activeBackupKey, saved);
      const databaseSaved = queueDatabase(activeKey, saved, timestamp);
      if (cloudSync) {
        cloudPendingData = saved;
        cloudPendingTs = timestamp;
        triggerCloudSync(false);
      }
      return { localSaved, databaseSaved };
    }

    async function flush() {
      const dbOk = writing ? await limitWait(writing) : true;
      const localOk = dbOk || (saved !== null && readLocal(activeKey) === saved);
      const cloudOk = await limitWait(triggerCloudSync(true), 4000);
      return localOk && cloudOk;
    }

    return {
      getItem(name) {
        return name === DEFAULT_KEY || name === DEFAULT_KEY + LEGACY_BACKUP_SUFFIX ? saved : readLocal(name);
      },
      setItem(name, value) {
        if (name === DEFAULT_KEY) storeSave(value);
        else if (name !== DEFAULT_KEY + LEGACY_BACKUP_SUFFIX) writeLocal(name, value);
      },
      getNamespace() { return activeKey; },
      getRawSave() { return saved; },
      getTimestamp() { return timestamp; },
      readNamespace,
      async switchNamespace(nsKey, cloudSeed = null) {
        if (cloudTimer) { clearTimeout(cloudTimer); cloudTimer = null; }
        await flush();
        cloudGeneration++;
        if (cloudTimer) { clearTimeout(cloudTimer); cloudTimer = null; }
        cloudPendingData = null;
        cloudPendingTs = 0;
        cloudRetryDelay = 0;
        return loadIntoActive(nsKey, cloudSeed);
      },
      setCloudSync(fn) {
        cloudGeneration++;
        if (cloudTimer) { clearTimeout(cloudTimer); cloudTimer = null; }
        cloudPendingData = null;
        cloudPendingTs = 0;
        cloudRetryDelay = 0;
        cloudSync = typeof fn === 'function' ? fn : null;
      },
      hasPendingCloudSync() { return Boolean(cloudPendingData || cloudInFlight); },
      flush
    };
  };
})();
