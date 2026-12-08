(function () {
  'use strict';

  function abrirModal(imgEl) {
    const modal = document.getElementById('modal');
    const imgGrande = document.getElementById('imgGrande');
    if (!modal || !imgGrande || !imgEl) return;
    imgGrande.src = imgEl.getAttribute('src') || '';
    imgGrande.alt = imgEl.getAttribute('alt') || 'Vista ampliada';
    modal.classList.add('is-open');
  }

  function cerrarModal() {
    const modal = document.getElementById('modal');
    if (modal) modal.classList.remove('is-open');
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }

    document.querySelectorAll('.js-gallery-img').forEach((img) => {
      img.addEventListener('click', () => abrirModal(img));
    });

    const modal = document.getElementById('modal');
    if (modal) {
      modal.addEventListener('click', cerrarModal);
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') cerrarModal();
    });
  });
})();
