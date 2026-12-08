/* ==========================================================================
   Vicky GurumiS — Detalles navideños sutiles (nieve + MP3 suave opcional)
   Activos únicamente cuando <body> tiene la clase "theme-navidad".
   Para quitar el tema en enero: eliminar class="theme-navidad" del <body>.
   ========================================================================== */
(function () {
  'use strict';

  function initSnow() {
    const canvas = document.getElementById('snowCanvas');
    if (!canvas) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      canvas.hidden = true;
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const flakes = [];
    const COUNT = 32;
    let width = 0;
    let height = 0;
    let animId = null;

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width;
      canvas.height = height;
    }

    function createFlake(startTop) {
      return {
        x: Math.random() * (width || window.innerWidth),
        y: startTop ? -10 - Math.random() * 80 : Math.random() * (height || window.innerHeight),
        r: 1.8 + Math.random() * 2.2,
        vy: 0.35 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
        drift: 0.25 + Math.random() * 0.4,
        alpha: 0.45 + Math.random() * 0.4,
      };
    }

    resize();
    for (let i = 0; i < COUNT; i++) {
      flakes.push(createFlake(false));
    }

    function step() {
      if (document.hidden) {
        animId = null;
        return;
      }
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.phase += 0.015;
        f.y += f.vy;
        f.x += Math.sin(f.phase) * f.drift;
        if (f.y > height + 10) {
          flakes[i] = createFlake(true);
        }
        if (f.x > width + 10) f.x = -10;
        if (f.x < -10) f.x = width + 10;

        ctx.save();
        ctx.globalAlpha = f.alpha;
        ctx.shadowColor = 'rgba(78, 135, 110, 0.35)';
        ctx.shadowBlur = 4;
        ctx.fillStyle = '#FDFBF7';
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      animId = window.requestAnimationFrame(step);
    }

    function ensureRunning() {
      if (!document.hidden && !animId) {
        animId = window.requestAnimationFrame(step);
      }
    }

    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) ensureRunning();
    });

    ensureRunning();
  }

  function initChristmasMusic() {
    const btn = document.getElementById('christmasMusicBtn');
    if (!btn) return;

    const PLAYLIST = [
      'navideña (1).mp3',
      'navideña (2).mp3',
      'navideña (3).mp3',
      'navideña (4).mp3',
      'navideña (5).mp3',
    ];

    function trackUrl(idx) {
      return 'assets/audio/' + encodeURIComponent(PLAYLIST[idx]);
    }

    let trackIdx = 0;
    let consecutiveErrors = 0;
    const audioEl = new Audio(trackUrl(trackIdx));
    audioEl.loop = false;
    audioEl.volume = 0.18;
    audioEl.preload = 'metadata';

    let userMuted = false;
    let isPlaying = false;
    let mp3Available = false;

    btn.hidden = true;

    function updateBtnState() {
      if (!mp3Available) {
        btn.hidden = true;
        return;
      }
      btn.hidden = false;
      btn.classList.toggle('is-playing', isPlaying);
      btn.setAttribute('aria-pressed', isPlaying ? 'true' : 'false');
      btn.textContent = isPlaying
        ? `🔊 Silenciar música (${trackIdx + 1}/${PLAYLIST.length})`
        : '🔇 Activar música';
    }

    function detachFirstInteraction() {
      document.removeEventListener('pointerdown', onFirstInteraction);
      document.removeEventListener('keydown', onFirstInteraction);
    }

    async function tryStartAudio() {
      if (!mp3Available || userMuted || isPlaying) return;
      try {
        await audioEl.play();
        isPlaying = true;
        consecutiveErrors = 0;
        detachFirstInteraction();
        updateBtnState();
      } catch (_) {
        // Navegador bloquea autoplay hasta el primer toque o clic válido del visitante
      }
    }

    function onFirstInteraction() {
      tryStartAudio();
    }

    audioEl.addEventListener('canplaythrough', () => {
      consecutiveErrors = 0;
      if (!mp3Available) {
        mp3Available = true;
        updateBtnState();
        tryStartAudio();
        if (!isPlaying && !userMuted) {
          document.addEventListener('pointerdown', onFirstInteraction);
          document.addEventListener('keydown', onFirstInteraction);
        }
      }
    });

    audioEl.addEventListener('ended', () => {
      trackIdx = (trackIdx + 1) % PLAYLIST.length;
      audioEl.src = trackUrl(trackIdx);
      if (userMuted) {
        isPlaying = false;
        updateBtnState();
        return;
      }
      audioEl.play().then(() => {
        isPlaying = true;
        consecutiveErrors = 0;
        updateBtnState();
      }).catch(() => {
        isPlaying = false;
        updateBtnState();
      });
    });

    audioEl.addEventListener('error', () => {
      consecutiveErrors += 1;
      if (consecutiveErrors >= PLAYLIST.length) {
        mp3Available = false;
        isPlaying = false;
        detachFirstInteraction();
        btn.hidden = true;
        return;
      }
      trackIdx = (trackIdx + 1) % PLAYLIST.length;
      audioEl.src = trackUrl(trackIdx);
      if (isPlaying && !userMuted) {
        audioEl.play().catch(() => {});
      }
    });

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!mp3Available) return;
      if (isPlaying) {
        userMuted = true;
        detachFirstInteraction();
        audioEl.pause();
        isPlaying = false;
      } else {
        userMuted = false;
        audioEl.play().then(() => {
          isPlaying = true;
          consecutiveErrors = 0;
          detachFirstInteraction();
          updateBtnState();
        }).catch(() => {});
      }
      updateBtnState();
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!document.body || !document.body.classList.contains('theme-navidad')) return;
    initSnow();
    initChristmasMusic();
  });
})();
