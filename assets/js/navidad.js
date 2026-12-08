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
    const COUNT = 46;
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
        y: startTop ? -12 - Math.random() * 80 : Math.random() * (height || window.innerHeight),
        r: 2.4 + Math.random() * 3.4,
        vy: 0.4 + Math.random() * 0.6,
        phase: Math.random() * Math.PI * 2,
        drift: 0.25 + Math.random() * 0.4,
        alpha: 0.78 + Math.random() * 0.22,
        star: Math.random() < 0.38,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 0.015,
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
        f.rot += f.vrot;
        f.y += f.vy;
        f.x += Math.sin(f.phase) * f.drift;
        if (f.y > height + 12) {
          flakes[i] = createFlake(true);
        }
        if (f.x > width + 12) f.x = -12;
        if (f.x < -12) f.x = width + 12;

        ctx.save();
        ctx.globalAlpha = f.alpha;
        ctx.shadowColor = 'rgba(95, 125, 150, 0.55)';
        ctx.shadowBlur = 5;
        if (f.star) {
          ctx.translate(f.x, f.y);
          ctx.rotate(f.rot);
          ctx.strokeStyle = 'rgb(255, 255, 255)';
          ctx.lineWidth = Math.max(1.2, f.r * 0.32);
          ctx.lineCap = 'round';
          const arm = f.r * 1.15;
          for (let k = 0; k < 3; k++) {
            ctx.beginPath();
            ctx.moveTo(-arm, 0);
            ctx.lineTo(arm, 0);
            ctx.stroke();
            ctx.rotate(Math.PI / 3);
          }
        } else {
          ctx.fillStyle = 'rgb(255, 255, 255)';
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(155, 180, 200, 0.35)';
          ctx.lineWidth = 0.6;
          ctx.stroke();
        }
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
    const wrap = document.getElementById('christmasAudioWrap') || btn;
    const volRange = document.getElementById('christmasVolRange');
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
    let savedVol = 0.18;
    const audioEl = new Audio(trackUrl(trackIdx));
    audioEl.loop = false;
    audioEl.volume = savedVol;
    audioEl.preload = 'auto';

    let userMuted = false;
    let isPlaying = false;
    let audioFailed = false;

    const GESTURE_EVENTS = ['pointerdown', 'touchstart', 'click', 'keydown'];

    function updateBtnState() {
      if (audioFailed) {
        wrap.hidden = true;
        return;
      }
      wrap.hidden = false;
      const muted = userMuted || audioEl.volume === 0;
      btn.classList.toggle('is-playing', isPlaying && !muted);
      btn.setAttribute('aria-pressed', (isPlaying && !muted) ? 'true' : 'false');
      btn.textContent = muted ? '🔇' : '🔊';
    }

    function detachFirstInteraction() {
      GESTURE_EVENTS.forEach((evt) => {
        document.removeEventListener(evt, onFirstInteraction);
      });
    }

    function attachFirstInteraction() {
      GESTURE_EVENTS.forEach((evt) => {
        document.addEventListener(evt, onFirstInteraction, { passive: true });
      });
    }

    async function tryStartAudio() {
      if (audioFailed || userMuted || isPlaying || audioEl.volume === 0) return;
      try {
        await audioEl.play();
        isPlaying = true;
        consecutiveErrors = 0;
        detachFirstInteraction();
        updateBtnState();
      } catch (_) {
        // Navegador bloquea autoplay sin gesto; se inicia en el primer toque o clic
      }
    }

    function onFirstInteraction(e) {
      if (wrap !== btn && e && e.target && wrap.contains(e.target)) return;
      tryStartAudio();
    }

    if (volRange) {
      volRange.value = String(Math.round(savedVol * 100));
      volRange.addEventListener('input', () => {
        const nextVol = Math.max(0, Math.min(100, Number(volRange.value) || 0)) / 100;
        if (nextVol <= 0) {
          userMuted = true;
          audioEl.volume = 0;
          audioEl.pause();
          isPlaying = false;
          detachFirstInteraction();
        } else {
          savedVol = nextVol;
          userMuted = false;
          audioEl.volume = nextVol;
          if (!isPlaying) {
            tryStartAudio();
          }
        }
        updateBtnState();
      });
    }

    audioEl.addEventListener('ended', () => {
      trackIdx = (trackIdx + 1) % PLAYLIST.length;
      audioEl.src = trackUrl(trackIdx);
      if (userMuted || audioEl.volume === 0) {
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
        audioFailed = true;
        isPlaying = false;
        detachFirstInteraction();
        wrap.hidden = true;
        return;
      }
      trackIdx = (trackIdx + 1) % PLAYLIST.length;
      audioEl.src = trackUrl(trackIdx);
      if (isPlaying && !userMuted && audioEl.volume > 0) {
        audioEl.play().catch(() => {});
      }
    });

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (audioFailed) return;
      if (isPlaying && !userMuted) {
        userMuted = true;
        detachFirstInteraction();
        audioEl.pause();
        isPlaying = false;
        if (volRange) volRange.value = '0';
        updateBtnState();
      } else {
        userMuted = false;
        if (audioEl.volume === 0) audioEl.volume = savedVol;
        if (volRange) volRange.value = String(Math.round(audioEl.volume * 100));
        audioEl.play().then(() => {
          isPlaying = true;
          consecutiveErrors = 0;
          detachFirstInteraction();
          updateBtnState();
        }).catch(() => {
          updateBtnState();
        });
      }
    });

    const slot = document.getElementById('headerAudioSlot');
    const mobileMq = window.matchMedia ? window.matchMedia('(max-width: 768px)') : null;
    let scrollIdleTimer = null;
    let interactingAudio = false;

    function syncAudioPlacement() {
      const isMobile = Boolean(mobileMq && mobileMq.matches);
      if (isMobile) {
        if (wrap !== btn && wrap.parentNode !== document.body) {
          document.body.appendChild(wrap);
        }
      } else {
        wrap.classList.remove('is-scroll-hidden');
        if (slot && wrap !== btn && wrap.parentNode !== slot) {
          slot.appendChild(wrap);
        }
      }
    }

    if (mobileMq) {
      if (typeof mobileMq.addEventListener === 'function') {
        mobileMq.addEventListener('change', syncAudioPlacement);
      } else if (typeof mobileMq.addListener === 'function') {
        mobileMq.addListener(syncAudioPlacement);
      }
    }

    const startAudioInteract = () => {
      interactingAudio = true;
      wrap.classList.remove('is-scroll-hidden');
      if (scrollIdleTimer) {
        clearTimeout(scrollIdleTimer);
        scrollIdleTimer = null;
      }
    };
    const endAudioInteract = () => {
      setTimeout(() => {
        interactingAudio = false;
      }, 120);
    };

    wrap.addEventListener('pointerdown', startAudioInteract, { passive: true });
    wrap.addEventListener('touchstart', startAudioInteract, { passive: true });
    document.addEventListener('pointerup', endAudioInteract, { passive: true });
    document.addEventListener('touchend', endAudioInteract, { passive: true });
    document.addEventListener('pointercancel', endAudioInteract, { passive: true });

    window.addEventListener('scroll', () => {
      if (!(mobileMq && mobileMq.matches) || interactingAudio || wrap.hidden) return;
      wrap.classList.add('is-scroll-hidden');
      if (scrollIdleTimer) clearTimeout(scrollIdleTimer);
      scrollIdleTimer = setTimeout(() => {
        wrap.classList.remove('is-scroll-hidden');
        scrollIdleTimer = null;
      }, 260);
    }, { passive: true });

    syncAudioPlacement();
    updateBtnState();
    attachFirstInteraction();
    tryStartAudio();
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!document.body || !document.body.classList.contains('theme-navidad')) return;
    initSnow();
    initChristmasMusic();
  });
})();
