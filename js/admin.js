App.admin = {
  calendarDate: '',
  _authUnsub: null,
  _bookingsUnsub: null,
  _syncInFlight: false,
  _defaultAdminEmail: 'admin@ngocanhlenail.local',

  _getBookingTs(b) {
    const raw = (b && (b.updatedAt || b.createdAt)) || '';
    const t = Date.parse(raw);
    return Number.isFinite(t) ? t : 0;
  },

  _mergeBookings(localList, remoteList) {
    const map = new Map();
    const put = (item) => {
      if (!item || !item.id) return;
      const id = String(item.id);
      const prev = map.get(id);
      if (!prev) {
        map.set(id, Object.assign({}, item));
        return;
      }

      if (prev._dirty && !item._dirty) {
        const prevTs = this._getBookingTs(prev);
        const nextTs = this._getBookingTs(item);
        if (prevTs >= nextTs) {
          map.set(id, Object.assign({}, item, prev));
          return;
        }
      }

      const prevTs = this._getBookingTs(prev);
      const nextTs = this._getBookingTs(item);
      if (nextTs > prevTs) {
        map.set(id, Object.assign({}, prev, item, { _dirty: false }));
      } else if (nextTs === prevTs) {
        const mergedImgs = (Array.isArray(item.images) && item.images.length) ? item.images : (prev.images || []);
        map.set(id, Object.assign({}, prev, item, { images: mergedImgs, _dirty: false }));
      }
    };

    (Array.isArray(remoteList) ? remoteList : []).forEach(put);
    (Array.isArray(localList) ? localList : []).forEach(put);

    return Array.from(map.values()).sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );
  },

  _applyRemoteBookings(remote) {
    if (!Array.isArray(remote)) return;
    const merged = this._mergeBookings(App.state.bookings, remote);
    App.state.bookings = merged;
    App.storage.saveJSON(App.KEYS.bookings, merged);

    if (App.state.activeAdminTab === 'orders') this.renderOrders();
    if (App.state.activeAdminTab === 'calendar') this.renderCalendar();
    if (App.state.activeAdminTab === 'pricing' && App.pricing) {
      App.pricing.populateOrderSelect();
      if (App.state.quoteOrderId) App.pricing.renderCustomerMeta();
    }
    if (App.customer && typeof App.customer.renderTimeSlots === 'function') {
      App.customer.renderTimeSlots();
    }
  },

  _stopBookingsSubscription() {
    if (this._bookingsUnsub) {
      try { this._bookingsUnsub(); } catch (_) {}
      this._bookingsUnsub = null;
    }
  },

  _ensureBookingsSubscription() {
    if (this._bookingsUnsub || !window.App || !App.cloud || !App.cloud.subscribeBookings) return;
    this._bookingsUnsub = App.cloud.subscribeBookings((remote) => {
      this._applyRemoteBookings(remote);
    });
  },

  async syncFromCloud(forceRender = true) {
    if (!window.App || !App.cloud || !App.cloud.enabled()) return false;
    if (this._syncInFlight) return false;
    this._syncInFlight = true;
    try {
      const user = await App.cloud.waitForAuthReady();
      if (!user) return false;

      const remote = await App.cloud.pullBookings();
      if (!Array.isArray(remote)) return false;

      const merged = this._mergeBookings(App.state.bookings, remote);
      App.state.bookings = merged;
      App.storage.saveJSON(App.KEYS.bookings, merged);

      let pushedAny = false;
      for (const item of merged) {
        if (item && item._dirty) {
          const ok = await this._pushBookingCloud(item, false);
          if (ok) pushedAny = true;
        }
      }
      if (pushedAny) {
        App.storage.saveJSON(App.KEYS.bookings, App.state.bookings);
      }

      if (forceRender) {
        if (App.state.activeAdminTab === 'orders') this.renderOrders();
        if (App.state.activeAdminTab === 'calendar') this.renderCalendar();
        if (App.state.activeAdminTab === 'pricing' && App.pricing) {
          App.pricing.populateOrderSelect();
          if (App.state.quoteOrderId) App.pricing.renderCustomerMeta();
        }
        if (App.customer && typeof App.customer.renderTimeSlots === 'function') {
          App.customer.renderTimeSlots();
        }
      }
      this._ensureBookingsSubscription();
      return true;
    } finally {
      this._syncInFlight = false;
    }
  },

  _bindCloudAuthListener() {
    if (this._authUnsub || !window.App || !App.cloud || !App.cloud.onAuthChange) return;
    this._authUnsub = App.cloud.onAuthChange((user) => {
      this._stopBookingsSubscription();
      if (!user) return;
      App.state.isAdminUnlocked = true;
      this.syncFromCloud(true).catch(() => {});
      this._ensureBookingsSubscription();
    });
  },

  async _pushBookingCloud(booking, shouldPersist = true) {
    if (!booking || !window.App || !App.cloud || !App.cloud.enabled()) return false;
    try {
      const ok = await App.cloud.upsertBooking(booking);
      const target = (App.state.bookings || []).find((x) => x && x.id === booking.id) || booking;
      if (ok) {
        target._dirty = false;
        if (shouldPersist) App.storage.saveJSON(App.KEYS.bookings, App.state.bookings);
        if (target.imagesDropped && App.utils && App.utils.showToast) {
          App.utils.showToast('Một số ảnh quá nặng đã bị lược khi đồng bộ cloud');
        }
        return true;
      }
      target._dirty = true;
      if (shouldPersist) App.storage.saveJSON(App.KEYS.bookings, App.state.bookings);
      return false;
    } catch (err) {
      const target = (App.state.bookings || []).find((x) => x && x.id === booking.id) || booking;
      target._dirty = true;
      if (shouldPersist) App.storage.saveJSON(App.KEYS.bookings, App.state.bookings);
      console.error('[App.admin._pushBookingCloud]', err);
      return false;
    }
  },

  showView(tab = 'orders') {
    App.state.isAdminUnlocked = true;
    this._bindCloudAuthListener();
    document.getElementById('customerView').classList.add('hidden');
    document.getElementById('adminView').classList.remove('hidden');
    document.getElementById('app').classList.add('admin-wide');
    this.switchTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    this.syncFromCloud(true).catch(() => {});
  },

  hideView() {
    document.getElementById('adminView').classList.add('hidden');
    document.getElementById('customerView').classList.remove('hidden');
    document.getElementById('app').classList.remove('admin-wide');
    document.getElementById('mobileQuoteBar').classList.remove('visible');
    App.customer.renderTimeSlots();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },

  switchTab(tab) {
    App.state.activeAdminTab = tab;
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    document.getElementById('tabOrders').classList.toggle('hidden', tab !== 'orders');
    document.getElementById('tabCalendar').classList.toggle('hidden', tab !== 'calendar');
    document.getElementById('tabPricing').classList.toggle('hidden', tab !== 'pricing');
    document.getElementById('tabSettings').classList.toggle('hidden', tab !== 'settings');
    document.getElementById('mobileQuoteBar').classList.toggle('visible', tab === 'pricing');

    if (tab === 'orders') {
      this.renderOrders();
      this.syncFromCloud(true).catch(() => {});
    }
    if (tab === 'calendar') {
      this.renderCalendar();
      this.syncFromCloud(true).catch(() => {});
    }
    if (tab === 'pricing') {
      App.pricing.populateOrderSelect();
      App.pricing.renderQuickPresets();
      App.pricing.renderItems();
      App.pricing.updateTotals();
      App.calculator.render();
    }
    if (tab === 'settings') {
      this.fillSettingsForm();
      this.renderPresetsTable();
    }
  },

  shiftCalDate(days) {
    const base = this.calendarDate || App.utils.todayISO(0);
    const parts = base.split('-').map(Number);
    const d = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
    d.setDate(d.getDate() + days);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    this.calendarDate = `${y}-${m}-${day}`;
    this.renderCalendar();
  },

  renderCalendar() {
    if (!this.calendarDate) this.calendarDate = App.utils.todayISO(0);
    const input = document.getElementById('calDateInput');
    if (input) input.value = this.calendarDate;

    const grid = document.getElementById('calGrid');
    const stats = document.getElementById('calStats');
    if (!grid) return;

    const dayBookings = (App.state.bookings || []).filter(
      (b) => b && b.date === this.calendarDate && b.status !== 'cancelled'
    );

    const byTime = {};
    dayBookings.forEach((b) => {
      const t = String(b.time || '').trim();
      if (!byTime[t]) byTime[t] = [];
      byTime[t].push(b);
    });

    const allSlots = App.TIME_SLOTS.slice();
    Object.keys(byTime).forEach((t) => {
      if (t && allSlots.indexOf(t) === -1) allSlots.push(t);
    });
    allSlots.sort();

    const bookedSlotCount = App.TIME_SLOTS.filter((t) => byTime[t] && byTime[t].length).length;
    const freeSlotCount = Math.max(0, App.TIME_SLOTS.length - bookedSlotCount);

    if (stats) {
      stats.innerHTML = `
        <span class="cal-stat-pill booked">Đã đặt: <strong>${dayBookings.length}</strong> đơn</span>
        <span class="cal-stat-pill free">Giờ trống: <strong>${freeSlotCount}</strong>/${App.TIME_SLOTS.length}</span>
      `;
    }

    grid.innerHTML = allSlots.map((slot) => {
      const items = byTime[slot] || [];
      if (!items.length) {
        return `
          <div class="cal-row cal-row-free">
            <div class="cal-time">${App.utils.escapeHtml(slot)}</div>
            <div class="cal-body">
              <span class="muted">Trống</span>
              <button type="button" class="btn btn-soft btn-xs" data-cal-create="${App.utils.escapeHtml(slot)}">+ Tạo đơn</button>
            </div>
          </div>
        `;
      }

      return `
        <div class="cal-row cal-row-booked">
          <div class="cal-time">${App.utils.escapeHtml(slot)}</div>
          <div class="cal-body cal-events">
            ${items.map((b) => {
              const st = App.STATUS_MAP[b.status] || App.STATUS_MAP.waiting;
              const q = b.quote || null;
              const moneyTxt = q && Number(q.total) > 0
                ? App.utils.formatVND(q.total)
                : (q && Number(q.deposit) > 0 ? `Cọc ${App.utils.formatVND(q.deposit)}` : 'Chưa báo giá');
              return `
                <button type="button" class="cal-event ${st.cls}" data-cal-order="${App.utils.escapeHtml(b.id)}">
                  <div class="cal-event-top">
                    <strong>${App.utils.escapeHtml(b.name)}</strong>
                    <span class="cal-event-status">${App.utils.escapeHtml(st.label)}</span>
                  </div>
                  <div class="cal-event-meta">
                    ${App.utils.escapeHtml(b.code)}${b.phone ? ' • ' + App.utils.escapeHtml(b.phone) : ''} • ${App.utils.escapeHtml(moneyTxt)}
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }).join('');
  },

  renderOrders() {
    const bookings = Array.isArray(App.state.bookings) ? App.state.bookings : [];
    const totalOrders = bookings.filter((b) => b.status !== 'cancelled').length;
    const waitingCount = bookings.filter((b) => b.status === 'waiting').length;
    const depositedCount = bookings.filter((b) => b.status === 'deposited').length;
    const confirmedCount = bookings.filter((b) => b.status === 'confirmed' || b.status === 'done').length;
    const revenue = bookings
      .filter((b) => b.status === 'confirmed' || b.status === 'done')
      .reduce((sum, b) => sum + (b.quote && Number(b.quote.total) ? Number(b.quote.total) : 0), 0);
    const depositHold = bookings
      .filter((b) => b.status === 'deposited')
      .reduce((sum, b) => sum + (b.quote && Number(b.quote.deposit) ? Number(b.quote.deposit) : 0), 0);

    document.getElementById('statsGrid').innerHTML = `
      <div class="stat-card">
        <div class="stat-label">Tổng đơn</div>
        <div class="stat-val">${totalOrders}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Chờ báo giá</div>
        <div class="stat-val">${waitingCount}</div>
        ${depositedCount > 0 ? `<div class="stat-sub">+ ${depositedCount} đã cọc chờ mẫu</div>` : ''}
      </div>
      <div class="stat-card">
        <div class="stat-label">Đã chốt</div>
        <div class="stat-val">${confirmedCount}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Doanh thu</div>
        <div class="stat-val money">${App.utils.formatVND(revenue)}</div>
        ${depositHold > 0 ? `<div class="stat-sub">Cọc chờ mẫu: ${App.utils.formatVND(depositHold)}</div>` : ''}
      </div>
    `;

    const q = (document.getElementById('orderSearch').value || '').trim().toLowerCase();
    const filtered = bookings.filter((b) => {
      if (App.state.currentStatusFilter !== 'all' && b.status !== App.state.currentStatusFilter) return false;
      if (!q) return true;
      return [b.code, b.name, b.phone, b.note].some((v) => String(v || '').toLowerCase().indexOf(q) !== -1);
    });

    const list = document.getElementById('ordersList');
    if (!filtered.length) {
      list.innerHTML = '<div class="card empty-state">Chưa có đơn hàng</div>';
      return;
    }

    list.innerHTML = filtered.map((b) => {
      const st = App.STATUS_MAP[b.status] || App.STATUS_MAP.waiting;
      const phoneClean = App.utils.cleanPhoneForLink(b.phone);
      const quote = b.quote || null;
      const qTotal = quote ? Number(quote.total) || 0 : 0;
      const qDeposit = quote ? Number(quote.deposit) || 0 : 0;
      const hasQuote = qTotal > 0;
      const hasDepositOnly = qTotal === 0 && qDeposit > 0;
      const imgs = Array.isArray(b.images) ? b.images : [];
      const updatedTxt = b.sampleUpdatedAt ? App.utils.formatShortDateTime(b.sampleUpdatedAt) : '';
      const changeCount = Number(b.sampleChangeCount) || 0;
      const quoteBtnLabel = hasQuote ? 'Sửa giá' : (hasDepositOnly ? 'Tính giá mẫu' : 'Tính giá');
      const syncTag = b._dirty ? '<span class="txt-warn">Chờ đồng bộ cloud</span>' : '';

      let priceStripHtml = '';
      if (hasDepositOnly) {
        priceStripHtml = `
          <div class="order-price-strip">
            <span>Đã cọc trước: <strong>${App.utils.formatVND(qDeposit)}</strong></span>
            <span class="txt-warn">Chờ gửi mẫu để tính tổng</span>
          </div>
        `;
      } else if (hasQuote) {
        const isOverpaid = qDeposit > qTotal;
        priceStripHtml = `
          <div class="order-price-strip">
            <span>Tổng: <strong>${App.utils.formatVND(qTotal)}</strong></span>
            <span>Cọc: <strong>${App.utils.formatVND(qDeposit)}</strong></span>
            ${isOverpaid
              ? `<span class="txt-warn">Dư cọc: <strong>${App.utils.formatVND(qDeposit - qTotal)}</strong></span>`
              : `<span>Còn lại: <strong>${App.utils.formatVND(Math.max(0, qTotal - qDeposit))}</strong></span>`
            }
          </div>
        `;
      }

      return `
        <div class="order-card">
          <div class="order-head">
            <div class="order-head-info">
              <span class="order-id">${App.utils.escapeHtml(b.code)}</span>
              <div class="order-name">${App.utils.escapeHtml(b.name)}</div>
              <div class="order-meta">${App.utils.escapeHtml(b.time)} • ${App.utils.escapeHtml(App.utils.formatDateVN(b.date))}${b.phone ? ` • ${App.utils.escapeHtml(b.phone)}` : ''} ${syncTag}</div>
            </div>
            <select class="status-select-pill ${st.cls}" data-action="status" data-id="${App.utils.escapeHtml(b.id)}" aria-label="Trạng thái đơn">
              ${Object.entries(App.STATUS_MAP).map(([k, v]) => `<option value="${k}" ${b.status === k ? 'selected' : ''}>${v.label}</option>`).join('')}
            </select>
          </div>

          ${b.note ? `<div class="order-note-box">${App.utils.escapeHtml(b.note)}</div>` : ''}

          <div class="order-sample-block">
            <div class="order-thumbs">
              ${imgs.length
                ? imgs.map((src, i) => `
                  <div class="sample-thumb-wrap">
                    <img src="${src}" alt="Mẫu ${i + 1}" data-zoom-src="${src}" />
                    <button type="button" class="sample-thumb-rm" data-action="remove-img" data-id="${App.utils.escapeHtml(b.id)}" data-img-idx="${i}" aria-label="Xóa ảnh">×</button>
                  </div>
                `).join('')
                : '<span class="sample-empty-tag">Chưa có mẫu — khách gửi sau</span>'
              }
            </div>
            <div class="sample-meta-actions">
              ${imgs.length < 4 ? `
                <label class="btn btn-soft btn-xs file-btn">
                  + Up ảnh
                  <input type="file" accept="image/*" multiple hidden data-img-upload-mode="add" data-id="${App.utils.escapeHtml(b.id)}" />
                </label>
              ` : ''}
              ${imgs.length > 0 ? `
                <label class="btn btn-outline btn-xs file-btn">
                  Đổi mẫu
                  <input type="file" accept="image/*" multiple hidden data-img-upload-mode="replace" data-id="${App.utils.escapeHtml(b.id)}" />
                </label>
              ` : ''}
              ${updatedTxt ? `<span class="sample-updated-note">Cập nhật ${App.utils.escapeHtml(updatedTxt)}${changeCount > 0 ? ` • Đổi ${changeCount} lần` : ''}</span>` : ''}
            </div>
          </div>

          ${priceStripHtml}

          <div class="order-actions">
            <button type="button" class="btn btn-primary btn-sm" data-action="quote" data-id="${App.utils.escapeHtml(b.id)}">${quoteBtnLabel}</button>
            ${hasQuote || hasDepositOnly ? `<button type="button" class="btn btn-soft btn-sm" data-action="copy-quote" data-id="${App.utils.escapeHtml(b.id)}">${hasDepositOnly ? 'Copy cọc' : 'Copy giá'}</button>` : ''}
            ${phoneClean ? `<a class="btn btn-zalo btn-sm" href="https://zalo.me/${App.utils.escapeHtml(phoneClean)}" target="_blank" rel="noopener">Zalo</a>` : ''}
            ${phoneClean ? `<a class="btn btn-outline btn-sm" href="tel:${App.utils.escapeHtml(phoneClean)}">Gọi</a>` : ''}
            <button type="button" class="btn btn-danger btn-sm" data-action="delete" data-id="${App.utils.escapeHtml(b.id)}">Xóa</button>
          </div>
        </div>
      `;
    }).join('');
  },

  fillSettingsForm() {
    const s = App.state.settings || App.DEFAULT_SETTINGS;
    document.getElementById('setShopName').value = s.shopName || '';
    document.getElementById('setPhone').value = s.phone || '';
    document.getElementById('setFbName').value = s.fbName || '';
    document.getElementById('setFbUrl').value = s.fbUrl || '';
    document.getElementById('setAddress').value = s.address || '';
    document.getElementById('setWarranty').value = s.warranty || '';
    document.getElementById('setBankCode').value = s.bankCode || 'BIDV';
    document.getElementById('setBankNo').value = s.bankNo || '';
    document.getElementById('setBankOwner').value = s.bankOwner || '';
    document.getElementById('setPin').value = s.pin || '1234';
  },

  renderPresetsTable() {
    const wrap = document.getElementById('presetListWrap');
    if (!wrap) return;
    if (!App.state.presets.length) {
      wrap.innerHTML = '<div class="muted">Chưa có dịch vụ mẫu</div>';
      return;
    }
    wrap.innerHTML = `
      <table class="preset-table">
        <thead><tr><th>Nhóm</th><th>Tên dịch vụ</th><th>Đơn giá</th><th></th></tr></thead>
        <tbody>
          ${App.state.presets.map((p, idx) => `
            <tr>
              <td>${App.utils.escapeHtml(p.group)}</td>
              <td><strong>${App.utils.escapeHtml(p.name)}</strong></td>
              <td>${App.utils.formatVND(p.price)}</td>
              <td><button type="button" class="btn btn-danger btn-sm" data-del-preset="${idx}">Xóa</button></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  },

  _syncAuthModalMode(isCloud) {
    const emailField = document.getElementById('adminEmailField');
    const labelEl = document.getElementById('pinInputLabel');
    const inputEl = document.getElementById('pinInput');
    const submitBtn = document.getElementById('btnSubmitPinModal');

    if (emailField) emailField.classList.toggle('hidden', !isCloud);
    if (labelEl) labelEl.textContent = isCloud ? 'Mật khẩu' : 'Mã PIN';
    if (inputEl) {
      inputEl.type = 'password';
      inputEl.placeholder = isCloud ? 'Nhập mật khẩu Firebase Auth' : '••••';
    }
    if (submitBtn) submitBtn.textContent = isCloud ? 'Đăng nhập' : 'Mở';
  },

  async openPinModal() {
    this._bindCloudAuthListener();
    const isCloud = Boolean(window.App && App.cloud && App.cloud.enabled());
    if (isCloud) {
      const user = await App.cloud.waitForAuthReady().catch(() => null);
      if (user) {
        this.showView('orders');
        return;
      }
    } else if (App.state.isAdminUnlocked) {
      this.showView('orders');
      return;
    }
    this._syncAuthModalMode(isCloud);
    const errEl = document.getElementById('pinError');
    const emailEl = document.getElementById('adminEmailInput');
    const inputEl = document.getElementById('pinInput');
    const modalEl = document.getElementById('pinModal');
    if (!modalEl) return;
    if (errEl) errEl.textContent = '';
    if (emailEl && !emailEl.value) emailEl.value = this._defaultAdminEmail;
    if (inputEl) inputEl.value = '';
    modalEl.classList.add('open');
    setTimeout(() => {
      if (isCloud && emailEl) emailEl.focus();
      else if (inputEl) inputEl.focus();
    }, 80);
  },

  bindEvents() {
    this._bindCloudAuthListener();

    document.getElementById('btnOpenAdminModal').addEventListener('click', () => {
      this.openPinModal().catch(() => {});
    });

    document.getElementById('btnClosePinModal').addEventListener('click', () => {
      document.getElementById('pinModal').classList.remove('open');
    });

    document.getElementById('pinModal').addEventListener('click', (e) => {
      if (e.target.id === 'pinModal') e.currentTarget.classList.remove('open');
    });

    document.getElementById('pinForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const emailEl = document.getElementById('adminEmailInput');
      const passEl = document.getElementById('pinInput');
      const rawInput = (passEl && passEl.value ? passEl.value : '').trim();
      const errEl = document.getElementById('pinError');
      const expectedPin = String((App.state.settings && App.state.settings.pin) || '1234');

      if (window.App && App.cloud && App.cloud.enabled()) {
        let email = (emailEl && emailEl.value ? emailEl.value : this._defaultAdminEmail).trim();
        let password = rawInput;
        if (!emailEl && rawInput.includes('|')) {
          const parts = rawInput.split('|');
          email = parts[0].trim();
          password = parts.slice(1).join('|').trim();
        }
        if (!email || !password) {
          if (errEl) errEl.textContent = 'Nhập đầy đủ email và mật khẩu quản lý';
          return;
        }
        const ok = await App.cloud.signInAdmin(email, password);
        if (ok) {
          document.getElementById('pinModal').classList.remove('open');
          this.showView('orders');
          App.utils.showToast('Đã đăng nhập quản lý');
          return;
        }
        const lastErr = App.cloud.getLastError && App.cloud.getLastError();
        const code = lastErr && lastErr.code ? ` (${lastErr.code})` : '';
        if (errEl) {
          errEl.textContent = `Sai tài khoản/mật khẩu Firebase Auth${code} — thử lại`;
        }
        return;
      }

      if (rawInput === expectedPin) {
        document.getElementById('pinModal').classList.remove('open');
        this.showView('orders');
      } else if (errEl) {
        errEl.textContent = 'Sai mã PIN — vui lòng thử lại';
      }
    });

    document.getElementById('btnBackToCustomer').addEventListener('click', () => this.hideView());
    document.getElementById('btnLockAdmin').addEventListener('click', async () => {
      App.state.isAdminUnlocked = false;
      this._stopBookingsSubscription();
      if (window.App && App.cloud && App.cloud.signOutAdmin) {
        await App.cloud.signOutAdmin().catch(() => {});
      }
      this.hideView();
    });

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.switchTab(btn.dataset.tab));
    });

    document.getElementById('calDateInput').addEventListener('change', (e) => {
      this.calendarDate = e.target.value || App.utils.todayISO(0);
      this.renderCalendar();
    });
    document.getElementById('btnCalPrev').addEventListener('click', () => this.shiftCalDate(-1));
    document.getElementById('btnCalNext').addEventListener('click', () => this.shiftCalDate(1));
    document.getElementById('btnCalToday').addEventListener('click', () => {
      this.calendarDate = App.utils.todayISO(0);
      this.renderCalendar();
    });

    document.getElementById('calGrid').addEventListener('click', (e) => {
      const createBtn = e.target.closest('[data-cal-create]');
      if (createBtn) {
        document.getElementById('noDate').value = this.calendarDate || App.utils.todayISO(0);
        document.getElementById('noTime').value = createBtn.dataset.calCreate;
        document.getElementById('newOrderModal').classList.add('open');
        return;
      }
      const orderBtn = e.target.closest('[data-cal-order]');
      if (orderBtn) {
        const id = orderBtn.dataset.calOrder;
        App.state.quoteOrderId = id;
        this.switchTab('pricing');
        App.pricing.loadOrder(id);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    document.getElementById('statusFilterChips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-filter]');
      if (!btn) return;
      App.state.currentStatusFilter = btn.dataset.filter;
      document.querySelectorAll('#statusFilterChips .chip-btn').forEach((c) => {
        c.classList.toggle('active', c.dataset.filter === App.state.currentStatusFilter);
      });
      this.renderOrders();
    });

    document.getElementById('orderSearch').addEventListener('input', () => this.renderOrders());

    document.getElementById('ordersList').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn || btn.tagName === 'SELECT') return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;
      const idx = App.state.bookings.findIndex((b) => b.id === id);
      if (idx === -1) return;

      if (action === 'remove-img') {
        e.stopPropagation();
        if (App.storage.removeBookingImage(App.state.bookings[idx], Number(btn.dataset.imgIdx))) {
          App.state.bookings[idx].updatedAt = new Date().toISOString();
          App.state.bookings[idx]._dirty = true;
          App.storage.saveJSON(App.KEYS.bookings, App.state.bookings);
          await this._pushBookingCloud(App.state.bookings[idx]);
          this.renderOrders();
          if (App.state.quoteOrderId === id) App.pricing.renderCustomerMeta();
        }
      } else if (action === 'quote') {
        App.state.quoteOrderId = id;
        this.switchTab('pricing');
        App.pricing.loadOrder(id);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (action === 'copy-quote') {
        const b = App.state.bookings[idx];
        if (b.quote && (Number(b.quote.total) > 0 || Number(b.quote.deposit) > 0)) {
          const isDepositOnly = Number(b.quote.total) === 0 && Number(b.quote.deposit) > 0;
          App.utils.copyText(
            App.pricing.buildZaloText(b, b.quote),
            isDepositOnly ? 'Đã copy xác nhận cọc' : 'Đã copy báo giá'
          );
        }
      } else if (action === 'delete') {
        const target = App.state.bookings[idx];
        if (!confirm(`Xóa đơn của ${target.name}?`)) return;
        App.state.bookings.splice(idx, 1);
        App.storage.saveJSON(App.KEYS.bookings, App.state.bookings);
        if (window.App && App.cloud && App.cloud.deleteBooking) {
          const ok = await App.cloud.deleteBooking(id, { date: target.date, time: target.time }).catch(() => false);
          if (!ok && App.utils && App.utils.showToast) {
            App.utils.showToast('Đã xóa ở máy, kiểm tra lại quyền xóa trên Firestore');
          }
        }
        if (App.state.quoteOrderId === id) App.state.quoteOrderId = '';
        this.renderOrders();
        this.renderCalendar();
        if (App.customer && typeof App.customer.renderTimeSlots === 'function') {
          App.customer.renderTimeSlots();
        }
      }
    });

    document.getElementById('ordersList').addEventListener('change', async (e) => {
      if (e.target.dataset.action === 'status') {
        const b = App.state.bookings.find((x) => x.id === e.target.dataset.id);
        if (!b) return;
        b.status = e.target.value;
        b.updatedAt = new Date().toISOString();
        b._dirty = true;
        App.storage.saveJSON(App.KEYS.bookings, App.state.bookings);
        await this._pushBookingCloud(b);
        this.renderOrders();
        this.renderCalendar();
        if (App.customer && typeof App.customer.renderTimeSlots === 'function') {
          App.customer.renderTimeSlots();
        }
        return;
      }

      const uploadMode = e.target.dataset.imgUploadMode;
      if (!uploadMode) return;
      const b = App.state.bookings.find((x) => x.id === e.target.dataset.id);
      const snapshot = Array.prototype.slice.call(e.target.files || []);
      try {
        if (b && await App.storage.updateBookingImages(b, uploadMode, snapshot)) {
          b.updatedAt = new Date().toISOString();
          b._dirty = true;
          App.storage.saveJSON(App.KEYS.bookings, App.state.bookings);
          await this._pushBookingCloud(b);
          this.renderOrders();
          if (App.state.quoteOrderId === b.id) App.pricing.renderCustomerMeta();
        }
      } finally {
        e.target.value = '';
      }
    });

    document.getElementById('btnQuickNewOrder').addEventListener('click', () => {
      document.getElementById('noDate').value = App.utils.todayISO(0);
      document.getElementById('newOrderModal').classList.add('open');
    });

    document.getElementById('btnCloseNewOrder').addEventListener('click', () => {
      document.getElementById('newOrderModal').classList.remove('open');
    });

    document.getElementById('newOrderModal').addEventListener('click', (e) => {
      if (e.target.id === 'newOrderModal') e.currentTarget.classList.remove('open');
    });

    const noDepositEl = document.getElementById('noDeposit');
    if (noDepositEl) {
      noDepositEl.addEventListener('input', (e) => {
        const val = App.utils.parseMoney(e.target.value);
        e.target.value = val ? App.utils.formatNum(val) : '';
      });
    }

    document.getElementById('newOrderForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('noName').value.trim();
      if (!name) return;
      const inputEl = document.getElementById('noImages');
      const files = Array.prototype.slice.call((inputEl && inputEl.files) || [])
        .filter((f) => App.utils.isImageFile(f))
        .slice(0, 4);
      const imgs = [];
      for (const f of files) {
        try { imgs.push(await App.storage.compressImage(f)); } catch (err) {}
      }
      const date = document.getElementById('noDate').value || App.utils.todayISO(0);
      const deposit = App.utils.parseMoney((noDepositEl && noDepositEl.value) || '');
      const initialQuote = deposit > 0
        ? {
            items: [],
            itemsSum: 0,
            lumpSum: 0,
            surcharge: 0,
            discountRaw: 0,
            discountType: 'vnd',
            discountVal: 0,
            total: 0,
            deposit,
            remain: 0,
            overpaid: 0,
            isDepositOnly: true,
            note: '',
            updatedAt: new Date().toISOString()
          }
        : null;

      const nowIso = new Date().toISOString();
      const booking = {
        id: 'bk_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        code: App.utils.genBookingCode(date),
        name,
        phone: document.getElementById('noPhone').value.trim(),
        date,
        time: document.getElementById('noTime').value || '14:00',
        note: document.getElementById('noNote').value.trim(),
        images: imgs,
        samplePending: imgs.length === 0,
        status: deposit > 0 ? 'deposited' : 'waiting',
        quote: initialQuote,
        createdAt: nowIso,
        updatedAt: nowIso,
        _dirty: true
      };
      App.state.bookings.unshift(booking);
      if (App.storage.saveJSON(App.KEYS.bookings, App.state.bookings)) {
        await this._pushBookingCloud(booking);
        document.getElementById('newOrderForm').reset();
        document.getElementById('newOrderModal').classList.remove('open');
        App.state.quoteOrderId = booking.id;
        this.calendarDate = date;
        this.switchTab('pricing');
        App.pricing.loadOrder(booking.id);
        if (deposit > 0) {
          App.utils.showToast(`Đã tạo đơn cọc trước ${App.utils.formatVND(deposit)}`);
        }
      } else {
        App.state.bookings.shift();
      }
    });

    document.getElementById('settingsForm').addEventListener('submit', (e) => {
      e.preventDefault();
      App.state.settings = {
        shopName: document.getElementById('setShopName').value.trim() || App.DEFAULT_SETTINGS.shopName,
        phone: document.getElementById('setPhone').value.trim(),
        fbName: document.getElementById('setFbName').value.trim(),
        fbUrl: document.getElementById('setFbUrl').value.trim(),
        address: document.getElementById('setAddress').value.trim(),
        warranty: document.getElementById('setWarranty').value.trim(),
        bankCode: document.getElementById('setBankCode').value.trim().toUpperCase() || 'BIDV',
        bankNo: App.utils.digitsOnly(document.getElementById('setBankNo').value),
        bankOwner: App.utils.stripAccents(document.getElementById('setBankOwner').value).toUpperCase(),
        pin: document.getElementById('setPin').value.trim() || '1234'
      };
      if (App.storage.saveJSON(App.KEYS.settings, App.state.settings)) {
        App.customer.applyBranding();
        App.utils.showToast('Đã lưu cài đặt');
      }
    });

    document.getElementById('presetPrice').addEventListener('input', (e) => {
      const val = App.utils.parseMoney(e.target.value);
      e.target.value = val ? App.utils.formatNum(val) : '';
    });

    document.getElementById('presetForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const group = document.getElementById('presetGroup').value;
      const name = document.getElementById('presetName').value.trim();
      const price = App.utils.parseMoney(document.getElementById('presetPrice').value);
      if (!name) return App.utils.showToast('Nhập tên dịch vụ');
      App.state.presets.push({ group, name, price });
      if (App.storage.saveJSON(App.KEYS.presets, App.state.presets)) {
        document.getElementById('presetName').value = '';
        document.getElementById('presetPrice').value = '';
        this.renderPresetsTable();
      }
    });

    document.getElementById('presetListWrap').addEventListener('click', (e) => {
      const del = e.target.closest('[data-del-preset]');
      if (!del) return;
      App.state.presets.splice(Number(del.dataset.delPreset), 1);
      App.storage.saveJSON(App.KEYS.presets, App.state.presets);
      this.renderPresetsTable();
    });

    document.getElementById('btnExportData').addEventListener('click', () => {
      const dump = {
        settings: App.state.settings,
        bookings: App.state.bookings,
        presets: App.state.presets,
        exportedAt: new Date().toISOString()
      };
      const url = URL.createObjectURL(new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `nail-backup-${App.utils.todayISO(0)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    document.getElementById('importDataFile').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (parsed.settings && typeof parsed.settings === 'object') {
            App.state.settings = Object.assign({}, App.DEFAULT_SETTINGS, parsed.settings);
            App.storage.saveJSON(App.KEYS.settings, App.state.settings);
          }
          if (Array.isArray(parsed.bookings)) {
            const marked = parsed.bookings.map((b) => Object.assign({}, b, { _dirty: true }));
            App.state.bookings = this._mergeBookings(App.state.bookings, marked);
            App.storage.saveJSON(App.KEYS.bookings, App.state.bookings);
            if (window.App && App.cloud && App.cloud.enabled() && App.cloud.isAdminSignedIn && App.cloud.isAdminSignedIn()) {
              for (const b of App.state.bookings) {
                if (b._dirty) await this._pushBookingCloud(b, false);
              }
              App.storage.saveJSON(App.KEYS.bookings, App.state.bookings);
            }
          }
          if (Array.isArray(parsed.presets)) {
            App.state.presets = parsed.presets;
            App.storage.saveJSON(App.KEYS.presets, App.state.presets);
          }
          App.customer.applyBranding();
          this.fillSettingsForm();
          this.renderPresetsTable();
          this.renderOrders();
          this.renderCalendar();
          App.customer.renderTimeSlots();
          App.utils.showToast('Đã khôi phục dữ liệu');
        } catch (err) {
          App.utils.showToast('File không hợp lệ');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
  }
};