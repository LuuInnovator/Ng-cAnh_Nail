(function () {
  'use strict';

  function safeRun(fn) {
    try {
      fn();
    } catch (err) {
      if (window.console && console.error) console.error(err);
    }
  }

  safeRun(() => App.storage.initState());
  safeRun(() => App.customer.applyBranding());
  safeRun(() => App.customer.bindEvents());
  safeRun(() => App.pricing.bindEvents());
  safeRun(() => App.admin.bindEvents());
  safeRun(() => App.calculator.bindEvents());
  safeRun(() => App.calculator.render());

  document.addEventListener('click', (e) => {
    const img = e.target.closest('[data-zoom-src]');
    if (img) App.utils.openLightbox(img.dataset.zoomSrc);
  });

  const closeLb = document.getElementById('btnCloseLightbox');
  if (closeLb) {
    closeLb.addEventListener('click', () => {
      document.getElementById('lightboxModal').classList.remove('open');
    });
  }

  const lbModal = document.getElementById('lightboxModal');
  if (lbModal) {
    lbModal.addEventListener('click', (e) => {
      if (e.target.id === 'lightboxModal') e.currentTarget.classList.remove('open');
    });
  }

  if (window.location.search.indexOf('admin=1') !== -1) {
    safeRun(() => App.admin.openPinModal());
  }
})();