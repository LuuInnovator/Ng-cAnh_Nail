App.pricing = {
  populateOrderSelect() {
    const sel = document.getElementById('quoteOrderSelect');
    const opts = ['<option value="">-- Tính nhanh --</option>'];
    App.state.bookings.forEach((b) => {
      const qTotal = b.quote ? Number(b.quote.total) || 0 : 0;
      const qDep = b.quote ? Number(b.quote.deposit) || 0 : 0;
      const priceTag = qTotal > 0
        ? ` (${App.utils.formatVND(qTotal)})`
        : (qDep > 0 ? ` (Cọc ${App.utils.formatVND(qDep)})` : '');
      opts.push(`<option value="${App.utils.escapeHtml(b.id)}">${App.utils.escapeHtml(b.code)} • ${App.utils.escapeHtml(b.name)} • ${App.utils.escapeHtml(b.time)}${priceTag}</option>`);
    });
    sel.innerHTML = opts.join('');
    if (App.state.quoteOrderId && App.state.bookings.some((b) => b.id === App.state.quoteOrderId)) {
      sel.value = App.state.quoteOrderId;
    } else {
      App.state.quoteOrderId = '';
      sel.value = '';
    }
    this.renderCustomerMeta();
  },

  renderCustomerMeta() {
    const box = document.getElementById('quoteCustomerMeta');
    const b = App.state.bookings.find((x) => x.id === App.state.quoteOrderId);
    if (!b) {
      box.classList.add('hidden');
      box.innerHTML = '';
      return;
    }
    const imgs = Array.isArray(b.images) ? b.images : [];
    const updatedTxt = b.sampleUpdatedAt ? App.utils.formatShortDateTime(b.sampleUpdatedAt) : '';
    const changeCount = Number(b.sampleChangeCount) || 0;
    const revFrom = b.quote && Number(b.quote.revisedFromTotal) > 0 && Number(b.quote.revisedFromTotal) !== Number(b.quote.total)
      ? Number(b.quote.revisedFromTotal)
      : 0;

    box.classList.remove('hidden');
    box.innerHTML = `
      <div class="sample-preview-box">
        <div class="sample-preview-info">
          <div class="sample-preview-name">${App.utils.escapeHtml(b.name)} <span class="order-id">${App.utils.escapeHtml(b.code)}</span></div>
          <div class="muted">${App.utils.escapeHtml(b.time)} • ${App.utils.escapeHtml(App.utils.formatDateVN(b.date))}${b.phone ? ' • ' + App.utils.escapeHtml(b.phone) : ''}</div>
          ${b.note ? `<div class="sample-preview-note">${App.utils.escapeHtml(b.note)}</div>` : ''}
          ${revFrom ? `<div class="sample-rev-note">Giá trước khi đổi mẫu: ${App.utils.formatVND(revFrom)}</div>` : ''}
          ${updatedTxt ? `<div class="sample-updated-note">Cập nhật mẫu: ${App.utils.escapeHtml(updatedTxt)}${changeCount > 0 ? ` • Đã đổi mẫu ${changeCount} lần` : ''}</div>` : ''}
          <div class="sample-meta-actions">
            ${imgs.length < 4 ? `
              <label class="btn btn-soft btn-xs file-btn">
                + Up ảnh mẫu
                <input type="file" accept="image/*" multiple hidden data-meta-upload="add" />
              </label>
            ` : ''}
            ${imgs.length > 0 ? `
              <label class="btn btn-outline btn-xs file-btn">
                Đổi mẫu
                <input type="file" accept="image/*" multiple hidden data-meta-upload="replace" />
              </label>
            ` : ''}
          </div>
        </div>
        <div class="sample-preview-imgs">
          ${imgs.length
            ? imgs.map((src, i) => `
              <div class="sample-thumb-wrap">
                <img src="${src}" alt="Mẫu ${i + 1}" data-zoom-src="${src}" />
                <button type="button" class="sample-thumb-rm" data-meta-rm-img="${i}" aria-label="Xóa ảnh mẫu">×</button>
              </div>
            `).join('')
            : '<span class="sample-empty-tag">Chưa có mẫu — khách gửi sau</span>'
          }
        </div>
      </div>
    `;
  },

  loadOrder(id) {
    App.state.quoteOrderId = id;
    const b = App.state.bookings.find((x) => x.id === id);
    if (b && b.quote) {
      App.state.quoteItems = (b.quote.items || []).map((it) => Object.assign({}, it));
      document.getElementById('quoteLumpSum').value = b.quote.lumpSum ? App.utils.formatNum(b.quote.lumpSum) : '';
      document.getElementById('quoteSurcharge').value = b.quote.surcharge ? App.utils.formatNum(b.quote.surcharge) : '';
      const dType = b.quote.discountType || 'vnd';
      const dRaw = Number(b.quote.discountRaw) || 0;
      document.getElementById('quoteDiscountType').value = dType;
      document.getElementById('quoteDiscount').value = dRaw
        ? (dType === 'pct' ? String(Math.min(100, dRaw)) : App.utils.formatNum(dRaw))
        : '';
      document.getElementById('quoteDeposit').value = b.quote.deposit ? App.utils.formatNum(b.quote.deposit) : '';
      document.getElementById('quoteNote').value = b.quote.note || '';
    } else {
      this.resetFields(true);
    }
    this.renderCustomerMeta();
    this.renderItems();
    this.updateTotals();
  },

  resetFields(keepOrderId = false) {
    if (!keepOrderId) {
      App.state.quoteOrderId = '';
      document.getElementById('quoteOrderSelect').value = '';
    }
    App.state.quoteItems = [];
    document.getElementById('quoteLumpSum').value = '';
    document.getElementById('quoteSurcharge').value = '';
    document.getElementById('quoteDiscount').value = '';
    document.getElementById('quoteDiscountType').value = 'vnd';
    document.getElementById('quoteDeposit').value = '';
    document.getElementById('quoteNote').value = '';
    this.renderCustomerMeta();
    this.renderItems();
    this.updateTotals();
  },

  renderQuickPresets() {
    const wrap = document.getElementById('quickPresetButtons');
    const list = App.state.presets.filter((p) => App.state.activePresetGroup === 'all' || p.group === App.state.activePresetGroup);
    if (!list.length) {
      wrap.innerHTML = '<span class="muted">Chưa có dịch vụ mẫu</span>';
      return;
    }
    wrap.innerHTML = list.map((p) => {
      const idx = App.state.presets.indexOf(p);
      return `<button type="button" class="chip-btn chip-xs" data-add-preset="${idx}">+ ${App.utils.escapeHtml(p.name)} (${App.utils.formatVND(p.price)})</button>`;
    }).join('');
  },

  renderItems() {
    const wrap = document.getElementById('quoteItemsContainer');
    if (!App.state.quoteItems.length) {
      wrap.innerHTML = '<div class="quote-empty">Chưa có hạng mục (vẫn lưu được tiền cọc trước)</div>';
      return;
    }
    wrap.innerHTML = App.state.quoteItems.map((item, idx) => {
      const total = (Number(item.qty) || 0) * (Number(item.price) || 0);
      return `
        <div class="quote-row" data-row-idx="${idx}">
          <div class="quote-row-top">
            <select data-qfield="group" data-idx="${idx}">
              ${App.CATEGORIES.map((c) => `<option value="${c}" ${item.group === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
            <input type="text" data-qfield="name" data-idx="${idx}" value="${App.utils.escapeHtml(item.name)}" placeholder="Tên hạng mục..." />
            <button type="button" class="btn btn-danger btn-sm quote-row-remove" data-rm-qrow="${idx}" aria-label="Xóa">×</button>
          </div>
          <div class="quote-row-bottom">
            <input type="number" min="1" step="1" data-qfield="qty" data-idx="${idx}" value="${Number(item.qty) || 1}" aria-label="Số lượng" />
            <input type="text" inputmode="numeric" data-qfield="price" data-idx="${idx}" value="${item.price ? App.utils.formatNum(item.price) : ''}" placeholder="Đơn giá" />
            <div class="quote-row-total">${App.utils.formatVND(total)}</div>
            <button type="button" class="btn btn-soft btn-sm" data-save-preset="${idx}">Lưu mẫu</button>
          </div>
        </div>
      `;
    }).join('');
  },

  computeNumbers() {
    const itemsSum = App.state.quoteItems.reduce((sum, it) => sum + ((Number(it.qty) || 0) * (Number(it.price) || 0)), 0);
    const lumpSum = App.utils.parseMoney(document.getElementById('quoteLumpSum').value);
    const surcharge = App.utils.parseMoney(document.getElementById('quoteSurcharge').value);
    const discountRaw = App.utils.parseMoney(document.getElementById('quoteDiscount').value);
    const discountType = document.getElementById('quoteDiscountType').value;

    const base = itemsSum + lumpSum + surcharge;
    let discountVal = discountType === 'pct'
      ? Math.round((base * Math.min(100, discountRaw)) / 100)
      : discountRaw;
    if (discountVal > base) discountVal = base;

    const total = Math.max(0, base - discountVal);
    const deposit = App.utils.parseMoney(document.getElementById('quoteDeposit').value);
    const isDepositOnly = total === 0 && deposit > 0;
    const remain = total > 0 ? Math.max(0, total - deposit) : 0;
    const overpaid = total > 0 && deposit > total ? deposit - total : 0;

    return {
      itemsSum,
      lumpSum,
      surcharge,
      discountRaw,
      discountType,
      discountVal,
      total,
      deposit,
      remain,
      overpaid,
      isDepositOnly
    };
  },

  updateTotals() {
    const c = this.computeNumbers();
    document.getElementById('sumItems').textContent = App.utils.formatVND(c.itemsSum);
    document.getElementById('sumLump').textContent = App.utils.formatVND(c.lumpSum);
    document.getElementById('rowLumpSum').classList.toggle('hidden', c.lumpSum === 0);
    document.getElementById('sumSurcharge').textContent = App.utils.formatVND(c.surcharge);
    document.getElementById('rowSurcharge').classList.toggle('hidden', c.surcharge === 0);
    document.getElementById('sumDiscount').textContent = '-' + App.utils.formatVND(c.discountVal);
    document.getElementById('rowDiscount').classList.toggle('hidden', c.discountVal === 0);
    document.getElementById('sumTotal').textContent = App.utils.formatVND(c.total);
    document.getElementById('sumDeposit').textContent = App.utils.formatVND(c.deposit);

    const rowRemain = document.getElementById('rowRemain');
    const labelRemain = document.getElementById('labelRemain');
    const sumRemain = document.getElementById('sumRemain');
    const saveBtn = document.getElementById('btnSaveQuoteToOrder');
    const mobileLabel = document.getElementById('mobileBarLabel');
    const mobileTotal = document.getElementById('mobileBarTotal');
    const mobileSaveBtn = document.getElementById('btnMobileSaveQuote');

    rowRemain.classList.remove('is-pending', 'is-overpaid');

    if (c.isDepositOnly) {
      labelRemain.textContent = 'Còn lại';
      sumRemain.textContent = 'Chờ báo giá mẫu';
      rowRemain.classList.add('is-pending');
      saveBtn.textContent = 'Lưu tiền cọc';
      if (mobileLabel) mobileLabel.textContent = 'Tiền cọc';
      mobileTotal.textContent = App.utils.formatVND(c.deposit);
      if (mobileSaveBtn) mobileSaveBtn.textContent = 'Lưu cọc';
    } else if (c.overpaid > 0) {
      labelRemain.textContent = 'Dư cọc (hoàn/cấn trừ)';
      sumRemain.textContent = App.utils.formatVND(c.overpaid);
      rowRemain.classList.add('is-overpaid');
      saveBtn.textContent = 'Lưu báo giá';
      if (mobileLabel) mobileLabel.textContent = 'Tổng cộng';
      mobileTotal.textContent = App.utils.formatVND(c.total);
      if (mobileSaveBtn) mobileSaveBtn.textContent = 'Lưu';
    } else {
      labelRemain.textContent = 'Còn lại';
      sumRemain.textContent = App.utils.formatVND(c.remain);
      saveBtn.textContent = 'Lưu báo giá';
      if (mobileLabel) mobileLabel.textContent = 'Tổng cộng';
      mobileTotal.textContent = App.utils.formatVND(c.total);
      if (mobileSaveBtn) mobileSaveBtn.textContent = 'Lưu';
    }
  },

  buildPayload() {
    return Object.assign(
      { items: App.state.quoteItems.map((it) => Object.assign({}, it)) },
      this.computeNumbers(),
      {
        note: document.getElementById('quoteNote').value.trim(),
        updatedAt: new Date().toISOString()
      }
    );
  },

  buildZaloText(b, q) {
    const s = App.state.settings;
    const total = Number(q.total) || 0;
    const deposit = Number(q.deposit) || 0;
    const isDepositOnly = total === 0 && deposit > 0;
    const lines = [
      isDepositOnly
        ? `Xác nhận đặt cọc giữ chỗ ${s.shopName}:`
        : `Báo giá ${s.shopName}:`
    ];

    if (b) lines.push(`${b.name} (${b.code}) • ${b.time} ${App.utils.formatDateVN(b.date)}`);

    if (isDepositOnly) {
      lines.push(`Tiền cọc giữ chỗ: ${App.utils.formatVND(deposit)}`);
      lines.push('Mẫu nail: Gửi sau (tiệm sẽ báo tổng giá và trừ cọc khi chốt mẫu).');
    } else {
      if (q.items && q.items.length) {
        q.items.forEach((it) => {
          const qty = Number(it.qty) || 1;
          const price = Number(it.price) || 0;
          lines.push(`- ${it.name || it.group} x${qty}: ${App.utils.formatVND(qty * price)}`);
        });
      }
      if (q.lumpSum > 0) lines.push(`- Trọn gói: ${App.utils.formatVND(q.lumpSum)}`);
      if (q.surcharge > 0) lines.push(`- Phụ thu: ${App.utils.formatVND(q.surcharge)}`);
      if (q.discountVal > 0) lines.push(`- Giảm giá: -${App.utils.formatVND(q.discountVal)}`);
      lines.push(`Tổng cộng: ${App.utils.formatVND(total)}`);
      if (deposit > 0) {
        if (deposit > total) {
          lines.push(`Tiền cọc đã nhận: ${App.utils.formatVND(deposit)}`);
          lines.push(`Dư cọc (hoàn/cấn trừ): ${App.utils.formatVND(deposit - total)}`);
        } else {
          lines.push(`Tiền cọc: ${App.utils.formatVND(deposit)}`);
          lines.push(`Còn lại: ${App.utils.formatVND(Math.max(0, total - deposit))}`);
        }
      }
    }

    if (q.note) lines.push(`Ghi chú: ${q.note}`);
    if (s.warranty) lines.push(s.warranty);
    if (App.utils.digitsOnly(s.bankNo)) {
      lines.push(`${s.bankCode}: ${s.bankNo}${s.bankOwner ? ' - ' + s.bankOwner : ''}`);
    }
    return lines.join('\n');
  },

  async saveToOrder() {
    const payload = this.buildPayload();
    if (payload.total <= 0 && payload.deposit <= 0) {
      return App.utils.showToast('Chưa có số tiền hoặc tiền cọc để lưu');
    }
    if (!App.state.quoteOrderId) return App.utils.showToast('Chọn hoặc tạo đơn trước');
    const b = App.state.bookings.find((x) => x.id === App.state.quoteOrderId);
    if (!b) return;

    const prevQuote = b.quote || null;
    if (prevQuote && Number(prevQuote.total) > 0 && payload.total > 0 && Number(prevQuote.total) !== payload.total) {
      payload.revisedFromTotal = Number(prevQuote.total);
    } else if (prevQuote && Number(prevQuote.revisedFromTotal) > 0 && payload.total > 0 && Number(prevQuote.revisedFromTotal) !== payload.total) {
      payload.revisedFromTotal = Number(prevQuote.revisedFromTotal);
    }

    b.quote = payload;
    b.updatedAt = payload.updatedAt;
    b._dirty = true;
    if (payload.isDepositOnly) {
      if (b.status === 'waiting' || b.status === 'quoted') b.status = 'deposited';
    } else {
      if (b.status === 'waiting' || b.status === 'deposited') b.status = 'quoted';
    }

    if (App.storage.saveJSON(App.KEYS.bookings, App.state.bookings)) {
      if (App.admin && typeof App.admin._pushBookingCloud === 'function') {
        await App.admin._pushBookingCloud(b).catch(() => {});
      }
      this.populateOrderSelect();
      App.utils.showToast(
        payload.isDepositOnly
          ? `Đã lưu cọc trước ${App.utils.formatVND(payload.deposit)}`
          : `Đã lưu báo giá ${App.utils.formatVND(payload.total)}`
      );
    }
  },

  openQrModal() {
    const q = this.computeNumbers();
    const b = App.state.bookings.find((x) => x.id === App.state.quoteOrderId);
    const info = b ? `${b.code} ${App.utils.stripAccents(b.name)}` : 'DAT LICH NAIL';
    document.getElementById('qrAddInfo').value = info.slice(0, 40).trim();
    App.state.qrMode = q.deposit > 0 ? 'deposit' : 'total';
    this.syncQrModal();
    document.getElementById('qrModal').classList.add('open');
  },

  syncQrModal() {
    document.querySelectorAll('#qrModeChips .chip-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.qrmode === App.state.qrMode);
    });
    const q = this.computeNumbers();
    const amount = App.state.qrMode === 'total' ? q.total
      : App.state.qrMode === 'deposit' ? q.deposit
      : App.state.qrMode === 'remain' ? q.remain
      : 0;

    const s = App.state.settings;
    const bank = (s.bankCode || 'BIDV').trim().toUpperCase();
    const acc = App.utils.digitsOnly(s.bankNo);
    const owner = App.utils.stripAccents(s.bankOwner).toUpperCase();
    const cleanInfo = App.utils.stripAccents(document.getElementById('qrAddInfo').value || 'NAIL').slice(0, 40);

    const img = document.getElementById('qrImage');
    const fallback = document.getElementById('qrFallbackMsg');
    const openLink = document.getElementById('btnOpenQrImg');

    if (!acc) {
      img.classList.add('hidden');
      img.removeAttribute('src');
      fallback.textContent = 'Chưa nhập số tài khoản trong Cài đặt';
      fallback.classList.remove('hidden');
      openLink.classList.add('hidden');
      document.getElementById('qrBankMeta').textContent = bank;
      document.getElementById('qrAmountText').textContent = amount > 0 ? App.utils.formatVND(amount) : '';
      return;
    }

    const params = new URLSearchParams();
    if (amount > 0) params.set('amount', String(Math.round(amount)));
    if (cleanInfo) params.set('addInfo', cleanInfo);
    if (owner) params.set('accountName', owner);
    const url = `https://img.vietqr.io/image/${encodeURIComponent(bank)}-${encodeURIComponent(acc)}-compact2.svg?${params.toString()}`;

    fallback.classList.add('hidden');
    fallback.textContent = 'Không tải được QR';
    img.classList.remove('hidden');
    openLink.classList.remove('hidden');
    img.onerror = () => {
      img.classList.add('hidden');
      fallback.classList.remove('hidden');
    };
    img.src = url;
    openLink.href = url;
    document.getElementById('qrBankMeta').textContent = owner ? `${bank} • ${acc} • ${owner}` : `${bank} • ${acc}`;
    document.getElementById('qrAmountText').textContent = amount > 0 ? App.utils.formatVND(amount) : 'Tự nhập số tiền';
  },

  bindEvents() {
    document.getElementById('quoteOrderSelect').addEventListener('change', (e) => this.loadOrder(e.target.value));
    document.getElementById('btnResetQuote').addEventListener('click', () => this.resetFields(true));

    document.getElementById('quoteCustomerMeta').addEventListener('click', async (e) => {
      const rmBtn = e.target.closest('[data-meta-rm-img]');
      if (!rmBtn) return;
      e.stopPropagation();
      const b = App.state.bookings.find((x) => x.id === App.state.quoteOrderId);
      if (!b) return;
      if (App.storage.removeBookingImage(b, Number(rmBtn.dataset.metaRmImg))) {
        b.updatedAt = new Date().toISOString();
        b._dirty = true;
        App.storage.saveJSON(App.KEYS.bookings, App.state.bookings);
        if (App.admin && typeof App.admin._pushBookingCloud === 'function') {
          await App.admin._pushBookingCloud(b).catch(() => {});
        }
        this.renderCustomerMeta();
      }
    });

    document.getElementById('quoteCustomerMeta').addEventListener('change', async (e) => {
      const mode = e.target.dataset.metaUpload;
      if (!mode) return;
      const b = App.state.bookings.find((x) => x.id === App.state.quoteOrderId);
      const snapshot = Array.prototype.slice.call(e.target.files || []);
      try {
        if (b && await App.storage.updateBookingImages(b, mode, snapshot)) {
          b.updatedAt = new Date().toISOString();
          b._dirty = true;
          App.storage.saveJSON(App.KEYS.bookings, App.state.bookings);
          if (App.admin && typeof App.admin._pushBookingCloud === 'function') {
            await App.admin._pushBookingCloud(b).catch(() => {});
          }
          this.renderCustomerMeta();
        }
      } finally {
        e.target.value = '';
      }
    });

    document.getElementById('btnAddRow').addEventListener('click', () => {
      App.state.quoteItems.push({ group: 'Design Lẻ', name: '', qty: 1, price: 0 });
      this.renderItems();
      this.updateTotals();
    });

    document.getElementById('presetGroupTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pgroup]');
      if (!btn) return;
      App.state.activePresetGroup = btn.dataset.pgroup;
      document.querySelectorAll('#presetGroupTabs .chip-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.pgroup === App.state.activePresetGroup);
      });
      this.renderQuickPresets();
    });

    document.getElementById('quickPresetButtons').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-add-preset]');
      if (!btn) return;
      const p = App.state.presets[Number(btn.dataset.addPreset)];
      if (!p) return;
      App.state.quoteItems.push({ group: p.group, name: p.name, qty: 1, price: Number(p.price) || 0 });
      this.renderItems();
      this.updateTotals();
    });

    document.getElementById('quoteItemsContainer').addEventListener('input', (e) => {
      const field = e.target.dataset.qfield;
      if (!field) return;
      const item = App.state.quoteItems[Number(e.target.dataset.idx)];
      if (!item) return;

      if (field === 'name') item.name = e.target.value;
      if (field === 'group') item.group = e.target.value;
      if (field === 'qty') item.qty = Math.max(1, parseInt(e.target.value, 10) || 1);
      if (field === 'price') {
        const val = App.utils.parseMoney(e.target.value);
        item.price = val;
        e.target.value = val ? App.utils.formatNum(val) : '';
      }
      const totalEl = e.target.closest('.quote-row').querySelector('.quote-row-total');
      if (totalEl) totalEl.textContent = App.utils.formatVND((Number(item.qty) || 0) * (Number(item.price) || 0));
      this.updateTotals();
    });

    document.getElementById('quoteItemsContainer').addEventListener('click', (e) => {
      const rm = e.target.closest('[data-rm-qrow]');
      if (rm) {
        App.state.quoteItems.splice(Number(rm.dataset.rmQrow), 1);
        this.renderItems();
        this.updateTotals();
        return;
      }
      const sv = e.target.closest('[data-save-preset]');
      if (!sv) return;
      const item = App.state.quoteItems[Number(sv.dataset.savePreset)];
      if (!item || !item.name.trim()) return App.utils.showToast('Nhập tên hạng mục');
      App.state.presets.push({
        group: item.group === 'Khác' ? 'Design Lẻ' : item.group,
        name: item.name.trim(),
        price: Number(item.price) || 0
      });
      App.storage.saveJSON(App.KEYS.presets, App.state.presets);
      this.renderQuickPresets();
      App.utils.showToast('Đã lưu dịch vụ mẫu');
    });

    ['quoteLumpSum', 'quoteSurcharge', 'quoteDeposit'].forEach((id) => {
      document.getElementById(id).addEventListener('input', (e) => {
        const val = App.utils.parseMoney(e.target.value);
        e.target.value = val ? App.utils.formatNum(val) : '';
        this.updateTotals();
      });
    });

    document.getElementById('quoteDiscount').addEventListener('input', (e) => {
      const isPct = document.getElementById('quoteDiscountType').value === 'pct';
      const val = App.utils.parseMoney(e.target.value);
      e.target.value = val ? (isPct ? String(Math.min(100, val)) : App.utils.formatNum(val)) : '';
      this.updateTotals();
    });

    document.getElementById('quoteDiscountType').addEventListener('change', () => {
      document.getElementById('quoteDiscount').value = '';
      this.updateTotals();
    });

    document.querySelectorAll('[data-quick-dep]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const v = btn.dataset.quickDep;
        const total = this.computeNumbers().total;
        if ((v === 'pct30' || v === 'pct50') && total <= 0) {
          App.utils.showToast('Nhập tổng tiền trước khi tính cọc theo %');
          return;
        }
        const dep = v === 'pct30' ? Math.round((total * 0.3) / 1000) * 1000
          : v === 'pct50' ? Math.round((total * 0.5) / 1000) * 1000
          : Number(v) || 0;
        document.getElementById('quoteDeposit').value = dep ? App.utils.formatNum(dep) : '';
        this.updateTotals();
      });
    });

    document.getElementById('btnSaveQuoteToOrder').addEventListener('click', () => this.saveToOrder());
    document.getElementById('btnMobileSaveQuote').addEventListener('click', () => this.saveToOrder());
    document.getElementById('btnJumpCalc').addEventListener('click', () => {
      document.getElementById('calculatorCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    document.getElementById('btnCopyQuoteZalo').addEventListener('click', () => {
      const q = this.buildPayload();
      if (q.total <= 0 && q.deposit <= 0) return App.utils.showToast('Chưa có tổng tiền hoặc tiền cọc');
      const b = App.state.bookings.find((x) => x.id === App.state.quoteOrderId) || null;
      App.utils.copyText(
        this.buildZaloText(b, q),
        q.isDepositOnly ? 'Đã copy xác nhận cọc' : 'Đã copy báo giá'
      );
    });

    document.getElementById('btnOpenQrModal').addEventListener('click', () => this.openQrModal());
    document.getElementById('btnCloseQrModal').addEventListener('click', () => {
      document.getElementById('qrModal').classList.remove('open');
    });
    document.getElementById('qrModal').addEventListener('click', (e) => {
      if (e.target.id === 'qrModal') e.currentTarget.classList.remove('open');
    });
    document.getElementById('qrModeChips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-qrmode]');
      if (!btn) return;
      App.state.qrMode = btn.dataset.qrmode;
      this.syncQrModal();
    });
    document.getElementById('qrAddInfo').addEventListener('input', () => this.syncQrModal());
    document.getElementById('btnCopyBankInfo').addEventListener('click', () => {
      const s = App.state.settings;
      if (!App.utils.digitsOnly(s.bankNo)) return App.utils.showToast('Chưa nhập số tài khoản');
      App.utils.copyText([s.bankCode, s.bankNo, s.bankOwner].filter(Boolean).join('\n'), 'Đã copy STK');
    });

    document.getElementById('btnCalcAddRow').addEventListener('click', () => {
      const val = App.calculator.getValue();
      if (val <= 0) return App.utils.showToast('Chưa có kết quả');
      App.state.quoteItems.push({ group: 'Design Lẻ', name: 'Tính từ máy tính', qty: 1, price: val });
      this.renderItems();
      this.updateTotals();
    });
    document.getElementById('btnCalcToLump').addEventListener('click', () => {
      const val = App.calculator.getValue();
      if (val <= 0) return App.utils.showToast('Chưa có kết quả');
      document.getElementById('quoteLumpSum').value = App.utils.formatNum(val);
      this.updateTotals();
    });
    document.getElementById('btnCalcToDeposit').addEventListener('click', () => {
      const val = App.calculator.getValue();
      if (val <= 0) return App.utils.showToast('Chưa có kết quả');
      document.getElementById('quoteDeposit').value = App.utils.formatNum(val);
      this.updateTotals();
    });
    document.getElementById('btnCalcToSurcharge').addEventListener('click', () => {
      const val = App.calculator.getValue();
      if (val <= 0) return App.utils.showToast('Chưa có kết quả');
      document.getElementById('quoteSurcharge').value = App.utils.formatNum(val);
      this.updateTotals();
    });
  }
};