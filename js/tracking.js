window.App = window.App || {};

App.tracking = (() => {
  const STATUS_MAP = {
    waiting: { label: 'Chờ báo giá', bg: '#f7ece6', color: '#8f5d4e' },
    quoted: { label: 'Đã báo giá', bg: '#fff3dc', color: '#9c6b17' },
    deposited: { label: 'Đã cọc', bg: '#e6f2ff', color: '#1d5d9b' },
    confirmed: { label: 'Đã chốt lịch', bg: '#e6f7ed', color: '#1f7a4c' },
    done: { label: 'Hoàn thành', bg: '#eef0f2', color: '#495057' },
    cancelled: { label: 'Đã hủy', bg: '#fdeaea', color: '#b42318' }
  };

  let _unsub = null;

  function money(n) {
    const num = Number(n);
    if (!Number.isFinite(num)) return '';
    return num.toLocaleString('vi-VN') + 'đ';
  }

  function escapeHtml(str) {
    if (App.utils && App.utils.escapeHtml) return App.utils.escapeHtml(str);
    return String(str || '').replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function formatDate(dateStr) {
    if (App.utils && App.utils.formatDateVN) return App.utils.formatDateVN(dateStr);
    const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(dateStr || '');
  }

  function getOrderIdFromUrl() {
    const params = new URLSearchParams(window.location.search);
    return (params.get('don') || '').trim();
  }

  function resolveDeposit(order) {
    if (order && order.quote && order.quote.deposit !== undefined && order.quote.deposit !== null && order.quote.deposit !== '') {
      const qd = Number(order.quote.deposit);
      if (Number.isFinite(qd) && qd >= 0) return Math.round(qd);
    }
    if (order && order.deposit !== undefined && order.deposit !== null && order.deposit !== '') {
      const bd = Number(order.deposit);
      if (Number.isFinite(bd) && bd >= 0) return Math.round(bd);
    }
    const def = App.state && App.state.settings ? Number(App.state.settings.defaultDeposit ?? 50000) : 50000;
    return Number.isFinite(def) && def >= 0 ? Math.round(def) : 50000;
  }

  function renderDepositWarning(order, depositAmount) {
    if (!depositAmount || depositAmount <= 0) return '';
    if (order.status === 'done' || order.status === 'cancelled') return '';

    const paid = order.status === 'deposited' || order.status === 'confirmed';
    const title = paid
      ? `Tiền cọc đã ghi nhận: ${money(depositAmount)}`
      : `Tiền cọc giữ lịch: ${money(depositAmount)} (Nội dung CK: ${order.code || order.id})`;

    return `
      <div style="margin-top:12px;padding:12px 14px;border-radius:12px;background:#fff1f0;border:1px solid #ffa39e;color:#820014;font-size:13.5px;line-height:1.5;">
        <div style="font-weight:700;margin-bottom:4px;">⚠️ ${escapeHtml(title)}</div>
        <div>Tiền cọc được trừ thẳng vào hóa đơn khi làm. <strong>Nếu khách không đến đúng hẹn, lịch sẽ bị hủy và không được hoàn lại tiền cọc.</strong></div>
      </div>
    `;
  }

  function renderQuoteBlock(quote) {
    if (!quote || typeof quote !== 'object') {
      return `<div style="margin-top:12px;padding:12px;border-radius:12px;background:#faf4f0;color:#7a635c;font-size:14px;">Tiệm đang xem mẫu và sẽ cập nhật báo giá trực tiếp tại đây.</div>`;
    }

    const total = quote.total ?? quote.finalTotal ?? quote.amount ?? null;
    const deposit = quote.deposit ?? null;
    const note = quote.note || quote.message || '';
    const items = Array.isArray(quote.items) ? quote.items : [];

    const itemsHtml = items.length
      ? `<ul style="list-style:none;padding:0;margin:8px 0 0;">
          ${items.map((it) => {
            const label = typeof it === 'string' ? it : (it.name || it.label || it.title || 'Dịch vụ');
            const price = (typeof it === 'object' && it.price != null) ? money(it.price) : '';
            return `<li style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;font-size:14px;border-bottom:1px dashed #eadfd9;">
              <span>${escapeHtml(label)}</span>
              <strong>${escapeHtml(price)}</strong>
            </li>`;
          }).join('')}
        </ul>`
      : '';

    return `
      <div style="margin-top:14px;padding:14px;border-radius:14px;background:#faf4f0;border:1px solid #eadfd9;">
        <div style="font-weight:700;color:#5f3f36;margin-bottom:4px;">Báo giá từ tiệm</div>
        ${itemsHtml}
        ${total != null ? `<div style="display:flex;justify-content:space-between;margin-top:10px;font-size:16px;color:#3d2b26;"><span>Tổng dự kiến</span><strong>${escapeHtml(money(total))}</strong></div>` : ''}
        ${deposit != null && Number(deposit) > 0 ? `<div style="display:flex;justify-content:space-between;margin-top:4px;font-size:14px;color:#7a635c;"><span>Tiền cọc giữ lịch</span><strong>${escapeHtml(money(deposit))}</strong></div>` : ''}
        ${note ? `<div style="margin-top:8px;font-size:13px;color:#6e5851;">Ghi chú báo giá: ${escapeHtml(note)}</div>` : ''}
      </div>
    `;
  }

  function ensureContainer() {
    let el = document.getElementById('orderTrackingCard');
    if (el) return el;

    el = document.createElement('section');
    el.id = 'orderTrackingCard';
    el.style.cssText = 'max-width:480px;margin:20px auto;padding:20px;border-radius:18px;background:#fff;box-shadow:0 8px 30px rgba(95,63,54,.08);font-family:inherit;';

    const formCard = document.getElementById('bookingFormCard');
    if (formCard && formCard.parentNode) {
      formCard.parentNode.insertBefore(el, formCard);
    } else {
      document.body.appendChild(el);
    }
    return el;
  }

  function renderOrder(order) {
    const el = ensureContainer();
    const backUrl = window.location.href.split('?')[0].split('#')[0];
    const shopName = (App.state && App.state.settings && App.state.settings.shopName) || 'Tiệm Nail';

    if (!order) {
      el.innerHTML = `
        <h2 style="margin:0 0 8px;color:#3d2b26;font-size:20px;">Không tìm thấy đơn</h2>
        <p style="margin:0 0 16px;color:#7a635c;font-size:14px;">Link theo dõi không tồn tại hoặc đơn đã được tiệm xóa.</p>
        <a href="${escapeHtml(backUrl)}" style="display:inline-block;padding:10px 16px;border-radius:12px;background:#a66c5f;color:#fff;text-decoration:none;font-weight:600;">Quay lại đặt lịch</a>
      `;
      return;
    }

    const st = STATUS_MAP[order.status] || { label: order.status || 'Đang xử lý', bg: '#f3ece8', color: '#5f3f36' };
    const depositAmount = resolveDeposit(order);

    el.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;">
        <div style="font-size:13px;color:#8a726a;">${escapeHtml(shopName)}</div>
        <span style="padding:5px 10px;border-radius:999px;font-size:12px;font-weight:700;background:${st.bg};color:${st.color};">${escapeHtml(st.label)}</span>
      </div>
      <h2 style="margin:0 0 4px;color:#3d2b26;font-size:22px;">Mã đơn: ${escapeHtml(order.code || order.id)}</h2>
      <div style="font-size:14px;color:#6e5851;margin-bottom:12px;">
        Khách: <strong>${escapeHtml(order.name || 'Quý khách')}</strong><br>
        Lịch hẹn: <strong>${escapeHtml(order.time)} • ${escapeHtml(formatDate(order.date))}</strong>
      </div>
      ${renderQuoteBlock(order.quote)}
      ${renderDepositWarning(order, depositAmount)}
      <div style="margin-top:16px;display:flex;gap:10px;flex-wrap:wrap;">
        <a href="${escapeHtml(backUrl)}" style="flex:1;text-align:center;padding:10px 14px;border-radius:12px;background:#a66c5f;color:#fff;text-decoration:none;font-weight:600;">Đặt lịch mới</a>
      </div>
      <div style="margin-top:10px;font-size:12px;color:#9b867e;text-align:center;">Trang tự động cập nhật khi tiệm báo giá hoặc chốt lịch.</div>
    `;
  }

  function init() {
    const orderId = getOrderIdFromUrl();
    if (!orderId || !App.cloud || !App.cloud.enabled()) return false;

    const formCard = document.getElementById('bookingFormCard');
    const confirmCard = document.getElementById('bookingConfirmCard');
    if (formCard) formCard.classList.add('hidden');
    if (confirmCard) confirmCard.classList.add('hidden');

    const el = ensureContainer();
    el.innerHTML = `<div style="text-align:center;padding:24px 0;color:#7a635c;">Đang tải trạng thái đơn...</div>`;

    if (_unsub) {
      try { _unsub(); } catch (_) {}
    }
    _unsub = App.cloud.subscribePublicOrder(
      orderId,
      (order) => renderOrder(order),
      () => {
        el.innerHTML = `<div style="text-align:center;padding:24px 0;color:#b42318;">Chưa tải được dữ liệu đơn. Vui lòng kiểm tra mạng và tải lại trang.</div>`;
      }
    );
    return true;
  }

  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(init, 0);
  });

  return { init, renderOrder, getOrderIdFromUrl };
})();