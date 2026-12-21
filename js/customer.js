App.customer = {
  _slotsUnsub: null,
  _slotsDate: '',
  _submitting: false,
  _slotsLoadError: false,
  _pendingBooking: null,
  _depositProofDataUrl: '',

  getDefaultDeposit() {
    const s = App.state.settings || App.DEFAULT_SETTINGS || {};
    const val = Number(s.defaultDeposit ?? s.depositAmount ?? 50000);
    return Number.isFinite(val) && val >= 0 ? Math.round(val) : 50000;
  },

  getDepositAmount(b) {
    if (b && b.quote && b.quote.deposit !== undefined && b.quote.deposit !== null && b.quote.deposit !== '') {
      const qd = Number(b.quote.deposit);
      if (Number.isFinite(qd) && qd >= 0) return Math.round(qd);
    }
    if (b && b.deposit !== undefined && b.deposit !== null && b.deposit !== '') {
      const bd = Number(b.deposit);
      if (Number.isFinite(bd) && bd >= 0) return Math.round(bd);
    }
    return this.getDefaultDeposit();
  },

  formatMoney(n) {
    const num = Number(n);
    if (!Number.isFinite(num)) return '';
    return num.toLocaleString('vi-VN') + 'đ';
  },

  applyBranding() {
    const s = App.state.settings || App.DEFAULT_SETTINGS;
    const phoneClean = App.utils.cleanPhoneForLink(s.phone);
    document.title = s.shopName;

    const monogramEl = document.getElementById('custMonogram');
    const shopNameEl = document.getElementById('custShopName');
    const adminTitleEl = document.getElementById('adminShopTitle');
    if (monogramEl) monogramEl.textContent = App.utils.monogramOf(s.shopName);
    if (shopNameEl) shopNameEl.textContent = s.shopName;
    if (adminTitleEl) adminTitleEl.textContent = s.shopName;

    const warrantyEl = document.getElementById('custWarrantyText');
    if (warrantyEl) {
      warrantyEl.textContent = s.warranty || '';
      warrantyEl.classList.toggle('hidden', !s.warranty);
    }

    const contactRow = document.getElementById('confirmContactRow');
    const zaloBtn = document.getElementById('btnOpenShopZalo');
    const callBtn = document.getElementById('btnCallShop');
    if (contactRow) contactRow.classList.toggle('hidden', !phoneClean);
    if (zaloBtn) zaloBtn.href = phoneClean ? `https://zalo.me/${phoneClean}` : '#';
    if (callBtn) callBtn.href = phoneClean ? `tel:${phoneClean}` : '#';

    const footerLinks = document.getElementById('footerLinks');
    if (footerLinks) {
      const links = [];
      if (s.phone) {
        links.push(`<a href="tel:${App.utils.escapeHtml(phoneClean)}">${App.utils.escapeHtml(s.phone)}</a>`);
        links.push(`<a href="https://zalo.me/${App.utils.escapeHtml(phoneClean)}" target="_blank" rel="noopener">Zalo</a>`);
      }
      if (s.fbName) {
        links.push(s.fbUrl
          ? `<a href="${App.utils.escapeHtml(s.fbUrl)}" target="_blank" rel="noopener">${App.utils.escapeHtml(s.fbName)}</a>`
          : `<span>${App.utils.escapeHtml(s.fbName)}</span>`);
      }
      footerLinks.innerHTML = links.join('');
    }

    const addrEl = document.getElementById('footerAddress');
    if (addrEl) {
      addrEl.textContent = s.address || '';
      addrEl.classList.toggle('hidden', !s.address);
    }
  },

  getActiveBookingsForDate(dateStr) {
    if (!dateStr) return [];
    const localRows = (App.state.bookings || []).filter(
      (b) => b && b.date === dateStr && b.status !== 'cancelled'
    );
    const cloudSlots = Array.isArray(App.state.publicSlotsByDate) ? App.state.publicSlotsByDate : [];
    const matchedCloud = cloudSlots.filter((s) => s && s.date === dateStr && s.status !== 'cancelled');
    if (!matchedCloud.length) return localRows;

    const map = new Map();
    localRows.forEach((b) => map.set(String(b.id || `${b.date}_${b.time}`), b));
    matchedCloud.forEach((s) => {
      const key = String(s.bookingId || s.id || `${s.date}_${s.time}`);
      if (!map.has(key)) map.set(key, { id: key, date: s.date, time: s.time, status: s.status || 'booked' });
    });
    return Array.from(map.values());
  },

  getBookedTimesForDate(dateStr) {
    const set = new Set();
    this.getActiveBookingsForDate(dateStr).forEach((b) => {
      if (b.time) set.add(String(b.time).trim());
    });
    return set;
  },

  getSessionLoad(bookings) {
    const loads = { morning: 0, afternoon: 0, evening: 0 };
    bookings.forEach((b) => {
      const t = String(b.time || '');
      const hour = parseInt(t.split(':')[0], 10);
      if (Number.isNaN(hour)) return;
      if (hour < 12) loads.morning++;
      else if (hour < 17) loads.afternoon++;
      else loads.evening++;
    });
    return loads;
  },

  loadLabel(count) {
    if (count === 0) return 'Còn nhiều chỗ';
    if (count <= 2) return 'Còn chỗ';
    return 'Hơi đông';
  },

  timeMatchesSession(timeStr, sessionKey) {
    const hour = parseInt(String(timeStr || '').split(':')[0], 10);
    if (Number.isNaN(hour)) return false;
    if (sessionKey === 'morning') return hour < 12;
    if (sessionKey === 'afternoon') return hour >= 12 && hour < 17;
    if (sessionKey === 'evening') return hour >= 17;
    return false;
  },

  subscribeSlotsForDate(dateStr) {
    if (!dateStr || !window.App || !App.cloud || !App.cloud.enabled()) return;
    if (this._slotsUnsub && this._slotsDate === dateStr) return;
    if (this._slotsUnsub) {
      try { this._slotsUnsub(); } catch (_) {}
      this._slotsUnsub = null;
    }
    this._slotsDate = dateStr;
    this._slotsLoadError = false;

    if (App.cloud.subscribePublicSlotsByDate) {
      this._slotsUnsub = App.cloud.subscribePublicSlotsByDate(
        dateStr,
        (rows) => {
          if (this._slotsDate !== dateStr) return;
          this._slotsLoadError = false;
          App.state.publicSlotsByDate = Array.isArray(rows) ? rows : [];
          this.renderTimeSlots();
        },
        () => {
          if (this._slotsDate !== dateStr) return;
          this._slotsLoadError = true;
          this.renderTimeSlots();
        }
      );
    } else if (App.cloud.pullPublicSlotsByDate) {
      App.cloud.pullPublicSlotsByDate(dateStr).then((rows) => {
        if (this._slotsDate !== dateStr) return;
        if (rows === null) {
          this._slotsLoadError = true;
        } else {
          this._slotsLoadError = false;
          App.state.publicSlotsByDate = rows;
        }
        this.renderTimeSlots();
      }).catch(() => {
        if (this._slotsDate !== dateStr) return;
        this._slotsLoadError = true;
        this.renderTimeSlots();
      });
    }
  },

  renderTimeSlots() {
    const grid = document.getElementById('timeSlotsGrid');
    const summaryEl = document.getElementById('custBookedSummary');
    const dateInput = document.getElementById('custDate');
    const customTime = document.getElementById('custCustomTime');
    const selectedDate = dateInput ? dateInput.value : App.utils.todayISO(0);
    this.subscribeSlotsForDate(selectedDate);

    const dayBookings = this.getActiveBookingsForDate(selectedDate);
    const loads = this.getSessionLoad(dayBookings);

    const sessions = [
      { key: 'morning', label: 'Buổi sáng', range: 'Trước 12:00', defaultTime: '09:30', count: loads.morning },
      { key: 'afternoon', label: 'Buổi chiều', range: '12:00 – 17:00', defaultTime: '14:00', count: loads.afternoon },
      { key: 'evening', label: 'Buổi tối', range: 'Sau 17:00', defaultTime: '18:30', count: loads.evening }
    ];

    if (grid) {
      grid.className = 'slots-grid sessions-grid';
      grid.innerHTML = sessions.map((s) => {
        const isActive = App.state.selectedSession === s.key;
        return `
          <button
            type="button"
            class="session-card ${isActive ? 'active' : ''}"
            data-session="${s.key}"
            data-default-time="${s.defaultTime}"
          >
            <div class="session-title">${s.label}</div>
            <div class="session-range">${s.range}</div>
            <div class="session-load">${this.loadLabel(s.count)} (${s.count} lịch)</div>
          </button>
        `;
      }).join('');
    }

    if (customTime) {
      customTime.classList.remove('custom-time');
      customTime.classList.add('session-time-input');
      if (!customTime.value && App.state.selectedSlot) {
        customTime.value = App.state.selectedSlot;
      }
    }

    if (summaryEl) {
      const dateVN = App.utils.formatDateVN(selectedDate);
      if (this._slotsLoadError && !dayBookings.length) {
        summaryEl.innerHTML = `Chưa tải được lịch trống ngày <strong>${App.utils.escapeHtml(dateVN)}</strong> (kiểm tra mạng hoặc thử tải lại trang).`;
      } else if (!dayBookings.length) {
        summaryEl.innerHTML = `Ngày <strong>${App.utils.escapeHtml(dateVN)}</strong>: hiện chưa có lịch nhận, bạn chọn giờ mong muốn bên dưới nhé.`;
      } else {
        const times = dayBookings
          .map((b) => String(b.time || '').trim())
          .filter(Boolean)
          .sort();
        summaryEl.innerHTML = `
          <div class="booked-summary-title">Ngày ${App.utils.escapeHtml(dateVN)} đã nhận ${dayBookings.length} lịch (tiệm tự sắp xếp khoảng cách làm móng):</div>
          <div class="booked-summary-chips">
            ${times.map((t) => `<span class="booked-time-pill">${App.utils.escapeHtml(t)}</span>`).join('')}
          </div>
        `;
      }
    }
  },

  syncQuickDateButtons() {
    const dateInput = document.getElementById('custDate');
    if (!dateInput) return;
    const val = dateInput.value;
    document.querySelectorAll('[data-quick-date]').forEach((btn) => {
      btn.classList.toggle('active', val === App.utils.todayISO(Number(btn.dataset.quickDate)));
    });
  },

  renderThumbs() {
    const grid = document.getElementById('custThumbGrid');
    if (!grid) return;
    grid.innerHTML = App.state.customerImages.map((src, idx) => `
      <div class="thumb-item">
        <img src="${src}" alt="Mẫu ${idx + 1}" data-zoom-src="${src}" />
        <button type="button" class="thumb-remove" data-rm-cust-img="${idx}" aria-label="Xóa">×</button>
      </div>
    `).join('');
  },

  async handleFiles(rawFiles) {
    const list = Array.prototype.slice.call(rawFiles || []);
    if (!list.length) return;
    const files = list.filter((f) => App.utils.isImageFile(f));
    if (!files.length) {
      App.utils.showToast('Vui lòng chọn file ảnh (JPG, PNG, WEBP)');
      return;
    }
    const remain = 4 - App.state.customerImages.length;
    if (remain <= 0) {
      App.utils.showToast('Tối đa 4 ảnh');
      return;
    }
    let added = 0;
    let failed = 0;
    for (const file of files.slice(0, remain)) {
      try {
        const dataUrl = await App.storage.compressImage(file);
        App.state.customerImages.push(dataUrl);
        added++;
      } catch (e) {
        failed++;
      }
    }
    if (added > 0) {
      const sendLaterEl = document.getElementById('custSendLater');
      if (sendLaterEl) sendLaterEl.checked = false;
    }
    this.renderThumbs();
    if (added > 0 && failed > 0) {
      App.utils.showToast(`Đã tải ${added} ảnh, lỗi ${failed} ảnh`);
    } else if (failed > 0) {
      App.utils.showToast('Không xử lý được ảnh (nếu dùng iPhone hãy chuyển sang JPG/PNG)');
    }
  },

  // --- BƯỚC 2: MODAL THANH TOÁN CỌC TRƯỚC KHI GỬI ĐƠN ---
  closeDepositModal() {
    const modal = document.getElementById('depositPaymentModal');
    if (modal) modal.remove();
    this._pendingBooking = null;
    this._depositProofDataUrl = '';
  },

  openDepositModal(booking) {
    this.closeDepositModal();
    this._pendingBooking = booking;
    this._depositProofDataUrl = '';

    const s = App.state.settings || App.DEFAULT_SETTINGS || {};
    const deposit = this.getDepositAmount(booking);
    const qrSrc = s.qrUrl || s.qrImage || '';
    const bankName = s.bankName || '';
    const bankAccount = s.bankAccount || '';
    const bankOwner = s.bankOwner || '';
    const phone = s.phone || '';

    const modal = document.createElement('div');
    modal.id = 'depositPaymentModal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(32,20,17,.62);display:flex;align-items:center;justify-content:center;padding:14px;overflow-y:auto;';

    const qrBlock = qrSrc
      ? `<div style="text-align:center;margin:10px 0;"><img src="${App.utils.escapeHtml(qrSrc)}" alt="Mã QR chuyển khoản cọc" style="max-width:210px;width:100%;border-radius:12px;border:1px solid #eadfd9;background:#fff;padding:6px;" /></div>`
      : '';

    const bankDetails = [];
    if (bankName) bankDetails.push(`Ngân hàng: <strong>${App.utils.escapeHtml(bankName)}</strong>`);
    if (bankAccount) bankDetails.push(`STK: <strong>${App.utils.escapeHtml(bankAccount)}</strong>`);
    if (bankOwner) bankDetails.push(`Chủ TK: <strong>${App.utils.escapeHtml(bankOwner)}</strong>`);
    if (!bankDetails.length && phone) {
      bankDetails.push(`Liên hệ Zalo/SĐT để lấy STK/QR: <strong>${App.utils.escapeHtml(phone)}</strong>`);
    }

    modal.innerHTML = `
      <div style="width:100%;max-width:440px;background:#fff;border-radius:18px;padding:18px;box-shadow:0 16px 40px rgba(0,0,0,.22);color:#3d2b26;font-family:inherit;max-height:92vh;overflow-y:auto;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
          <h3 style="margin:0;font-size:18px;">Đặt cọc để gửi đơn</h3>
          <button type="button" id="btnCloseDepositModal" style="border:none;background:#f3ece8;color:#5f3f36;width:30px;height:30px;border-radius:50%;font-size:18px;cursor:pointer;">×</button>
        </div>

        <div style="padding:10px 12px;border-radius:12px;background:#faf4f0;font-size:13.5px;line-height:1.55;">
          <div>Mã đơn: <strong>${App.utils.escapeHtml(booking.code)}</strong></div>
          <div>Số tiền cọc: <strong style="color:#a64438;font-size:16px;">${App.utils.escapeHtml(this.formatMoney(deposit))}</strong></div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:2px;">
            <span>Nội dung CK: <strong>${App.utils.escapeHtml(booking.code)}</strong></span>
            <button type="button" id="btnCopyDepositCode" style="border:1px solid #d9c5bc;background:#fff;color:#5f3f36;padding:3px 8px;border-radius:8px;font-size:12px;cursor:pointer;">Copy mã</button>
          </div>
          ${bankDetails.length ? `<div style="margin-top:6px;padding-top:6px;border-top:1px dashed #e2d4cc;">${bankDetails.join('<br>')}</div>` : ''}
        </div>

        ${qrBlock}

        <div style="margin:12px 0;padding:11px 12px;border-radius:12px;background:#fff1f0;border:1px solid #ffa39e;color:#820014;font-size:13px;line-height:1.5;">
          <strong>⚠️ Cảnh báo quan trọng:</strong><br>
          Tiền cọc sẽ được trừ thẳng vào hóa đơn khi làm. <strong>Nếu không đến đúng hẹn, lịch sẽ bị hủy và không được hoàn tiền cọc.</strong>
        </div>

        <div style="margin-bottom:12px;">
          <label style="display:block;font-size:13px;font-weight:600;margin-bottom:6px;">Ảnh chụp bill chuyển khoản (không bắt buộc):</label>
          <input type="file" id="depositProofInput" accept="image/*" style="width:100%;font-size:13px;" />
          <div id="depositProofPreview" style="margin-top:8px;"></div>
        </div>

        <label style="display:flex;align-items:flex-start;gap:8px;font-size:13px;line-height:1.45;margin-bottom:14px;cursor:pointer;">
          <input type="checkbox" id="depositAgreeCheck" style="margin-top:3px;width:16px;height:16px;flex-shrink:0;" />
          <span>Tôi đã chuyển khoản cọc <strong>${App.utils.escapeHtml(this.formatMoney(deposit))}</strong> và đồng ý nếu không đến sẽ bị hủy lịch, không hoàn tiền cọc.</span>
        </label>

        <div style="display:flex;gap:10px;">
          <button type="button" id="btnCancelDeposit" style="flex:1;padding:11px 12px;border-radius:12px;border:1px solid #dfd2cb;background:#fff;color:#5f3f36;font-weight:600;cursor:pointer;">Quay lại</button>
          <button type="button" id="btnConfirmDepositSend" disabled style="flex:1.6;padding:11px 12px;border-radius:12px;border:none;background:#a66c5f;color:#fff;font-weight:700;cursor:pointer;opacity:0.55;">Xác nhận &amp; Gửi đơn</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const agreeCheck = document.getElementById('depositAgreeCheck');
    const sendBtn = document.getElementById('btnConfirmDepositSend');
    const proofInput = document.getElementById('depositProofInput');
    const proofPreview = document.getElementById('depositProofPreview');

    document.getElementById('btnCloseDepositModal').addEventListener('click', () => this.closeDepositModal());
    document.getElementById('btnCancelDeposit').addEventListener('click', () => this.closeDepositModal());
    document.getElementById('btnCopyDepositCode').addEventListener('click', () => {
      App.utils.copyText(booking.code, 'Đã copy mã chuyển khoản');
    });

    agreeCheck.addEventListener('change', () => {
      sendBtn.disabled = !agreeCheck.checked;
      sendBtn.style.opacity = agreeCheck.checked ? '1' : '0.55';
    });

    proofInput.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) {
        this._depositProofDataUrl = '';
        proofPreview.innerHTML = '';
        return;
      }
      if (!App.utils.isImageFile(file)) {
        App.utils.showToast('Vui lòng chọn file ảnh bill');
        e.target.value = '';
        return;
      }
      try {
        const dataUrl = await App.storage.compressImage(file);
        this._depositProofDataUrl = dataUrl;
        proofPreview.innerHTML = `<img src="${dataUrl}" alt="Bill chuyển khoản" style="max-height:110px;border-radius:8px;border:1px solid #eadfd9;" />`;
      } catch (_) {
        App.utils.showToast('Không đọc được ảnh bill');
      }
    });

    sendBtn.addEventListener('click', async () => {
      if (!agreeCheck.checked || this._submitting) return;
      const bk = this._pendingBooking;
      if (!bk) return;

      const proof = this._depositProofDataUrl;
      if (proof && bk.images.length < 4) {
        bk.images.push(proof);
        bk.note = bk.note ? `${bk.note} (Kèm ảnh bill cọc)` : 'Kèm ảnh bill cọc';
      }
      bk.depositPaidClaim = true;
      bk.depositClaimedAt = new Date().toISOString();

      await this.submitBookingToCloud(bk, sendBtn);
    });
  },

  async submitBookingToCloud(booking, triggerBtn) {
    if (this._submitting) return;
    this._submitting = true;
    const originalText = triggerBtn ? triggerBtn.textContent : 'Xác nhận & Gửi đơn';
    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.textContent = 'Đang gửi đơn...';
    }

    try {
      App.state.bookings.unshift(booking);
      if (!App.storage.saveJSON(App.KEYS.bookings, App.state.bookings)) {
        App.state.bookings.shift();
        return;
      }

      let cloudOk = false;
      if (App.cloud && App.cloud.enabled()) {
        cloudOk = await App.cloud.upsertBooking(booking).catch(() => false);
        booking._dirty = !cloudOk;
        App.storage.saveJSON(App.KEYS.bookings, App.state.bookings);
      }

      this.closeDepositModal();
      this.renderTimeSlots();
      this.showConfirmation(booking);
      if (App.cloud && App.cloud.enabled() && !cloudOk) {
        App.utils.showToast('Chưa gửi được lên cloud — hãy copy tin nhắn gửi Zalo tiệm');
      } else {
        App.utils.showToast('Đã gửi đơn chờ tiệm xác nhận cọc');
      }
    } finally {
      this._submitting = false;
      if (triggerBtn) {
        triggerBtn.disabled = false;
        triggerBtn.textContent = originalText;
      }
    }
  },

  buildZaloMessage(b) {
    const deposit = this.getDepositAmount(b);
    const lines = [
      `Đặt lịch giữ chỗ ${App.state.settings.shopName}:`,
      `Mã: ${b.code}`,
      `Khách: ${b.name}`,
      `SĐT: ${b.phone}`,
      `Lịch: ${b.time} - ${App.utils.formatDateVN(b.date)}`
    ];
    if (b.note) lines.push(`Ghi chú: ${b.note}`);
    if (b.images.length) {
      lines.push(`Kèm ${b.images.length} ảnh mẫu/bill.`);
    } else {
      lines.push('Mẫu nail: Gửi sau qua Zalo.');
    }
    if (deposit > 0) {
      lines.push(`Tiền cọc giữ chỗ: ${this.formatMoney(deposit)} (Nội dung CK: ${b.code}).`);
      lines.push('Lưu ý: Không đến đúng hẹn sẽ bị hủy lịch và không được hoàn tiền cọc.');
    }
    const trackUrl = App.cloud && App.cloud.getTrackingUrl ? App.cloud.getTrackingUrl(b.id) : '';
    if (trackUrl && !b._dirty) {
      lines.push(`Link xem báo giá & chốt lịch: ${trackUrl}`);
    }
    return lines.join('\n');
  },

  showDepositWarningBox(b) {
    const confirmCard = document.getElementById('bookingConfirmCard');
    if (!confirmCard) return;

    const oldBox = document.getElementById('confirmDepositWarningBox');
    if (oldBox) oldBox.remove();

    const deposit = this.getDepositAmount(b);
    if (deposit <= 0) return;

    const box = document.createElement('div');
    box.id = 'confirmDepositWarningBox';
    box.style.cssText = 'margin:14px 0;padding:12px 14px;border-radius:12px;background:#fff1f0;border:1px solid #ffa39e;color:#820014;font-size:13.5px;line-height:1.5;';
    box.innerHTML = `
      <div style="font-weight:700;margin-bottom:4px;">⚠️ Tiền cọc giữ lịch: ${App.utils.escapeHtml(this.formatMoney(deposit))}</div>
      <div>Nội dung chuyển khoản: <strong>${App.utils.escapeHtml(b.code)}</strong></div>
      <div style="margin-top:4px;">Tiền cọc được trừ thẳng vào hóa đơn khi làm. <strong>Nếu khách không đến đúng hẹn, lịch sẽ bị hủy và không được hoàn lại tiền cọc.</strong></div>
    `;

    const summaryEl = document.getElementById('confirmSummary');
    if (summaryEl && summaryEl.parentNode) {
      summaryEl.parentNode.insertBefore(box, summaryEl.nextSibling);
    } else {
      confirmCard.appendChild(box);
    }
  },

  showConfirmation(b) {
    App.state.lastSubmittedBooking = b;
    document.getElementById('bookingFormCard').classList.add('hidden');
    document.getElementById('bookingConfirmCard').classList.remove('hidden');
    document.getElementById('confirmCode').textContent = b.code;

    const deposit = this.getDepositAmount(b);
    const rows = [
      ['Khách hàng', b.name],
      ['SĐT / Zalo', b.phone],
      ['Lịch hẹn', `${b.time} • ${App.utils.formatDateVN(b.date)}`],
      ['Ảnh đính kèm', b.images.length ? `${b.images.length} ảnh` : 'Gửi sau qua Zalo']
    ];
    if (deposit > 0) rows.push(['Tiền cọc giữ chỗ', this.formatMoney(deposit)]);
    if (b.note) rows.push(['Ghi chú', b.note]);
    if (b._dirty) {
      rows.push(['Trạng thái', 'Chưa đồng bộ mạng — vui lòng gửi tin Zalo cho tiệm để giữ lịch']);
    }

    const summaryEl = document.getElementById('confirmSummary');
    let html = rows
      .map(([k, v]) => `<li><span>${App.utils.escapeHtml(k)}</span><span>${App.utils.escapeHtml(v)}</span></li>`)
      .join('');

    const trackUrl = App.cloud && App.cloud.getTrackingUrl ? App.cloud.getTrackingUrl(b.id) : '';
    if (trackUrl && !b._dirty) {
      html += `<li><span>Theo dõi đơn</span><span><a href="${App.utils.escapeHtml(trackUrl)}" target="_blank" rel="noopener">Xem báo giá &amp; trạng thái</a></span></li>`;
    }

    summaryEl.innerHTML = html;
    this.showDepositWarningBox(b);

    document.getElementById('confirmThumbs').innerHTML = b.images
      .map((src, i) => `<div class="thumb-item"><img src="${src}" alt="Ảnh ${i + 1}" data-zoom-src="${src}" /></div>`)
      .join('');

    window.scrollTo({ top: 0, behavior: 'smooth' });
  },

  bindEvents() {
    document.getElementById('custDate').value = App.utils.todayISO(0);
    this.syncQuickDateButtons();
    this.renderTimeSlots();

    document.querySelectorAll('[data-quick-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('custDate').value = App.utils.todayISO(Number(btn.dataset.quickDate));
        this.syncQuickDateButtons();
        this.renderTimeSlots();
      });
    });

    document.getElementById('custDate').addEventListener('change', () => {
      this.syncQuickDateButtons();
      this.renderTimeSlots();
    });

    document.getElementById('timeSlotsGrid').addEventListener('click', (e) => {
      const card = e.target.closest('[data-session]');
      if (!card) return;
      const sessionKey = card.dataset.session;
      const defaultTime = card.dataset.defaultTime || '14:00';
      App.state.selectedSession = sessionKey;

      const customTime = document.getElementById('custCustomTime');
      if (customTime) {
        if (!customTime.value || !this.timeMatchesSession(customTime.value, sessionKey)) {
          customTime.value = defaultTime;
        }
        App.state.selectedSlot = customTime.value;
      } else {
        App.state.selectedSlot = defaultTime;
      }
      this.renderTimeSlots();
    });

    document.getElementById('custCustomTime').addEventListener('input', (e) => {
      if (!e.target.value) return;
      const val = e.target.value;
      App.state.selectedSlot = val;
      const hour = parseInt(val.split(':')[0], 10);
      if (!Number.isNaN(hour)) {
        App.state.selectedSession = hour < 12 ? 'morning' : (hour < 17 ? 'afternoon' : 'evening');
        this.renderTimeSlots();
      }
    });

    const uploadZone = document.getElementById('uploadZone');
    const fileInput = document.getElementById('custImages');
    if (fileInput) {
      fileInput.addEventListener('change', async (e) => {
        const snapshot = Array.prototype.slice.call(e.target.files || []);
        try {
          await this.handleFiles(snapshot);
        } finally {
          e.target.value = '';
        }
      });
    }
    if (uploadZone) {
      ['dragenter', 'dragover'].forEach((ev) => {
        uploadZone.addEventListener(ev, (e) => {
          e.preventDefault();
          uploadZone.classList.add('dragover');
        });
      });
      ['dragleave', 'drop'].forEach((ev) => {
        uploadZone.addEventListener(ev, (e) => {
          e.preventDefault();
          uploadZone.classList.remove('dragover');
        });
      });
      uploadZone.addEventListener('drop', (e) => {
        e.preventDefault();
        const dtFiles = e.dataTransfer ? Array.prototype.slice.call(e.dataTransfer.files || []) : [];
        this.handleFiles(dtFiles);
      });
    }

    document.getElementById('custThumbGrid').addEventListener('click', (e) => {
      const rm = e.target.closest('[data-rm-cust-img]');
      if (!rm) return;
      App.state.customerImages.splice(Number(rm.dataset.rmCustImg), 1);
      this.renderThumbs();
    });

    document.getElementById('bookingForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (this._submitting) return;

      const name = document.getElementById('custName').value.trim();
      const phone = document.getElementById('custPhone').value.trim();
      const date = document.getElementById('custDate').value;
      const customVal = document.getElementById('custCustomTime').value;
      const time = customVal || App.state.selectedSlot || '14:00';
      const note = document.getElementById('custNote').value.trim();

      if (!name || !phone) return App.utils.showToast('Nhập họ tên và SĐT');
      if (!date) return App.utils.showToast('Chọn ngày hẹn');

      const nowIso = new Date().toISOString();
      const imgs = App.state.customerImages.slice();
      const defaultDeposit = this.getDefaultDeposit();
      const booking = {
        id: 'bk_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        code: App.utils.genBookingCode(date),
        name,
        phone,
        date,
        time,
        note,
        images: imgs,
        samplePending: imgs.length === 0,
        status: 'waiting',
        deposit: defaultDeposit,
        quote: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        _dirty: true
      };

      // Nếu có tiền cọc -> bắt buộc qua bước chuyển khoản cọc trước khi gửi đơn
      if (defaultDeposit > 0) {
        this.openDepositModal(booking);
        return;
      }

      const submitBtn = e.target.querySelector('button[type="submit"]');
      await this.submitBookingToCloud(booking, submitBtn);
    });

    document.getElementById('btnCopyCustomerZalo').addEventListener('click', () => {
      if (!App.state.lastSubmittedBooking) return;
      App.utils.copyText(this.buildZaloMessage(App.state.lastSubmittedBooking), 'Đã copy tin nhắn');
    });

    document.getElementById('btnNewBooking').addEventListener('click', () => {
      App.state.customerImages = [];
      this.renderThumbs();
      document.getElementById('bookingForm').reset();
      document.getElementById('custDate').value = App.utils.todayISO(0);
      this.syncQuickDateButtons();
      document.getElementById('bookingConfirmCard').classList.add('hidden');
      document.getElementById('bookingFormCard').classList.remove('hidden');
      this.renderTimeSlots();
    });
  }
};