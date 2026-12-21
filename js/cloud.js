window.App = window.App || {};

App.cloud = (() => {
  const SDK_VERSION = '10.14.1';
  const COL_BOOKINGS = 'bookings';
  const COL_SLOTS = 'slots';
  const MAX_IMAGE_CHARS = 220000;

  let _sdkPromise = null;
  let _sdk = null;
  let _authReadyPromise = null;
  let _authUnsubInternal = null;
  let _writeQueue = Promise.resolve();
  let _lastError = null;
  const _authListeners = new Set();

  function getConfig() {
    const cfg = window.FIREBASE_CONFIG;
    return cfg && typeof cfg === 'object' ? cfg : {};
  }

  function enabled() {
    const cfg = getConfig();
    return Boolean(cfg.projectId && cfg.apiKey && cfg.appId);
  }

  function getLastError() {
    return _lastError;
  }

  function setError(err) {
    _lastError = err || null;
  }

  function normalizeDateStr(val) {
    if (!val) return '';
    if (val instanceof Date) {
      if (Number.isNaN(val.getTime())) return '';
      return val.toISOString().slice(0, 10);
    }
    const s = String(val).trim();
    const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : s;
  }

  function normalizeTimeStr(val) {
    if (!val) return '';
    const s = String(val).trim();
    const m = s.match(/^(\d{1,2}:\d{2})/);
    if (!m) return s;
    const [h, min] = m[1].split(':');
    return `${String(h).padStart(2, '0')}:${min}`;
  }

  function sanitizeBooking(booking) {
    if (!booking || typeof booking !== 'object' || !booking.id) return null;
    const rawImgs = Array.isArray(booking.images) ? booking.images : [];
    const safeImgs = rawImgs
      .filter((x) => typeof x === 'string' && x.length > 0 && x.length <= MAX_IMAGE_CHARS)
      .slice(0, 4);

    const date = normalizeDateStr(booking.date);
    const time = normalizeTimeStr(booking.time);
    const nowIso = new Date().toISOString();

    return {
      id: String(booking.id),
      code: String(booking.code || ''),
      name: String(booking.name || ''),
      phone: String(booking.phone || ''),
      date,
      time,
      note: String(booking.note || ''),
      images: safeImgs,
      imagesDropped: safeImgs.length < rawImgs.length,
      samplePending: Boolean(booking.samplePending ?? safeImgs.length === 0),
      sampleUpdatedAt: booking.sampleUpdatedAt ? String(booking.sampleUpdatedAt) : '',
      sampleChangeCount: Number(booking.sampleChangeCount) || 0,
      status: String(booking.status || 'waiting'),
      quote: booking.quote && typeof booking.quote === 'object' ? booking.quote : null,
      createdAt: String(booking.createdAt || nowIso),
      updatedAt: String(booking.updatedAt || nowIso)
    };
  }

  function enqueueWrite(task) {
    const next = _writeQueue.then(task, task);
    _writeQueue = next.catch(() => {});
    return next;
  }

  async function ensureSdk() {
    if (!enabled()) return null;
    if (_sdk) return _sdk;
    if (_sdkPromise) return _sdkPromise;

    _sdkPromise = (async () => {
      try {
        const cfg = getConfig();
        const [modApp, modFs, modAuth] = await Promise.all([
          import(`https://www.gstatic.com/firebasejs/${SDK_VERSION}/firebase-app.js`),
          import(`https://www.gstatic.com/firebasejs/${SDK_VERSION}/firebase-firestore.js`),
          import(`https://www.gstatic.com/firebasejs/${SDK_VERSION}/firebase-auth.js`)
        ]);

        const app = modApp.getApps().length ? modApp.getApps()[0] : modApp.initializeApp(cfg);

        let db;
        try {
          db = modFs.initializeFirestore(app, {
            experimentalForceLongPolling: true,
            useFetchStreams: false
          });
        } catch (_) {
          db = modFs.getFirestore(app);
        }

        const auth = modAuth.getAuth(app);
        _sdk = { app, db, auth, ...modFs, ...modAuth };
        window._nailCloud = _sdk;

        if (_authUnsubInternal) {
          try { _authUnsubInternal(); } catch (_) {}
          _authUnsubInternal = null;
        }

        let resolveReady;
        _authReadyPromise = new Promise((resolve) => {
          resolveReady = resolve;
        });

        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            resolveReady(auth.currentUser || null);
          }
        }, 3000);

        _authUnsubInternal = modAuth.onAuthStateChanged(auth, (user) => {
          const current = user || null;
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolveReady(current);
          }
          _authListeners.forEach((fn) => {
            try { fn(current); } catch (_) {}
          });
        });

        setError(null);
        return _sdk;
      } catch (err) {
        setError(err);
        _sdkPromise = null;
        throw err;
      }
    })();

    return _sdkPromise;
  }

  async function waitForAuthReady() {
    const sdk = await ensureSdk();
    if (!sdk) return null;
    if (_authReadyPromise) await _authReadyPromise;
    return sdk.auth.currentUser || null;
  }

  function onAuthChange(cb) {
    if (typeof cb !== 'function') return () => {};
    _authListeners.add(cb);
    ensureSdk()
      .then((sdk) => {
        if (sdk && sdk.auth && _authListeners.has(cb)) {
          cb(sdk.auth.currentUser || null);
        }
      })
      .catch(() => {});
    return () => {
      _authListeners.delete(cb);
    };
  }

  async function signInAdmin(email, password) {
    const sdk = await ensureSdk();
    if (!sdk) return false;
    try {
      await sdk.signInWithEmailAndPassword(sdk.auth, String(email).trim(), String(password));
      setError(null);
      return true;
    } catch (err) {
      setError(err);
      console.error('[App.cloud.signInAdmin]', err);
      return false;
    }
  }

  async function signOutAdmin() {
    const sdk = await ensureSdk().catch(() => null);
    if (!sdk || !sdk.auth) return;
    try {
      await sdk.signOut(sdk.auth);
      setError(null);
    } catch (err) {
      setError(err);
    }
  }

  function isAdminSignedIn() {
    return Boolean(_sdk && _sdk.auth && _sdk.auth.currentUser);
  }

  function makeSlotDocId(dateStr, timeStr, bookingId) {
    const cleanDate = normalizeDateStr(dateStr).replace(/[^0-9-]/g, '');
    const cleanTime = normalizeTimeStr(timeStr).replace(/[^0-9:]/g, '');
    const cleanId = String(bookingId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    return `${cleanDate}_${cleanTime}_${cleanId}`;
  }

  // Hàm nội bộ ghi trực tiếp vào collection slots (KHÔNG gọi enqueueWrite để tránh deadlock)
  async function writeSlotMirrorDirect(sdk, booking) {
    const date = normalizeDateStr(booking && booking.date);
    const time = normalizeTimeStr(booking && booking.time);
    if (!sdk || !date || !time || !booking.id) return false;

    const slotId = makeSlotDocId(date, time, booking.id);
    const status = booking.status === 'cancelled' ? 'cancelled' : 'booked';
    await sdk.setDoc(
      sdk.doc(sdk.db, COL_SLOTS, slotId),
      {
        date,
        time,
        status,
        bookingId: String(booking.id || ''),
        updatedAt: new Date().toISOString()
      },
      { merge: true }
    );
    return true;
  }

  async function upsertSlotMirror(booking) {
    if (!enabled() || !booking) return false;
    return enqueueWrite(async () => {
      try {
        const sdk = await ensureSdk();
        if (!sdk) return false;
        const ok = await writeSlotMirrorDirect(sdk, booking);
        setError(null);
        return ok;
      } catch (err) {
        setError(err);
        console.error('[App.cloud.upsertSlotMirror]', err);
        return false;
      }
    });
  }

  function mapSlotSnapshot(snap, fallbackDate) {
    const rows = [];
    snap.forEach((d) => {
      const data = d.data() || {};
      const status = String(data.status || 'booked');
      if (status !== 'cancelled') {
        rows.push({
          id: d.id,
          bookingId: String(data.bookingId || ''),
          date: normalizeDateStr(data.date || fallbackDate),
          time: normalizeTimeStr(data.time || ''),
          status
        });
      }
    });
    return rows;
  }

  async function pullPublicSlotsByDate(dateStr) {
    const date = normalizeDateStr(dateStr);
    if (!enabled() || !date) return [];
    try {
      const sdk = await ensureSdk();
      if (!sdk) return [];
      const q = sdk.query(
        sdk.collection(sdk.db, COL_SLOTS),
        sdk.where('date', '==', date)
      );
      const snap = await sdk.getDocs(q);
      const rows = mapSlotSnapshot(snap, date);
      setError(null);
      return rows;
    } catch (err) {
      setError(err);
      console.error('[App.cloud.pullPublicSlotsByDate]', err);
      return [];
    }
  }

  function subscribePublicSlotsByDate(dateStr, onChange) {
    const date = normalizeDateStr(dateStr);
    if (!enabled() || !date || typeof onChange !== 'function') return () => {};
    let unsub = () => {};
    let cancelled = false;

    ensureSdk()
      .then((sdk) => {
        if (!sdk || cancelled) return;
        const q = sdk.query(
          sdk.collection(sdk.db, COL_SLOTS),
          sdk.where('date', '==', date)
        );
        unsub = sdk.onSnapshot(
          q,
          (snap) => {
            if (cancelled) return;
            onChange(mapSlotSnapshot(snap, date));
          },
          (err) => {
            setError(err);
            console.error('[App.cloud.subscribePublicSlotsByDate]', err);
          }
        );
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      try { unsub(); } catch (_) {}
    };
  }

  function mapBookingsSnapshot(snap) {
    const rows = [];
    snap.forEach((d) => {
      const data = d.data() || {};
      rows.push({
        ...data,
        id: String(data.id || d.id),
        date: normalizeDateStr(data.date),
        time: normalizeTimeStr(data.time)
      });
    });
    rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return rows;
  }

  async function pullBookings() {
    if (!enabled()) return null;
    try {
      const user = await waitForAuthReady();
      if (!user) return null;
      const sdk = await ensureSdk();
      if (!sdk) return null;

      const snap = await sdk.getDocs(sdk.collection(sdk.db, COL_BOOKINGS));
      const rows = mapBookingsSnapshot(snap);
      setError(null);
      return rows;
    } catch (err) {
      setError(err);
      console.error('[App.cloud.pullBookings]', err);
      return null;
    }
  }

  function subscribeBookings(onChange) {
    if (!enabled() || typeof onChange !== 'function') return () => {};
    let unsub = () => {};
    let cancelled = false;

    waitForAuthReady()
      .then(async (user) => {
        if (!user || cancelled) return;
        const sdk = await ensureSdk();
        if (!sdk || cancelled) return;
        unsub = sdk.onSnapshot(
          sdk.collection(sdk.db, COL_BOOKINGS),
          (snap) => {
            if (cancelled) return;
            onChange(mapBookingsSnapshot(snap));
          },
          (err) => {
            setError(err);
            console.error('[App.cloud.subscribeBookings]', err);
          }
        );
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      try { unsub(); } catch (_) {}
    };
  }

  async function upsertBooking(booking) {
    if (!enabled()) return false;
    const clean = sanitizeBooking(booking);
    if (!clean) return false;

    return enqueueWrite(async () => {
      try {
        const sdk = await ensureSdk();
        if (!sdk) return false;
        await sdk.setDoc(sdk.doc(sdk.db, COL_BOOKINGS, clean.id), clean, { merge: true });
        await writeSlotMirrorDirect(sdk, clean);
        setError(null);
        return true;
      } catch (err) {
        setError(err);
        console.error('[App.cloud.upsertBooking]', err);
        return false;
      }
    });
  }

  async function deleteBooking(id, bookingMeta) {
    if (!enabled() || !id) return false;
    return enqueueWrite(async () => {
      try {
        const sdk = await ensureSdk();
        if (!sdk) return false;

        let bookingDeleted = false;
        if (sdk.auth && sdk.auth.currentUser) {
          await sdk.deleteDoc(sdk.doc(sdk.db, COL_BOOKINGS, String(id)));
          bookingDeleted = true;
        }

        const date = normalizeDateStr(bookingMeta && bookingMeta.date);
        const time = normalizeTimeStr(bookingMeta && bookingMeta.time);
        if (date && time) {
          const slotId = makeSlotDocId(date, time, id);
          await sdk.setDoc(
            sdk.doc(sdk.db, COL_SLOTS, slotId),
            {
              date,
              time,
              status: 'cancelled',
              bookingId: String(id),
              updatedAt: new Date().toISOString()
            },
            { merge: true }
          );
        }

        setError(null);
        return bookingDeleted || Boolean(date && time);
      } catch (err) {
        setError(err);
        console.error('[App.cloud.deleteBooking]', err);
        return false;
      }
    });
  }

  return {
    enabled,
    getLastError,
    ensureSdk,
    waitForAuthReady,
    onAuthChange,
    signInAdmin,
    signOutAdmin,
    isAdminSignedIn,
    upsertSlotMirror,
    pullPublicSlotsByDate,
    subscribePublicSlotsByDate,
    pullBookings,
    subscribeBookings,
    upsertBooking,
    deleteBooking
  };
})();