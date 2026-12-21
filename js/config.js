window.App = window.App || {};

App.KEYS = {
  settings: 'nail_booking_settings_v2',
  bookings: 'nail_booking_orders_v2',
  presets: 'nail_booking_presets_v2',
  calcHistory: 'nail_booking_calc_history_v2'
};

App.DEFAULT_SETTINGS = {
  shopName: 'Lumina Nail Studio',
  phone: '',
  fbName: '',
  fbUrl: '',
  address: '',
  warranty: 'Bảo hành móng 7 ngày',
  bankCode: 'BIDV',
  bankNo: '',          // Điền số tài khoản ngân hàng
  bankOwner: '',       // Điền tên chủ tài khoản (IN HOA, không dấu)
  defaultDeposit: 50000, // Mức cọc mặc định (đổi thành 0 nếu muốn tắt bước cọc)
  qrImage: '',         // (Tùy chọn) Đường dẫn ảnh QR tĩnh nếu không dùng VietQR động
  pin: '1234'
};

App.TIME_SLOTS = ['09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00'];
App.CATEGORIES = ['Cơ Bản', 'Móng Úp / Đắp Gel', 'Design Lẻ', 'Khác'];
App.STATUS_MAP = {
  waiting: { label: 'Chờ báo giá', cls: 'status-waiting' },
  deposited: { label: 'Đã cọc (chờ mẫu)', cls: 'status-deposited' },
  quoted: { label: 'Đã báo giá', cls: 'status-quoted' },
  confirmed: { label: 'Đã chốt lịch', cls: 'status-confirmed' },
  done: { label: 'Hoàn thành', cls: 'status-done' },
  cancelled: { label: 'Đã hủy', cls: 'status-cancelled' }
};

App.state = {
  settings: Object.assign({}, App.DEFAULT_SETTINGS),
  bookings: [],
  presets: [],
  calcHistory: [],
  isAdminUnlocked: false,
  activeAdminTab: 'orders',
  currentStatusFilter: 'all',
  activePresetGroup: 'all',
  selectedSlot: '14:00',
  customerImages: [],
  lastSubmittedBooking: null,
  quoteOrderId: '',
  quoteItems: [],
  qrMode: 'total'
};

App.utils = {
  escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },
  isImageFile(file) {
    if (!file) return false;
    if (file.type && file.type.indexOf('image/') === 0) return true;
    return /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name || '');
  },
  digitsOnly(str) {
    return String(str == null ? '' : str).replace(/\D+/g, '');
  },
  parseMoney(str) {
    const clean = this.digitsOnly(str);
    return clean ? parseInt(clean, 10) : 0;
  },
  formatNum(num) {
    return Math.round(Number(num) || 0).toLocaleString('vi-VN');
  },
  formatVND(num) {
    return this.formatNum(num) + 'đ';
  },
  stripAccents(str) {
    return String(str == null ? '' : str)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/[^a-zA-Z0-9 ]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  },
  todayISO(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  },
  formatDateVN(iso) {
    if (!iso || iso.indexOf('-') === -1) return iso || '';
    const parts = iso.split('-');
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  },
  formatShortDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    return `${hh}:${mm} ${dd}/${mo}`;
  },
  genBookingCode(isoDate) {
    const part = isoDate && isoDate.length >= 10
      ? isoDate.slice(8, 10) + isoDate.slice(5, 7)
      : '0000';
    const prefix = `NA-${part}-`;
    let maxSeq = 0;
    (App.state.bookings || []).forEach((b) => {
      if (b && typeof b.code === 'string' && b.code.indexOf(prefix) === 0) {
        const n = parseInt(b.code.slice(prefix.length), 10);
        if (!isNaN(n) && n > maxSeq) maxSeq = n;
      }
    });
    return `${prefix}${String(maxSeq + 1).padStart(2, '0')}`;
  },
  monogramOf(name) {
    const words = this.stripAccents(name).split(' ').filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return (words[0] || 'LN').slice(0, 2).toUpperCase();
  },
  cleanPhoneForLink(phone) {
    let p = this.digitsOnly(phone);
    if (p.indexOf('84') === 0 && p.length >= 11) p = '0' + p.slice(2);
    return p;
  },
  toastTimer: null,
  showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  },
  async copyText(text, okMsg = 'Đã sao chép') {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      this.showToast(okMsg);
    } catch (e) {
      this.showToast('Không thể sao chép tự động');
    }
  },
  openLightbox(src) {
    const img = document.getElementById('lightboxImg');
    const modal = document.getElementById('lightboxModal');
    if (!img || !modal) return;
    img.src = src;
    modal.classList.add('open');
  }
};