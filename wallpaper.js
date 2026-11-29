/* Living ASCII Portrait
 * Every glyph is a particle. They scatter in from random places, settle onto
 * the portrait, then keep shimmering. Move the mouse / finger to push them
 * around; click or press SPACE to blow the portrait apart and rebuild it.
 *
 * Data comes from portrait-data.js  ->  window.PORTRAIT = { cols, rows, rows: [...] }
 * Make your own with tools/convert.html (no install) or tools/make_portrait.py
 */
(() => {
  'use strict';

  // ---------- settings you can tweak ----------
  const CONFIG = {
    ramp: " .,:;+=?*#%@",   // dark -> bright; index = brightness level
    cellAspect: 0.55,        // glyph width / height (monospace is ~0.55)
    minLevel: 1,             // skip cells darker than this ramp index
    assembleMs: 2600,        // how long the build-up takes
    stagger: 0.55,           // 0 = all at once, 1 = very staggered
    spring: 0.085,           // pull towards home position
    damping: 0.80,           // velocity decay (lower = stiffer)
    mouseRadius: 90,         // px
    mouseForce: 5.5,
    shimmer: 0.035,          // chance per frame a glyph flickers to a neighbour level
    color: [236, 236, 232],  // glyph colour
    glow: true,
    autoReplayMs: 0          // e.g. 20000 to rebuild every 20 s, 0 = off
  };
  // --------------------------------------------

  const data = window.PORTRAIT;
  const canvas = document.getElementById('wallpaper');
  const ctx = canvas.getContext('2d');
  if (!data || !data.rows) {
    document.body.insertAdjacentHTML('beforeend',
      '<p style="color:#ccc;font:16px monospace;padding:24px;position:fixed">portrait-data.js is missing or empty.</p>');
    return;
  }

  const RAMP = CONFIG.ramp;
  const LEVELS = RAMP.length;
  const COLS = data.cols, ROWS = data.rows.length;

  let W = 0, H = 0, DPR = 1, cellW = 0, cellH = 0, offX = 0, offY = 0;
  let atlas = [];            // pre-rendered glyph sprites, one per ramp level
  let particles = [];
  let startTime = performance.now();
  const mouse = { x: -9999, y: -9999, down: false };

  const rand = (a, b) => a + Math.random() * (b - a);
  const easeOutCubic = t => 1 - Math.pow(1 - t, 3);

  /* ---- glyph atlas: draw each character once, blit it many times ---- */
  function buildAtlas() {
    atlas = [];
    const pw = Math.ceil(cellW * DPR * 1.6), ph = Math.ceil(cellH * DPR * 1.2);
    const [r, g, b] = CONFIG.color;
    for (let i = 0; i < LEVELS; i++) {
      const c = document.createElement('canvas');
      c.width = pw; c.height = ph;
      const x = c.getContext('2d');
      const ch = RAMP[i];
      if (ch !== ' ') {
        const a = 0.35 + 0.65 * (i / (LEVELS - 1));
        x.fillStyle = `rgba(${r},${g},${b},${a})`;
        x.font = `${Math.round(cellH * DPR * 0.98)}px "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace`;
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        if (CONFIG.glow && i > LEVELS * 0.6) { x.shadowColor = `rgba(${r},${g},${b},0.5)`; x.shadowBlur = 3 * DPR; }
        x.fillText(ch, pw / 2, ph / 2);
      }
      atlas.push(c);
    }
    atlas.pw = pw; atlas.ph = ph;
  }

  /* ---- layout: fit portrait into the window ("contain") ---- */
  function layout() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);

    const cw = W / COLS;
    const ch = H / ROWS;
    // cell must keep glyph aspect: cellW = cellH * aspect
    cellH = Math.min(cw / CONFIG.cellAspect, ch);
    cellW = cellH * CONFIG.cellAspect;
    offX = (W - cellW * COLS) / 2;
    offY = (H - cellH * ROWS) / 2;
    buildAtlas();
  }

  /* ---- build particles from the data ---- */
  function build() {
    particles = [];
    const cx = COLS / 2, cy = ROWS / 2;
    const maxD = Math.hypot(cx, cy);
    for (let row = 0; row < ROWS; row++) {
      const line = data.rows[row];
      for (let col = 0; col < COLS; col++) {
        const lvl = Math.min(LEVELS - 1, Math.max(0, parseInt(line[col] || '0', 36)));
        if (lvl < CONFIG.minLevel) continue;
        const hx = offX + (col + 0.5) * cellW;
        const hy = offY + (row + 0.5) * cellH;
        // start somewhere scattered, biased to fly in from the edges
        const ang = Math.random() * Math.PI * 2;
        const dist = rand(0.2, 0.9) * Math.max(W, H);
        particles.push({
          hx, hy, lvl, shown: lvl,
          x: W / 2 + Math.cos(ang) * dist,
          y: H / 2 + Math.sin(ang) * dist,
          vx: 0, vy: 0,
          // distance from centre gives a ripple, plus a little noise
          delay: CONFIG.stagger * ((Math.hypot(col - cx, (row - cy) * 0.6) / maxD) * 0.7 + Math.random() * 0.3)
        });
      }
    }
    startTime = performance.now();
  }

  /* ---- scatter again (click / space) ---- */
  function explode() {
    for (const p of particles) {
      const a = Math.random() * Math.PI * 2, s = rand(8, 26);
      p.vx += Math.cos(a) * s;
      p.vy += Math.sin(a) * s;
    }
  }

  /* ---- main loop ---- */
  function frame(now) {
    const t = (now - startTime) / CONFIG.assembleMs;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#070707';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const { pw, ph } = atlas;
    const sw = pw / DPR, sh = ph / DPR;
    const mr2 = CONFIG.mouseRadius * CONFIG.mouseRadius;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const local = (t - p.delay) / (1 - CONFIG.stagger * 0.9);

      if (local < 1) {
        // assembling: glide along an eased path from start to home
        const k = easeOutCubic(Math.max(0, Math.min(1, local)));
        if (!p.sx) { p.sx = p.x; p.sy = p.y; }
        if (local <= 0) { p.x = p.sx; p.y = p.sy; }
        else {
          p.x = p.sx + (p.hx - p.sx) * k;
          p.y = p.sy + (p.hy - p.sy) * k;
          // dimmer while travelling
        }
        p.vx = p.vy = 0;
      } else {
        p.sx = 0;
        // alive: spring home + mouse repulsion
        const dx = p.x - mouse.x, dy = p.y - mouse.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < mr2 && d2 > 0.01) {
          const d = Math.sqrt(d2);
          const f = (1 - d / CONFIG.mouseRadius) * CONFIG.mouseForce * (mouse.down ? 2.2 : 1);
          p.vx += (dx / d) * f;
          p.vy += (dy / d) * f;
        }
        p.vx += (p.hx - p.x) * CONFIG.spring;
        p.vy += (p.hy - p.y) * CONFIG.spring;
        p.vx *= CONFIG.damping; p.vy *= CONFIG.damping;
        p.x += p.vx; p.y += p.vy;

        // shimmer: occasionally flicker to a neighbouring brightness level
        if (Math.random() < CONFIG.shimmer) {
          p.shown = Math.max(CONFIG.minLevel, Math.min(LEVELS - 1, p.lvl + (Math.random() < 0.5 ? -1 : 1)));
        } else if (Math.random() < 0.08) {
          p.shown = p.lvl;
        }
      }

      if (p.x < -sw || p.x > W + sw || p.y < -sh || p.y > H + sh) continue;
      ctx.drawImage(atlas[p.shown], (p.x - sw / 2) * DPR, (p.y - sh / 2) * DPR);
    }

    if (CONFIG.autoReplayMs && now - startTime > CONFIG.autoReplayMs) build();
    requestAnimationFrame(frame);
  }

  /* ---- input ---- */
  const setPointer = e => {
    const r = canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
  };
  canvas.addEventListener('pointermove', setPointer);
  canvas.addEventListener('pointerdown', e => { mouse.down = true; setPointer(e); });
  window.addEventListener('pointerup', () => { mouse.down = false; });
  canvas.addEventListener('pointerleave', () => { mouse.x = mouse.y = -9999; });
  window.addEventListener('keydown', e => {
    if (e.code === 'Space') { e.preventDefault(); explode(); }
    if (e.key === 'r' || e.key === 'R') build();
  });
  canvas.addEventListener('dblclick', explode);

  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { layout(); build(); }, 150);
  });

  layout();
  build();
  requestAnimationFrame(frame);

  // for headless testing / screenshots
  window.__ascii = { rebuild: build, explode, particles: () => particles.length };
})();
