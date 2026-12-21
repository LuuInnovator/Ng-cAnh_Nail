App.customer = {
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

  getBookedTimesForDate(dateStr) {
    const set = new Set();
    if (!dateStr) return set;
    (App.state.bookings || []).forEach((b) => {
      if (b && b.date === dateStr && b.status !== 'cancelled' && b.time) {
        set.add(String(b.time).trim());
      }
    });
    return set;
  },

  renderTimeSlots() {
    const grid = document.getElementById('timeSlotsGrid');
    const summaryEl = document.getElementById('custBookedSummary');
    const dateInput = document.getElementById('custDate');
    const selectedDate = dateInput ? dateInput.value : App.utils.todayISO(0);
    const bookedSet = this.getBookedTimesForDate(selectedDate);

    if (bookedSet.has(App.state.selectedSlot)) {
      App.state.selectedSlot = '';
    }

    if (grid) {
      grid.innerHTML = App.TIME_SLOTS.map((slot) => {
        const isBooked = bookedSet.has(slot);
        const isActive = !isBooked && App.state.selectedSlot === slot;
        return `
          <button
            type="button"
            class="slot-btn ${isActive ? 'active' : ''} ${isBooked ? 'is-booked' : ''}"
            data-slot="${slot}"
            ${isBooked ? 'disabled aria-disabled="true"' : ''}
          >
            <span>${slot}</span>
            ${isBooked ? '<small class="slot-tag">Đã đặt</small>' : ''}
          </button>
        `;
      }).join('');
    }

    if (summaryEl) {
      const bookedList = Array.from(bookedSet).sort();
      if (!bookedList.length) {
        summaryEl.innerHTML = `<span class="muted">Ngày <strong>${App.utils.escapeHtml(App.utils.formatDateVN(selectedDate))}</strong>: tất cả khung giờ đang trống.</span>`;
      } else {
        summaryEl.innerHTML = `
          <div class="booked-summary-title">Ngày ${App.utils.escapeHtml(App.utils.formatDateVN(selectedDate))} đã đặt (${bookedList.length} khung giờ):</div>
          <div class="booked-summary-chips">
            ${bookedList.map((t) => `<span class="booked-time-pill">${App.utils.escapeHtml(t)}</span>`).join('')}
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

  buildZaloMessage(b) {
    const lines = [
      `Đặt lịch giữ chỗ ${App.state.settings.shopName}:`,
      `Mã: ${b.code}`,
      `Khách: ${b.name}`,
      `SĐT: ${b.phone}`,
      `Lịch: ${b.time} - ${App.utils.formatDateVN(b.date)}`
    ];
    if (b.note) lines.push(`Ghi chú: ${b.note}`);
    if (b.images.length) {
      lines.push(`Kèm ${b.images.length} ảnh mẫu.`);
    } else {
      lines.push('Mẫu nail: Gửi sau qua Zalo.');
    }
    return lines.join('\n');
  },

  showConfirmation(b) {
    App.state.lastSubmittedBooking = b;
    document.getElementById('bookingFormCard').classList.add('hidden');
    document.getElementById('bookingConfirmCard').classList.remove('hidden');
    document.getElementById('confirmCode').textContent = b.code;

    const rows = [
      ['Khách hàng', b.name],
      ['SĐT / Zalo', b.phone],
      ['Lịch hẹn', `${b.time} • ${App.utils.formatDateVN(b.date)}`],
      ['Ảnh mẫu', b.images.length ? `${b.images.length} ảnh` : 'Gửi sau qua Zalo']
    ];
    if (b.note) rows.push(['Ghi chú', b.note]);

    document.getElementById('confirmSummary').innerHTML = rows
      .map(([k, v]) => `<li><span>${App.utils.escapeHtml(k)}</span><span>${App.utils.escapeHtml(v)}</span></li>`)
      .join('');

    document.getElementById('confirmThumbs').innerHTML = b.images
      .map((src, i) => `<div class="thumb-item"><img src="${src}" alt="Mẫu ${i + 1}" data-zoom-src="${src}" /></div>`)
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
      const btn = e.target.closest('[data-slot]');
      if (!btn || btn.disabled || btn.classList.contains('is-booked')) return;
      App.state.selectedSlot = btn.dataset.slot;
      document.getElementById('custCustomTime').value = '';
      this.renderTimeSlots();
    });

    document.getElementById('custCustomTime').addEventListener('input', (e) => {
      if (!e.target.value) return;
      App.state.selectedSlot = e.target.value;
      document.querySelectorAll('.slot-btn').forEach((b) => b.classList.remove('active'));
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

    document.getElementById('bookingForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('custName').value.trim();
      const phone = document.getElementById('custPhone').value.trim();
      const date = document.getElementById('custDate').value;
      const time = document.getElementById('custCustomTime').value || App.state.selectedSlot;
      const note = document.getElementById('custNote').value.trim();

      if (!name || !phone) return App.utils.showToast('Nhập họ tên và SĐT');
      if (!date || !time) return App.utils.showToast('Chọn ngày và giờ hẹn');

      const bookedSet = this.getBookedTimesForDate(date);
      if (bookedSet.has(String(time).trim())) {
        return App.utils.showToast(`Khung giờ ${time} ngày ${App.utils.formatDateVN(date)} đã có khách đặt, vui lòng chọn giờ khác`);
      }

      const imgs = App.state.customerImages.slice();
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
        quote: null,
        createdAt: new Date().toISOString()
      };

      App.state.bookings.unshift(booking);
      if (!App.storage.saveJSON(App.KEYS.bookings, App.state.bookings)) {
        App.state.bookings.shift();
        return;
      }
      this.renderTimeSlots();
      this.showConfirmation(booking);
      App.utils.showToast('Đặt lịch thành công');
    });

    document.getElementById('btnCopyCustomerZalo').addEventListener('click', () => {
      if (!App.state.lastSubmittedBooking) return;
      App.utils.copyText(this.buildZaloMessage(App.state.lastSubmittedBooking), 'Đã copy tin nhắn');
    });

    document.getElementById('btnNewBooking').addEventListener('click', () => {
      document.getElementById('bookingConfirmCard').classList.add('hidden');
      document.getElementById('bookingFormCard').classList.remove('hidden');
      this.renderTimeSlots();
    });
  }
};