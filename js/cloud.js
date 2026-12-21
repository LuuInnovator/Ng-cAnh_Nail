App.cloud = {
  enabled() {
    const cfg = window.FIREBASE_CONFIG || {};
    return Boolean(cfg.projectId && cfg.apiKey);
  },

  async ensureSdk() {
    if (!this.enabled()) return null;
    if (window._nailDb) return window._nailDb;

    const cfg = window.FIREBASE_CONFIG;
    const modApp = await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js");
    const modFs = await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js");

    const app = modApp.getApps().length ? modApp.getApps()[0] : modApp.initializeApp(cfg);
    const db = modFs.getFirestore(app);
    window._nailDb = { db, ...modFs };
    return window._nailDb;
  },

  async pullBookings() {
    const sdk = await this.ensureSdk();
    if (!sdk) return null;
    const snap = await sdk.getDocs(sdk.collection(sdk.db, "bookings"));
    const rows = [];
    snap.forEach((doc) => rows.push({ id: doc.id, ...doc.data() }));
    rows.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    return rows;
  },

  async upsertBooking(booking) {
    const sdk = await this.ensureSdk();
    if (!sdk || !booking || !booking.id) return false;
    await sdk.setDoc(sdk.doc(sdk.db, "bookings", booking.id), booking, { merge: true });
    return true;
  },

  async deleteBooking(id) {
    const sdk = await this.ensureSdk();
    if (!sdk || !id) return false;
    await sdk.deleteDoc(sdk.doc(sdk.db, "bookings", id));
    return true;
  }
};