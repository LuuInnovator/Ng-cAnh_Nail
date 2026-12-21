App.storage = {
  loadJSON(key, fallback, mergeObj = false) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return mergeObj ? Object.assign({}, fallback) : (Array.isArray(fallback) ? [] : fallback);
      const parsed = JSON.parse(raw);
      if (mergeObj) {
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? Object.assign({}, fallback, parsed)
          : Object.assign({}, fallback);
      }
      if (Array.isArray(fallback)) {
        return Array.isArray(parsed) ? parsed : [];
      }
      return parsed;
    } catch (e) {
      return mergeObj ? Object.assign({}, fallback) : (Array.isArray(fallback) ? [] : fallback);
    }
  },

  saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      App.utils.showToast('Bộ nhớ trình duyệt đầy, hãy xuất JSON và xóa bớt đơn cũ');
      return false;
    }
  },

  initState() {
    App.state.settings = this.loadJSON(App.KEYS.settings, App.DEFAULT_SETTINGS, true);
    App.state.bookings = this.loadJSON(App.KEYS.bookings, []);
    App.state.presets = this.loadJSON(App.KEYS.presets, []);
    App.state.calcHistory = this.loadJSON(App.KEYS.calcHistory, []);
  },

  compressFromUrl(src, maxSize, quality) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onerror = () => reject(new Error('decode_error'));
      img.onload = () => {
        try {
          let width = img.naturalWidth || img.width;
          let height = img.naturalHeight || img.height;
          if (!width || !height) {
            reject(new Error('decode_error'));
            return;
          }
          if (width > maxSize || height > maxSize) {
            if (width > height) {
              height = Math.round((height * maxSize) / width);
              width = maxSize;
            } else {
              width = Math.round((width * maxSize) / height);
              height = maxSize;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch (err) {
          reject(err);
        }
      };
      img.src = src;
    });
  },

  compressImage(file, maxSize = 760, quality = 0.68) {
    return new Promise((resolve, reject) => {
      const isObjectUrlOk = window.URL && typeof URL.createObjectURL === 'function';
      if (isObjectUrlOk) {
        const objUrl = URL.createObjectURL(file);
        this.compressFromUrl(objUrl, maxSize, quality)
          .then((dataUrl) => {
            URL.revokeObjectURL(objUrl);
            resolve(dataUrl);
          })
          .catch(() => {
            URL.revokeObjectURL(objUrl);
            const reader = new FileReader();
            reader.onerror = () => reject(new Error('read_error'));
            reader.onload = () => {
              this.compressFromUrl(reader.result, maxSize, quality).then(resolve).catch(reject);
            };
            reader.readAsDataURL(file);
          });
        return;
      }

      const reader = new FileReader();
      reader.onerror = () => reject(new Error('read_error'));
      reader.onload = () => {
        this.compressFromUrl(reader.result, maxSize, quality).then(resolve).catch(reject);
      };
      reader.readAsDataURL(file);
    });
  },

  async updateBookingImages(booking, mode, rawFiles) {
    if (!booking) return false;
    const list = Array.prototype.slice.call(rawFiles || []);
    if (!list.length) return false;
    const files = list.filter((f) => App.utils.isImageFile(f));
    if (!files.length) {
      App.utils.showToast('Vui lòng chọn file ảnh (JPG, PNG, WEBP)');
      return false;
    }

    const prevImages = Array.isArray(booking.images) ? booking.images.slice() : [];
    const prevUpdatedAt = booking.sampleUpdatedAt;
    const prevChangeCount = Number(booking.sampleChangeCount) || 0;
    const prevPending = booking.samplePending;
    const isReplace = mode === 'replace';
    const limit = isReplace ? 4 : Math.max(0, 4 - prevImages.length);

    if (limit <= 0) {
      App.utils.showToast('Tối đa 4 ảnh mẫu (hãy xóa bớt hoặc bấm Đổi mẫu)');
      return false;
    }

    const chosen = files.slice(0, limit);
    const truncated = files.length > limit;
    const compressed = [];
    let failed = 0;

    for (const file of chosen) {
      try {
        compressed.push(await this.compressImage(file));
      } catch (err) {
        failed++;
      }
    }

    if (!compressed.length) {
      App.utils.showToast('Không xử lý được ảnh (nếu dùng iPhone hãy chuyển sang JPG/PNG)');
      return false;
    }

    const hasPricedQuote = Boolean(booking.quote && Number(booking.quote.total) > 0);
    booking.images = isReplace ? compressed : prevImages.concat(compressed);
    booking.sampleUpdatedAt = new Date().toISOString();
    booking.samplePending = false;
    if (isReplace || hasPricedQuote) {
      booking.sampleChangeCount = prevChangeCount + 1;
    }

    if (!this.saveJSON(App.KEYS.bookings, App.state.bookings)) {
      booking.images = prevImages;
      booking.sampleUpdatedAt = prevUpdatedAt;
      booking.sampleChangeCount = prevChangeCount;
      booking.samplePending = prevPending;
      return false;
    }

    const hasDeposit = Boolean(booking.quote && Number(booking.quote.deposit) > 0);
    if (isReplace) {
      App.utils.showToast(
        hasDeposit
          ? 'Đã đổi mẫu mới — tiền cọc giữ nguyên, hãy chỉnh lại giá nếu cần'
          : 'Đã cập nhật mẫu mới'
      );
    } else if (failed > 0 || truncated) {
      App.utils.showToast(`Đã tải ${compressed.length} ảnh mẫu (tối đa 4${failed > 0 ? `, lỗi ${failed}` : ''})`);
    } else if (booking.status === 'deposited' && !hasPricedQuote) {
      App.utils.showToast('Đã lưu ảnh mẫu — bấm Tính giá mẫu để lên báo giá và trừ cọc');
    } else {
      App.utils.showToast(`Đã thêm ${compressed.length} ảnh mẫu`);
    }
    return true;
  },

  removeBookingImage(booking, imgIdx) {
    if (!booking || !Array.isArray(booking.images)) return false;
    if (imgIdx < 0 || imgIdx >= booking.images.length) return false;

    const prevImages = booking.images.slice();
    const prevUpdatedAt = booking.sampleUpdatedAt;
    const prevPending = booking.samplePending;

    booking.images.splice(imgIdx, 1);
    booking.sampleUpdatedAt = new Date().toISOString();
    booking.samplePending = booking.images.length === 0;

    if (!this.saveJSON(App.KEYS.bookings, App.state.bookings)) {
      booking.images = prevImages;
      booking.sampleUpdatedAt = prevUpdatedAt;
      booking.samplePending = prevPending;
      return false;
    }
    App.utils.showToast('Đã xóa ảnh mẫu');
    return true;
  }
};
