/* ==========================================================================
   Vicky GurumiS — Detalles navideños sutiles (nieve + música navideña)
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

    const MP3_PATH = 'assets/audio/navidad.mp3';
    // Melodía suave estilo cajita musical (Jingle Bells fragmento) como respaldo si aún no hay MP3
    const MELODY = [
      [659.25, 0.28], [659.25, 0.28], [659.25, 0.56],
      [659.25, 0.28], [659.25, 0.28], [659.25, 0.56],
      [659.25, 0.28], [783.99, 0.28], [523.25, 0.36], [587.33, 0.2], [659.25, 0.85],
      [698.46, 0.28], [698.46, 0.28], [698.46, 0.36], [698.46, 0.2],
      [698.46, 0.28], [659.25, 0.28], [659.25, 0.28], [659.25, 0.28],
      [659.25, 0.28], [587.33, 0.28], [587.33, 0.28], [659.25, 0.28], [587.33, 0.52], [783.99, 0.85],
    ];

    let isPlaying = false;
    let audioEl = null;
    let audioCtx = null;
    let noteTimer = null;
    let noteIdx = 0;

    function updateBtnState() {
      btn.classList.toggle('is-playing', isPlaying);
      btn.setAttribute('aria-pressed', isPlaying ? 'true' : 'false');
      btn.textContent = isPlaying ? '🔊 Pausar música' : '🎄 Música navideña';
    }

    function stopAudio() {
      isPlaying = false;
      if (noteTimer) {
        clearTimeout(noteTimer);
        noteTimer = null;
      }
      if (audioEl) {
        try {
          audioEl.pause();
          audioEl.currentTime = 0;
        } catch (_) {
          // Ignorar error de pausa
        }
      }
      if (audioCtx && audioCtx.state === 'running') {
        try {
          audioCtx.suspend();
        } catch (_) {
          // Ignorar
        }
      }
      updateBtnState();
    }

    function playNextNote() {
      if (!isPlaying || !audioCtx) return;
      const item = MELODY[noteIdx % MELODY.length];
      noteIdx += 1;
      const freq = item[0];
      const dur = item[1];
      const now = audioCtx.currentTime;

      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.045, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.14, dur * 0.92));

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + dur);

      noteTimer = setTimeout(playNextNote, Math.round(dur * 1000));
    }

    function startMusicBoxFallback() {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) {
        stopAudio();
        return;
      }
      if (!audioCtx) {
        audioCtx = new Ctx();
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume();
      }
      noteIdx = 0;
      isPlaying = true;
      updateBtnState();
      playNextNote();
    }

    async function startAudio() {
      isPlaying = true;
      updateBtnState();

      try {
        if (!audioEl) {
          audioEl = new Audio(MP3_PATH);
          audioEl.loop = true;
          audioEl.volume = 0.28;
          audioEl.preload = 'none';
        }
        await audioEl.play();
      } catch (_) {
        audioEl = null;
        startMusicBoxFallback();
      }
    }

    btn.addEventListener('click', () => {
      if (isPlaying) {
        stopAudio();
      } else {
        startAudio();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!document.body || !document.body.classList.contains('theme-navidad')) return;
    initSnow();
    initChristmasMusic();
  });
})();
