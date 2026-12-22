/* ============================================================
   The globe in "Where I've worked".

   COBE (6 kB, self-hosted) draws the dotted earth. The routes,
   markers and names are drawn over it on a second canvas, using
   COBE's own projection. Point at a place in the list and the
   globe turns to face it; click to keep it there. Left alone it
   sways a little, never far enough to lose the places. The flat
   SVG map stays in the markup for browsers without WebGL.
   ============================================================ */
let createGlobe = null;      /* COBE is imported when the section comes near */

(function () {
  const canvas = document.getElementById('globe');
  const over = document.getElementById('routes');
  const wrap = document.getElementById('globewrap');
  if (!canvas || !over || !wrap) return;

  const buttons = [...document.querySelectorAll('.placebtn')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const { PI, sin, cos } = Math;

  /* cobe's own conventions: which way to turn to face a place, and where a place sits on the unit sphere */
  const anglesFor = (lat, lng) => [PI - ((lng * PI) / 180 - PI / 2), (lat * PI) / 180];
  const unit = (lat, lng) => {
    const a = (lat * PI) / 180, b = (lng * PI) / 180 - PI, c = cos(a);
    return [-c * cos(b), sin(a), c * sin(b)];
  };

  const places = buttons.map((b) => ({
    lat: +b.dataset.lat, lng: +b.dataset.lng, name: b.dataset.label, side: b.dataset.side || 'r',
    at: unit(+b.dataset.lat, +b.dataset.lng),
    home: b.classList.contains('home'), origin: b.classList.contains('origin'),
  }));

  /* great-circle routes: out from Thiruvananthapuram, and the one that led there */
  const home = places.findIndex((p) => p.home);
  const routes = places.map((p, i) => {
    if (i === home || home < 0) return null;
    const a = p.origin ? p.at : places[home].at, b = p.origin ? places[home].at : p.at;
    const w = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
    const pts = [];
    for (let k = 0; k <= 48; k++) {
      const t = k / 48, s = sin(w), u = sin((1 - t) * w) / s, v = sin(t * w) / s;
      pts.push([a.map((x, j) => x * u + b[j] * v), 1 + (0.02 + 0.2 * Math.min(1, w)) * sin(PI * t)]);
    }
    return { i, pts, origin: p.origin };
  }).filter(Boolean);

  /* ---------- palette, read from the page so themes stay in step ---------- */
  const hexToRgb = (hex) => {
    const v = hex.trim().replace('#', '');
    const n = parseInt(v.length === 3 ? v.split('').map((c) => c + c).join('') : v, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  let C = {};
  function palette() {
    const cs = getComputedStyle(document.documentElement);
    ['accent', 'ink', 'paper', 'warn'].forEach((k) => { C[k] = hexToRgb(cs.getPropertyValue('--' + k)); });
    const dark = C.paper[0] < 128;
    return {
      dark: dark ? 1 : 0,
      base: dark ? [0.33, 0.38, 0.44] : [0.87, 0.905, 0.93],
      glow: C.paper.map((v) => v / 255 * (dark ? 1.35 : 1)),
    };
  }
  const ink = (k, a) => 'rgba(' + C[k].join(',') + ',' + a + ')';

  /* ---------- state ---------- */
  const [phi0, theta0] = anglesFor(27, 49);      /* Europe and India both in view */
  let globe = null, phi = phi0, theta = theta0, base = phi0, tilt = theta0;
  let active = -1, pinned = -1, touched = 0;
  let pointerDown = false, lastX = 0, dragged = 0;

  /* ---------- routes, markers and names ---------- */
  const ctx = over.getContext('2d');
  function draw(size, dpr, now) {
    const px = Math.round(size * dpr);
    if (over.width !== px) { over.width = px; over.height = px; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    const c = cos(theta), d = cos(phi), e = sin(theta), f = sin(phi), R = size * 0.4;
    const view = (v, k) => {
      const x = d * v[0] + f * v[2], y = f * e * v[0] + c * v[1] - d * e * v[2], z = -f * c * v[0] + e * v[1] + d * c * v[2];
      return [size / 2 + x * R * k, size / 2 - y * R * k, z, Math.hypot(x, y) * k];
    };
    const near = (z) => Math.max(0, Math.min(1, (z + 0.02) / 0.22));
    ctx.lineCap = 'round';

    routes.forEach((r, n) => {
      const on = active === r.i || active === home, dim = active !== -1 && !on;
      const P = r.pts.map((q) => view(q[0], q[1]));
      for (let k = 1; k < P.length; k++) {
        const a = P[k - 1], b = P[k];
        const vis = b[2] > 0 ? near(b[2]) : b[3] > 1 ? 0.35 : 0;
        if (!vis || (r.origin && k % 4 > 1)) continue;
        ctx.strokeStyle = ink(r.origin ? 'warn' : 'accent', vis * (dim ? 0.22 : on ? 1 : 0.8));
        ctx.lineWidth = on ? 2.4 : 1.7;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
      if (!calm && !dim) {                          /* a point travels along each route */
        const t = ((now * 0.22 + n * 0.23) % 1.25) * 48;
        if (t < 48) {
          const a = P[Math.floor(t)], b = P[Math.min(48, Math.floor(t) + 1)], u = t % 1;
          if (a[2] > 0) { ctx.fillStyle = ink(r.origin ? 'warn' : 'accent', near(a[2])); ctx.beginPath(); ctx.arc(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, 3.4, 0, 7); ctx.fill(); }
        }
      }
    });

    const fs = Math.max(11.5, Math.min(14, size / 42));
    ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    places.forEach((p, i) => {
      const q = view(p.at, 1), a = near(q[2]);
      p.x = q[0]; p.y = q[1]; p.seen = a > 0.3;
      if (!a) return;
      const on = active === i, dim = active !== -1 && !on ? 0.45 : 1;
      if (on || (p.home && active === -1)) {
        const s = calm ? 0.5 : (now * 0.7) % 1;
        ctx.strokeStyle = ink('accent', a * (1 - s) * 0.9); ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(q[0], q[1], 6 + 15 * s, 0, 7); ctx.stroke();
      }
      ctx.fillStyle = ink(p.origin ? 'warn' : 'accent', a); ctx.strokeStyle = ink('paper', a); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(q[0], q[1], on || p.home ? 6 : 4.6, 0, 7); ctx.fill(); ctx.stroke();
      ctx.font = (on || p.home ? 600 : 500) + ' ' + fs + 'px Switzer, Arial, sans-serif';
      const tw = ctx.measureText(p.name).width + 14;
      let left = p.side[0] === 'l';                 /* a name that would leave the canvas changes sides */
      if (left && q[0] - tw < 0) left = false; else if (!left && q[0] + tw > size) left = true;
      const tx = q[0] + (left ? -12 : 12), ty = q[1] + (p.side[1] === 't' ? -7 : p.side[1] === 'b' ? 8 : 0);
      ctx.textAlign = left ? 'right' : 'left';
      ctx.strokeStyle = ink('paper', a * 0.92 * dim); ctx.lineWidth = 4.5; ctx.strokeText(p.name, tx, ty);
      ctx.fillStyle = ink('ink', a * dim); ctx.fillText(p.name, tx, ty);
    });
  }

  function build() {
    if (globe) { globe.destroy(); globe = null; }
    const p = palette();
    const size = canvas.clientWidth || 440;
    const dpr = Math.min(devicePixelRatio || 1, 2);

    globe = createGlobe(canvas, {
      devicePixelRatio: dpr,
      width: size * dpr,
      height: size * dpr,
      phi: 0,
      theta: 0,
      dark: p.dark,
      diffuse: 1.2,
      mapSamples: size > 500 ? 22000 : 15000,
      mapBrightness: p.dark ? 5.2 : 2.1,
      mapBaseBrightness: p.dark ? 0.05 : 0.14,
      baseColor: p.base,
      markerColor: [1, 1, 1],
      glowColor: p.glow,
      opacity: 1,
      markers: [],
      onRender: (state) => {
        const now = performance.now() / 1000;
        if (!pointerDown) {
          if (active === -1 && touched && now - touched > 5) {     /* a while after a drag, come back to the places */
            base += (phi0 - base) * 0.02; tilt += (theta0 - tilt) * 0.02;
          }
          const sway = calm || active !== -1 ? 0 : sin(now * 0.3) * 0.2;
          phi += (base + sway - phi) * 0.075;
        }
        theta += (tilt - theta) * 0.075;
        state.phi = phi;
        state.theta = theta;
        const s = canvas.clientWidth || size;
        state.width = s * dpr;
        state.height = s * dpr;
        draw(s, dpr, now);
      },
    });

    requestAnimationFrame(() => canvas.classList.add('on'));
    wrap.classList.add('live');
  }

  /* ---------- picking a place ---------- */
  const lead = wrap.querySelector('.placeslead'), hint = lead ? lead.textContent : '', small = matchMedia('(max-width:899px)');
  function tell(i) {                       /* on a phone the line above the names says what happened there */
    if (!lead) return;
    lead.textContent = i === -1 || !small.matches ? hint : '';
    if (i === -1 || !small.matches) return;
    const b = document.createElement('b');
    b.textContent = places[i].name + '. ';
    lead.append(b, buttons[i].querySelector('.what').textContent);
  }
  if (lead) lead.setAttribute('aria-live', 'polite');
  function go(i) {
    if (i !== active) tell(i);
    active = i;
    buttons.forEach((b, n) => b.setAttribute('aria-pressed', n === i ? 'true' : 'false'));
    if (i === -1) { touched = performance.now() / 1000 - 5; return; }
    const a = places[i].at, b = places[home < 0 ? i : home].at, m = a.map((v, k) => v * 0.68 + b[k] * 0.32), len = Math.hypot(...m);
    const [p1, t1] = anglesFor((Math.asin(m[1] / len) * 180) / PI, ((Math.atan2(m[2], -m[0]) + PI) * 180) / PI);
    /* take the short way round rather than unwinding the long way */
    base = p1 + Math.round((phi - p1) / (PI * 2)) * PI * 2;
    tilt = t1 * 0.8;
  }
  buttons.forEach((b, i) => {
    b.addEventListener('click', () => { pinned = pinned === i ? -1 : i; go(pinned); });
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') go(i); });
  });
  const list = wrap.querySelector('.placelist');
  if (list) list.addEventListener('pointerleave', () => go(pinned));

  /* ---------- drag to spin, or tap a marker ---------- */
  canvas.addEventListener('pointerdown', (e) => {
    pointerDown = true; lastX = e.clientX; dragged = 0; base = phi;
    canvas.classList.add('dragging');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointerDown) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    dragged += Math.abs(dx);
    base += dx * 0.006;
    phi = base;                      /* follow the finger exactly */
  });
  function endDrag(e) {
    if (!pointerDown) return;
    pointerDown = false;
    canvas.classList.remove('dragging');
    if (dragged > 4) {               /* a real drag, not a tap */
      pinned = -1; go(-1); touched = performance.now() / 1000;
    } else if (e && e.type === 'pointerup') {
      const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      let best = -1, near = 30;
      places.forEach((p, i) => { const q = Math.hypot(p.x - x, p.y - y); if (p.seen && q < near) { near = q; best = i; } });
      pinned = best === pinned ? -1 : best; go(pinned);
    }
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('lostpointercapture', endDrag);

  /* ---------- rebuild on theme change and on resize ---------- */
  let resizeTimer = null, builtAt = 0;
  addEventListener('resize', () => {
    if (!globe || canvas.clientWidth === builtAt) return;       /* a phone hiding its address bar is not a resize */
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { builtAt = canvas.clientWidth; build(); }, 200);
  }, { passive: true });

  const rebuild = () => { if (globe) build(); };
  new MutationObserver(rebuild).observe(document.documentElement, {
    attributes: true, attributeFilter: ['data-theme'],
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', rebuild);

  /* The library and WebGL start only when the section is about a screen
     away, so the first screen never pays for them. After that the globe
     only spends GPU time while it is actually on screen. */
  let started = false;
  function start() {
    if (started) return;
    started = true;
    import('./js/cobe.js').then((m) => {
      createGlobe = m.default;
      build();
      builtAt = canvas.clientWidth;
      new IntersectionObserver((entries) => {
        entries.forEach((en) => { if (globe && globe.toggle) globe.toggle(en.isIntersecting); });
      }, { threshold: 0.02 }).observe(wrap);
    }).catch(() => {
      /* no WebGL: the flat map is already in the markup, so just leave it */
      wrap.classList.remove('live', 'chips');
    });
  }
  if ('IntersectionObserver' in window) {
    const near = new IntersectionObserver((entries) => {
      if (entries.some((en) => en.isIntersecting)) { near.disconnect(); start(); }
    }, { rootMargin: '900px 0px' });
    near.observe(wrap);
  } else {
    start();
  }
})();
