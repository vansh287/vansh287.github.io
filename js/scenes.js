/* The drawings beside each project, one scene per research topic. Everything is
   made here on a canvas: no patient data, no dataset images. Where a scene shows
   a computation, the computation is real (the regression, the lines of sight, the
   drone's route, the grey-level histograms). A scene runs only while it is on
   screen; a visitor who asks for reduced motion gets one still frame. */
(function(){
  var cvs = Array.prototype.slice.call(document.querySelectorAll('canvas[data-teaser]'));
  if(!cvs.length) return;

  var still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var DPR = Math.min(2, window.devicePixelRatio || 1);
  var P = {}, FZ = 11, LOCK = '#a9d1ff', TAU = Math.PI * 2;

  /* ---------- helpers ---------- */
  /* colours come from where a drawing sits, so the same scene works on a light page and in the dark room */
  function readPalette(el){
    var s = getComputedStyle(el), p = {};
    ['ink','ink2','faint','rule','accent','paper','paper2','warn'].forEach(function(k){
      p[k] = s.getPropertyValue('--' + k).trim() || '#888888';
    });
    p.dark = rgb(p.paper)[0] < 128;
    return p;
  }
  function use(it){ if(!it.P) it.P = readPalette(it.c); P = it.P; }
  function rgb(hex){
    var h = hex.replace('#','');
    if(h.length === 3) h = h.replace(/./g, '$&$&');
    var n = parseInt(h, 16);
    return [n >> 16 & 255, n >> 8 & 255, n & 255];
  }
  function rgba(hex, a){ var c = rgb(hex); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function rng(seed){
    return function(){
      seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function gauss(R){ return Math.sqrt(-2 * Math.log(R() || 1e-9)) * Math.cos(TAU * R()); }
  function clamp(x, a, b){ return x < a ? a : x > b ? b : x; }
  function seg(t, a, b){ return clamp((t - a) / (b - a), 0, 1); }        /* progress of t through [a, b] */
  function soft(a, b, x){ x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function out3(x){ x = clamp(x, 0, 1); return 1 - Math.pow(1 - x, 3); }
  function inout(x){ x = clamp(x, 0, 1); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function canvas(w, h){ var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function font(k, weight){ return (weight || 600) + ' ' + (FZ * (k || 1)).toFixed(1) + 'px Switzer, "Helvetica Neue", Arial, sans-serif'; }

  /* a small filled label, used for "B-mode", "T", "unknown" and the like */
  function tag(ctx, s, x, y, bg, fg, align){
    ctx.font = font();
    var tw = ctx.measureText(s).width, px = FZ * .55, pw = tw + 2 * px, ph = FZ * 1.62;
    var left = align === 'right' ? x - pw : align === 'center' ? x - pw / 2 : x;
    ctx.fillStyle = bg; ctx.fillRect(left, y - ph, pw, ph);
    ctx.fillStyle = fg; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(s, left + px, y - FZ * .46);
    return pw;
  }
  function text(ctx, s, x, y, col, align, k, weight){
    ctx.font = font(k, weight); ctx.fillStyle = col; ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(s, x, y);
  }
  /* a closed, slightly irregular outline: what a segmentation contour looks like */
  function blob(cx, cy, rx, ry, k){
    var pts = [];
    for(var i = 0; i < 72; i++){
      var a = i / 72 * TAU;
      var f = 1 + .09 * Math.sin(2 * a + k) + .06 * Math.sin(3 * a + k * 1.7) + .035 * Math.cos(5 * a + k * .6);
      pts.push([cx + rx * f * Math.cos(a), cy + ry * f * Math.sin(a)]);
    }
    return pts;
  }
  function poly(ctx, pts, frac){
    var n = pts.length, m = frac === undefined ? n : Math.floor(n * frac);
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for(var i = 1; i <= m; i++){ var p = pts[i % n]; ctx.lineTo(p[0], p[1]); }
  }
  function shape(ctx, pts){
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for(var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }
  function dot(ctx, x, y, r){ ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }

  var SCENES = {};

  /* ---------- tomography: a probe circles the sample, every view is laid in its
     place, the views settle into one clean image, and the slices build a volume.
     A visitor can take the probe (hands(), further down): then the same drawing
     shows the places they have scanned instead of the ones it scans by itself ---------- */
  SCENES.tomo = {
    period: 14.4, still: 11.5,
    init: function(w, h){
      var wide = w / h > 1.9, R = rng(31);
      var rad = wide ? Math.min(.34 * h, .15 * w) : Math.min(.35 * h, .3 * w), n = Math.ceil(rad * 2 * Math.min(DPR, 1.5));
      var S = {wide:wide, rad:rad, cy:(wide ? .468 : .5) * h, cx:.5 * w, lx:.155 * w, vx:wide ? .845 * w : .5 * w, N:24, K:22, rings:[]};
      var raw = canvas(n, n), clean = canvas(n, n), a = raw.getContext('2d'), b = clean.getContext('2d');
      var ia = a.createImageData(n, n), ib = b.createImageData(n, n), lo = [11, 12, 16], hi = [238, 237, 232];
      var sp = new Float32Array(n * n), x, y, i, k;
      for(i = 0; i < n * n; i++) sp[i] = Math.sqrt(-2 * Math.log(R() || 1e-6));
      function wallAt(r, th){
        var mid = .6 + .035 * Math.sin(2 * th + .6) + .02 * Math.sin(3 * th), half = .19 + .035 * Math.cos(th + .5);
        return [1 / (1 + Math.exp((Math.abs(r - mid) / half - 1) * 14)), (r - mid) / half];
      }
      for(y = 0; y < n; y++) for(x = 0; x < n; x++){
        var u = (x + .5) / n * 2 - 1, v = (y + .5) / n * 2 - 1, r = Math.hypot(u, v);
        if(r > 1) continue;
        i = y * n + x;
        var th = Math.atan2(v, u), W = wallAt(r, th), wall = W[0];
        var s = (2 * sp[i] + sp[Math.max(0, i - 1)] + sp[Math.min(n * n - 1, i + 1)] + sp[Math.max(0, i - n)] + sp[Math.min(n * n - 1, i + n)]) / 6;
        var fib = .5 + .5 * Math.sin(th * 26 + W[1] * W[1] * Math.sign(W[1]) * 5 + W[1] * 3);
        var va = clamp((s - .35) * (.1 + .78 * wall), 0, 1), vb = .045 + wall * (.5 + .36 * fib), al = 255 * clamp((1 - r) * rad, 0, 1);
        for(k = 0; k < 3; k++){ ia.data[i * 4 + k] = lo[k] + (hi[k] - lo[k]) * va; ib.data[i * 4 + k] = lo[k] + (hi[k] - lo[k]) * vb; }
        ia.data[i * 4 + 3] = ib.data[i * 4 + 3] = al;
      }
      a.putImageData(ia, 0, 0); b.putImageData(ib, 0, 0);
      S.raw = raw; S.clean = clean;
      /* the wall on its own, transparent elsewhere; the fibres lean further with every level */
      var c0 = P.dark ? [98, 104, 116] : [44, 42, 37], c1 = P.dark ? [240, 239, 234] : [158, 152, 140], m = Math.ceil(rad * 1.5);
      var ang = new Float32Array(m * m), dep = new Float32Array(m * m), op = new Uint8Array(m * m);
      for(y = 0; y < m; y++) for(x = 0; x < m; x++){
        var U = (x + .5) / m * 2 - 1, V = (y + .5) / m * 2 - 1, q = Math.hypot(U, V);
        if(q > .95 || q < .25) continue;
        i = y * m + x; ang[i] = Math.atan2(V, U) * 26; var w2 = wallAt(q, ang[i] / 26); dep[i] = w2[1]; op[i] = 255 * clamp(w2[0] * 1.25 - .1, 0, 1);
      }
      for(k = 0; k < 6; k++){
        var rc = canvas(m, m), rx = rc.getContext('2d'), im = rx.createImageData(m, m), e = im.data;
        for(i = 0; i < m * m; i++){
          if(!op[i]) continue;
          var f = .5 + .5 * Math.sin(ang[i] + dep[i] * (3 + k * 1.5) + k * .7);
          e[i * 4] = c0[0] + (c1[0] - c0[0]) * f; e[i * 4 + 1] = c0[1] + (c1[1] - c0[1]) * f; e[i * 4 + 2] = c0[2] + (c1[2] - c0[2]) * f; e[i * 4 + 3] = op[i];
        }
        rx.putImageData(im, 0, 0); S.rings.push(rc);
      }
      S.vol = canvas(rad * 2.7 * DPR, rad * 2.6 * DPR);
      return S;
    },
    strip: function(ctx, S, a, x, y, k){                                    /* what the probe sees at angle a, upright */
      var hw = S.rad * .2 * k, len = S.rad * .94 * k;
      ctx.save(); ctx.beginPath(); ctx.rect(x - hw, y, hw * 2, len); ctx.clip();
      ctx.fillStyle = '#0b0c10'; ctx.fillRect(x - hw, y, hw * 2, len);
      ctx.translate(x, y + S.rad * 1.02 * k); ctx.rotate(-Math.PI / 2 - a);
      ctx.drawImage(S.raw, -S.rad * k, -S.rad * k, S.rad * 2 * k, S.rad * 2 * k);
      ctx.restore();
    },
    volume: function(ctx, S, built, cut, turn, alpha){
      var g = S.vol.getContext('2d'), W = S.vol.width / DPR, H = S.vol.height / DPR, K = S.K, rad = S.rad * .98, sq = .36, i;
      var gap = rad * .062, base = H / 2 + gap * (K - 1) / 2 + rad * .04;
      g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H);
      function lev(i){ var z = i / (K - 1); return {y:base - i * gap, s:rad * (.6 + .4 * Math.sin(Math.PI * (.1 + .52 * z)))}; }
      for(i = 0; i < K; i++){
        var on = clamp(built - i, 0, 1);
        if(on <= 0) break;
        var L = lev(i), above = cut !== null ? clamp(i - cut, 0, 1) : 0;
        if(above < .5){                                                                 /* the hollow gets darker the deeper it goes */
          g.globalCompositeOperation = 'source-atop'; g.fillStyle = rgba(P.dark ? '#0d0e12' : P.paper2, P.dark ? .34 : .3);
          g.beginPath(); g.ellipse(W / 2, L.y, L.s * .47, L.s * .47 * sq, 0, 0, TAU); g.fill(); g.globalCompositeOperation = 'source-over';
        }
        g.save();
        g.globalAlpha = on * (1 - .93 * above);
        g.translate(W / 2, L.y - (1 - out3(on)) * rad * .5); g.scale(L.s, L.s * sq); g.rotate(turn + i * .09);
        g.drawImage(S.rings[i % 6], -1, -1, 2, 2);
        g.restore();
        if(i % 2){ g.globalCompositeOperation = 'source-atop'; g.globalAlpha = .06; g.fillStyle = P.paper2; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; }
      }
      var gr = g.createLinearGradient(W / 2 - rad, 0, W / 2 + rad, 0);                  /* light from the right */
      gr.addColorStop(0, rgba(P.paper2, .5)); gr.addColorStop(.5, rgba(P.paper2, .06)); gr.addColorStop(1, rgba(P.paper2, 0));
      g.globalCompositeOperation = 'source-atop'; g.fillStyle = gr; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = alpha;
      ctx.drawImage(S.vol, S.vx - W / 2, S.cy - H / 2, W, H);
      if(cut !== null){                                                                /* a plane reads through it, level by level */
        var C = lev(cut), yy = S.cy - H / 2 + C.y, rr = rad * .98;
        ctx.beginPath(); ctx.ellipse(S.vx, yy, rr, rr * sq, 0, 0, TAU);
        ctx.fillStyle = rgba(P.accent, .2); ctx.fill(); ctx.strokeStyle = P.accent; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.save(); ctx.translate(S.vx, yy); ctx.scale(C.s, C.s * sq); ctx.rotate(turn + cut * .09);      /* the level it is reading, lit */
        ctx.drawImage(S.rings[Math.round(cut) % 6], -1, -1, 2, 2); ctx.restore();
      }
      ctx.globalAlpha = 1;
    },
    draw: function(ctx, w, h, t, S, it){
      var N = S.N, rad = S.rad, cx = S.cx, cy = S.cy, half = rad * .2, a0 = -Math.PI / 2, step = TAU / N, i, self = this;
      var H = it.hand && it.hand.on ? it.hand : null, T = t, beat = t, seen = [], slip = 0, cur, live, stack;
      function turnOf(i){ return a0 + i * step; }
      if(H){                                                                              /* the visitor has the probe */
        T = H.time(); t = Math.min(T, 13.45); beat = H.beat; seen = H.seen; cur = H.at; live = !H.full && !H.hop;
        stack = [cur].concat(seen.slice(-4).reverse().map(turnOf));
      } else {
        var pos = seg(t, .4, 6.2) * N, done = Math.min(N, Math.floor(pos + .35));
        for(i = 0; i < done; i++) seen.push(i);
        cur = turnOf(Math.min(pos, N - 1)); live = pos < N;
        stack = (done ? seen.slice(-5).reverse() : [0]).map(turnOf);
        if(live && done) slip = (pos + .35) % 1 * .999;
      }
      var merge = inout(seg(t, 6.4, 7.6)), fly = inout(seg(t, 7.7, 8.8)), built = 1 + (S.K - 1) * inout(seg(t, 8.5, 10.7)),
          fade = H ? 1 : 1 - seg(t, 13.7, 14.3), show = H ? 1 : fade * seg(t, .1, .4);
      var cutT = T > 13.45 ? seg((T - 13.45) % 6.5, 4, 6.5) : seg(T, 10.9, 13.4), cut = T > 10.9 ? (S.K - 1) * (.5 + .5 * Math.cos(cutT * TAU)) : null;
      var turn = (T - 7.7) * .32, narrowVol = !S.wide && fly > 0;

      function lane(a){                                                                   /* the strip one view covers, from the rim to just past the middle */
        var ca = Math.cos(a), sa = Math.sin(a), r0 = rad * .1;
        ctx.moveTo(cx + ca * rad - sa * half, cy + sa * rad + ca * half);
        ctx.lineTo(cx + ca * rad + sa * half, cy + sa * rad - ca * half);
        ctx.lineTo(cx + ca * r0 + sa * half, cy + sa * r0 - ca * half);
        ctx.lineTo(cx + ca * r0 - sa * half, cy + sa * r0 + ca * half);
        ctx.closePath();
      }

      if(!narrowVol){
        /* the rim of the sample, and the places where the probe takes a view */
        ctx.strokeStyle = rgba(P.ink, .2 * (1 - merge)); ctx.lineWidth = 1; ctx.setLineDash([2, 5]); dot(ctx, cx, cy, rad); ctx.stroke(); ctx.setLineDash([]);
        for(i = 0; i < N; i++){
          var an = turnOf(i), hit = seen.indexOf(i) >= 0;
          ctx.strokeStyle = hit ? rgba(P.accent, .9 * (1 - merge) + .1) : rgba(P.ink, .28 * (1 - merge) + .02); ctx.lineWidth = hit ? 2 : 1.2;
          ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * rad * 1.08, cy + Math.sin(an) * rad * 1.08); ctx.lineTo(cx + Math.cos(an) * rad * 1.14, cy + Math.sin(an) * rad * 1.14); ctx.stroke();
        }
        ctx.globalAlpha = fade;
        /* only what some view has seen is painted; in the visitor's hands also what the probe sees right now */
        if(seen.length && merge < 1){
          ctx.save(); ctx.beginPath();
          seen.forEach(function(i){ lane(turnOf(i)); });
          if(H && live) lane(cur);
          ctx.clip(); ctx.drawImage(S.raw, cx - rad, cy - rad, rad * 2, rad * 2); ctx.restore();
        }
        if(merge > 0){
          ctx.save(); dot(ctx, cx, cy, rad * merge); ctx.clip();                          /* the clean image opens from the centre */
          ctx.drawImage(S.clean, cx - rad, cy - rad, rad * 2, rad * 2); ctx.restore();
          if(merge < 1){ dot(ctx, cx, cy, rad * merge); ctx.strokeStyle = LOCK; ctx.lineWidth = 1.5; ctx.stroke(); }
        }
        /* the probe, and its beam while it is looking */
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(cur); ctx.globalAlpha = show;
        if(live){
          var gr = ctx.createLinearGradient(rad * 1.04, 0, rad * .1, 0);
          gr.addColorStop(0, rgba(P.accent, H ? .42 : .55)); gr.addColorStop(1, rgba(P.accent, .05));
          ctx.fillStyle = gr; ctx.fillRect(rad * .1, -half, rad * .94, half * 2);
          ctx.strokeStyle = LOCK; ctx.lineWidth = 1.2;
          for(i = 0; i < 4; i++){                                                          /* pulses travelling in */
            var px = rad * (1.03 - .93 * ((beat * .9 + i / 4) % 1));
            ctx.beginPath(); ctx.moveTo(px, -half); ctx.lineTo(px, half); ctx.stroke();
          }
        }
        ctx.fillStyle = P.accent; ctx.fillRect(rad * 1.04, -half * 1.14, rad * .07, half * 2.28);
        if(!it.place) ctx.fillRect(rad * 1.11, -half * .5, rad * .1, half);
        ctx.restore();
      }

      if(S.wide){
        /* left: what the probe sees, with the last few views behind it */
        var k = 1.28 * 1.044, sy = cy - rad * .47 * k + 8, hw = half * k, len = rad * .94 * k;
        for(i = stack.length - 1; i >= 0; i--){
          var off = i + slip;
          ctx.globalAlpha = i === 0 ? 1 : .5 - .1 * i;
          self.strip(ctx, S, stack[i], S.lx - off * 13 + 13, sy - off * 7 + 7, k);
          ctx.strokeStyle = i === 0 ? P.accent : rgba(P.ink, .35); ctx.lineWidth = i === 0 ? 1.5 : 1;
          ctx.strokeRect(S.lx - off * 13 + 13 - hw, sy - off * 7 + 7, hw * 2, len);
        }
        ctx.globalAlpha = 1;
        /* right: an outline of the volume to come, then the volume */
        var gA = Math.max(1 - seg(t, 8.6, 10), seg(t, 13.8, 14.3));
        if(gA > 0){
          ctx.strokeStyle = rgba(P.ink, .26 * gA); ctx.lineWidth = 1; ctx.setLineDash([3, 5]);
          for(i = 0; i < 5; i++){ var z = i / 4, rr = rad * .98 * (.6 + .4 * Math.sin(Math.PI * (.1 + .52 * z))) * .82, yy = cy + rad * .69 - z * rad * 1.3;
            ctx.beginPath(); ctx.ellipse(S.vx, yy, rr, rr * .36, 0, 0, TAU); ctx.stroke(); }
          ctx.setLineDash([]);
        }
        if(fly > 0){
          if(fly < 1){                                                                      /* the finished slice crosses over and tips flat */
            var fx = cx + (S.vx - cx) * fly, fy = cy + rad * .69 * fly - Math.sin(fly * Math.PI) * rad * .25;
            ctx.save(); ctx.globalAlpha = fade * (1 - soft(.8, 1, fly)); ctx.translate(fx, fy); ctx.scale(1 - .4 * fly, (1 - .4 * fly) * (1 - .64 * fly)); ctx.rotate(turn);
            ctx.drawImage(S.clean, -rad, -rad, rad * 2, rad * 2); ctx.restore();
          }
          if(fly > .8) self.volume(ctx, S, built, cut, turn, fade * soft(.8, 1, fly));
        }
        /* small arrows and a caption under each stage */
        var al = w > 900 ? 11 : 8;
        [[.305, .4, 6.4], [.695, 7.6, 10.7]].forEach(function(q){
          var x = q[0] * w, on = t > q[1] && t < q[2];
          ctx.strokeStyle = on ? P.accent : rgba(P.ink, .3); ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(x - al, cy); ctx.lineTo(x + al, cy); ctx.moveTo(x + al * .45, cy - al * .55); ctx.lineTo(x + al, cy); ctx.lineTo(x + al * .45, cy + al * .55); ctx.stroke();
        });
        var by = h - FZ * 1.25;
        text(ctx, 'One view at a time: ' + Math.max(1, seen.length) + ' of ' + N, S.lx, by, t < 6.3 ? P.ink : P.faint, 'center', 1.06, 500);
        text(ctx, merge > .5 ? 'One clean image' : 'Each view in its place', cx, by, t < 7.7 ? P.ink : P.faint, 'center', 1.06, 500);
        text(ctx, 'One volume', S.vx, by, t > 8.4 ? P.ink : P.faint, 'center', 1.06, 500);
      } else {
        if(narrowVol) self.volume(ctx, S, built, cut, turn, fade);
        ctx.globalAlpha = fade;
        if(seen.length && merge < .5) tag(ctx, H ? seen.length + ' of ' + N + ' views' : seen.length + (seen.length === 1 ? ' view' : ' views'), 10, 10 + FZ * 1.62, P.ink, P.paper);
        if(merge >= .5) tag(ctx, fly > .5 ? 'one volume' : 'one image', 10, 10 + FZ * 1.62, P.accent, P.paper);
      }
      ctx.globalAlpha = 1;
      if(it.place) it.place(cur, narrowVol ? 0 : show);
    }
  };

  /* ---------- QuantUS: raw RF lines become a B-mode image behind a sweep,
     then the lesion's grey levels are counted against the tissue round it ---------- */
  SCENES.quantus = {
    period: 9.4, still: 6.9,
    init: function(w, h){
      var R = rng(7), fw = Math.ceil(w / 1.6), fh = Math.ceil(h / 1.6);
      var f = new Float32Array(fw * fh), g = new Float32Array(fw * fh);
      var lx = .62 * fw, ly = .55 * fh, lr = .2 * Math.min(fw, fh), x, y, i, d;
      var inn = [], out = [], bins = 18;
      for(i = 0; i < bins; i++){ inn.push(0); out.push(0); }
      for(y = 0; y < fh; y++) for(x = 0; x < fw; x++){
        var sp = Math.sqrt(-2 * Math.log(R() || 1e-6));                      /* Rayleigh speckle */
        var depth = y / fh, wob = Math.sin(x / fw * 5 + 1) * .012;
        var tissue = .5 + .13 * Math.sin(depth * 7 + x / fw * 1.4)
                   + 1.1 * Math.exp(-Math.pow((depth - .17 - wob) / .02, 2)) + .5 * Math.exp(-Math.pow((depth - .27 - wob * 1.4) / .014, 2))
                   + .8 * Math.exp(-Math.pow((depth - .9 + wob * 2) / .03, 2));      /* fascia, and a deep boundary */
        d = Math.hypot((x - lx) / lr, (y - ly) / (lr * .8)) * (1 + .05 * Math.sin(3 * Math.atan2(y - ly, x - lx)));
        var lesion = d < 1 ? .13 + .87 * d * d * d : 1;                       /* a dark (hypoechoic) lesion */
        var rim = .5 * Math.exp(-Math.pow((d - 1.02) / .1, 2)), below = y > ly && Math.abs(x - lx) < lr * .8 ? 1.22 : 1;
        f[y * fw + x] = sp * (tissue * lesion * below + rim) * (1 - .36 * depth);
      }
      for(y = 0; y < fh; y++) for(x = 0; x < fw; x++){                         /* speckle is elongated sideways */
        i = y * fw + x;
        g[i] = (2 * f[i] + f[x > 0 ? i - 1 : i] + f[x < fw - 1 ? i + 1 : i] + .6 * f[x > 1 ? i - 2 : i] + .6 * f[x < fw - 2 ? i + 2 : i]) / 5.2;
        d = Math.hypot((x - lx) / lr, (y - ly) / (lr * .8));
        var b = clamp(Math.floor(clamp(g[i] / 1.35, 0, .999) * bins), 0, bins - 1);
        if(d < .85) inn[b]++; else if(d > 1.35 && d < 2.1) out[b]++;
      }
      var oc = canvas(fw, fh), octx = oc.getContext('2d'), img = octx.createImageData(fw, fh), lo = [11, 12, 16], hi = [240, 239, 234];
      for(i = 0; i < fw * fh; i++){
        var v = Math.pow(clamp(g[i] / 1.55, 0, 1), .85);
        for(var k = 0; k < 3; k++) img.data[i * 4 + k] = lo[k] + (hi[k] - lo[k]) * v;
        img.data[i * 4 + 3] = 255;
      }
      octx.putImageData(img, 0, 0);
      var mi = Math.max.apply(0, inn), mo = Math.max.apply(0, out);
      var cols = Math.max(14, Math.round(w / 11)), ph = [];
      for(i = 0; i < cols; i++) ph.push(R() * TAU);
      return {oc:oc, g:g, fw:fw, fh:fh, cols:cols, dx:w / cols, ph:ph, k:fw / w,
              lx:.62 * w, ly:.55 * h, lr:.2 * Math.min(w, h),
              inn:inn.map(function(q){ return q / mi; }), out:out.map(function(q){ return q / mo; })};
    },
    draw: function(ctx, w, h, t, S){
      ctx.fillStyle = '#0d0e12'; ctx.fillRect(0, 0, w, h);
      var back = seg(t, 8.3, 9.2), sx = -10 + (w + 20) * inout(seg(t, .5, 4.4));

      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, Math.max(0, sx), h); ctx.clip();
      ctx.globalAlpha = 1 - back;
      ctx.drawImage(S.oc, 0, 0, w, h);
      ctx.restore();

      ctx.strokeStyle = LOCK; ctx.lineWidth = 1;
      for(var c = 0; c < S.cols; c++){
        var x0 = (c + .5) * S.dx, a = x0 > sx ? .8 : back * .8;
        if(a <= 0) continue;
        ctx.globalAlpha = a;
        var fx = Math.min(S.fw - 1, Math.floor(x0 * S.k));
        ctx.beginPath();
        for(var y = 0; y <= h; y += 1.5){
          var e = S.g[Math.min(S.fh - 1, Math.floor(y * S.k)) * S.fw + fx];
          var xx = x0 + Math.min(S.dx * .62, e * S.dx * .42) * Math.sin(y * 1.05 + S.ph[c] + t * 5);
          if(y === 0) ctx.moveTo(xx, y); else ctx.lineTo(xx, y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      if(sx > 0 && sx < w && back === 0){
        var gr = ctx.createLinearGradient(sx - 46, 0, sx, 0);
        gr.addColorStop(0, rgba(LOCK, 0)); gr.addColorStop(1, rgba(LOCK, .3));
        ctx.fillStyle = gr; ctx.fillRect(sx - 46, 0, 46, h);
        ctx.fillStyle = LOCK; ctx.fillRect(sx - 1, 0, 2, h);
      }

      var roi = out3(seg(t, 4.5, 5.2)) * (1 - back), hp = out3(seg(t, 5.1, 6.3));
      if(roi > 0){
        var rr = S.lr * (1.7 - .55 * roi);
        ctx.globalAlpha = roi; ctx.strokeStyle = LOCK; ctx.lineWidth = 1.6; ctx.setLineDash([5, 4]); ctx.lineDashOffset = -t * 9;
        ctx.beginPath(); ctx.ellipse(S.lx, S.ly, rr, rr * .84, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
        /* the two histograms, counted from the pixels on screen */
        var bw = Math.min(.33 * w, 190), bh = bw * .56, bx = FZ, by = h - FZ - bh, n = S.inn.length, i, cw;
        ctx.fillStyle = 'rgba(11,12,16,.86)'; ctx.fillRect(bx, by, bw, bh);
        var ix = bx + FZ * .9, iw = bw - FZ * 1.8, iy = by + bh - FZ * .9, ih = bh - FZ * 3.1; cw = iw / n;
        ctx.fillStyle = 'rgba(240,239,234,.34)';
        for(i = 0; i < n; i++) ctx.fillRect(ix + i * cw, iy - S.out[i] * ih * hp, cw - 1, S.out[i] * ih * hp);
        ctx.fillStyle = LOCK;
        for(i = 0; i < n; i++) ctx.fillRect(ix + i * cw + 1, iy - S.inn[i] * ih * hp, Math.max(1, cw - 3), S.inn[i] * ih * hp);
        text(ctx, 'lesion', ix, by + FZ * 1.5, LOCK, 'left', .96); var lw = ctx.measureText('lesion  ').width;
        text(ctx, 'tissue', ix + lw, by + FZ * 1.5, 'rgba(240,239,234,.72)', 'left', .96);
        ctx.globalAlpha = 1;
      }
      if(sx > 80 && back < .5) tag(ctx, 'B-mode', 10, 10 + FZ * 1.62, 'rgba(240,239,234,.94)', '#14151a');
      if(sx < w - 60 || back > .5) tag(ctx, 'raw RF', w - 10, 10 + FZ * 1.62, LOCK, '#10131a', 'right');
    }
  };

  /* ---------- PET/CT: find it, stage it, say what happens next ---------- */
  SCENES.petct = {
    period: 9.6, still: 7.6,
    init: function(w, h){
      var vw = Math.round(.6 * w), s = Math.min(h * 1.02, vw * .98), n = Math.round(s * Math.min(1.4, DPR)), R = rng(17), x, y, i;
      var c = canvas(n, n), g = c.getContext('2d'), im = g.createImageData(n, n), nz = new Float32Array(n * n);
      for(i = 0; i < n * n; i++) nz[i] = gauss(R);
      function el(u, v, a, b, rx, ry, rot){                                       /* scaled distance to a tilted ellipse */
        var p = u - a, q = v - b; if(rot){ var co = Math.cos(rot), si = Math.sin(rot), p2 = p * co + q * si; q = -p * si + q * co; p = p2; }
        return Math.sqrt(p * p / (rx * rx) + q * q / (ry * ry));
      }
      function put(val, to, d, e){ return val + (to - val) * (1 - soft(1 - e, 1 + e, d)); }
      var muscles = [[.6, .22, .16, .3, -.32], [.29, .66, .29, .17, .5], [.62, -.2, .1, .22, .15], [.2, .27, .1, .07, .2]];
      for(y = 0; y < n; y++) for(x = 0; x < n; x++){
        var u = (x + .5) / n * 2 - 1, v = (y + .5) / n * 2 - 1, au = Math.abs(u), val = 0;
        var wid = .87 - .3 * Math.pow(Math.max(0, -v - .1), 1.5), b = Math.pow(Math.pow(au / wid, 2.4) + Math.pow(Math.abs(v - .02) / .88, 2.4), 1 / 2.4);
        i = y * n + x;
        if(b < 1.02){
          val = b > .965 ? .44 : .2;                                                /* skin, then fat */
          val = put(val, .47, b / .9, .02);                                          /* muscle */
          for(var mm = 0; mm < 4; mm++){
            var m = muscles[mm], dm = el(au, v, m[0], m[1], m[2], m[3], m[4]);
            if(dm < 1.22) val = put(put(val, .25, dm / 1.13, .07), .53, dm, .07);       /* a thin fat plane round each muscle */
          }
          val = put(val, .36, el(au, v, .47, -.02, .13, .12, .3), .16);                /* glands */
          val = put(val, .52, el(u, v, 0, -.33, .31, .27), .09);                       /* tongue base */
          if(au < .014 && v > -.55 && v < -.12) val -= .1;
          val = put(val, .76, el(au, v, .36, .19, .045, .045), .18);                   /* carotid, jugular */
          val = put(val, .69, el(au, v, .45, .28, .066, .05, .4), .16);
          if(v < 0 && au < .62){                                                      /* mandible, thinning out towards the joint */
            var dv = Math.abs(v - (-.76 + 2.05 * u * u)) / Math.sqrt(1 + 16.8 * u * u) * (1 + 3 * soft(-.3, -.04, v));
            if(dv < .075) val += (put(put(val, 1, dv / .06, .14), .66, dv / .028, .35) - val) * (1 - soft(-.16, -.05, v));
          }
          val = put(val, .92, el(au, v, .25, .45, .12, .055, .1), .12); val = put(val, .45, el(au, v, .27, .45, .034, .03), .2);
          var vb = el(u, v, 0, .42, .2, .14);
          val = put(val, .98, vb, .06); val = put(val, .7, vb / .82, .12);              /* vertebra */
          var ca = el(u, v, 0, .645, .1, .078);
          if(v > .55) val = put(val, .97, ca / 1.42, .07);
          val = put(val, .36, ca, .1); val = put(val, .52, ca / .56, .2);
          val = put(val, .95, el(u, v, 0, .82, .032, .08), .16);
          val = put(val, .015, el(u, v, 0, .03, .15, .07), .09);                       /* airway */
          val += (.6 * nz[i] + .4 * nz[Math.max(0, i - 1)] + .4 * nz[Math.max(0, i - n)]) * .034;
          val *= 1 - soft(.99, 1.02, b);
        }
        i *= 4; val = clamp(val, 0, 1);
        im.data[i] = 11 + 226 * val; im.data[i + 1] = 12 + 224 * val; im.data[i + 2] = 16 + 214 * val; im.data[i + 3] = 255;
      }
      g.putImageData(im, 0, 0);
      var cx = vw * .5, cy = h * .5, H = s / 2, spots = [
        {u:.215, v:-.03, r:.145, k:1.3, label:'T'}, {u:.5, v:.2, r:.088, k:2.6, label:'N'}, {u:-.46, v:.25, r:.064, k:4.1, label:'N'}];
      spots.forEach(function(q){ q.x = cx + q.u * H; q.y = cy + q.v * H; q.R = q.r * H; q.c = blob(q.x, q.y, q.R * 1.16, q.R * 1.02, q.k); });
      /* the node's greatest diameter, measured on its own outline */
      var node = spots[1].c, best = [0, 0, 0], j;
      for(i = 0; i < node.length; i++) for(j = i + 1; j < node.length; j++){ var L = Math.hypot(node[i][0] - node[j][0], node[i][1] - node[j][1]); if(L > best[0]) best = [L, i, j]; }
      return {ct:c, s:s, vw:vw, cx:cx, cy:cy, spots:spots, dA:node[best[1]], dB:node[best[2]]};
    },
    draw: function(ctx, w, h, t, S){
      var fade = 1 - seg(t, 8.8, 9.5), pet = inout(seg(t, .5, 1.7));
      ctx.fillStyle = '#0b0c10'; ctx.fillRect(0, 0, S.vw, h);
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, S.vw, h); ctx.clip();
      ctx.drawImage(S.ct, S.cx - S.s / 2, S.cy - S.s / 2, S.s, S.s);
      /* uptake: the PET laid over the CT */
      S.spots.forEach(function(q){
        var r = q.R * 1.62, gr = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
        gr.addColorStop(0, 'rgba(255,240,205,.98)'); gr.addColorStop(.3, 'rgba(244,178,104,.92)'); gr.addColorStop(.62, 'rgba(206,104,42,.55)'); gr.addColorStop(1, 'rgba(150,60,20,0)');
        ctx.globalAlpha = pet * fade; ctx.fillStyle = gr; dot(ctx, q.x, q.y, r); ctx.fill();
      });
      /* outlines trace on, one structure after another */
      ctx.lineWidth = 2; ctx.strokeStyle = LOCK;
      S.spots.forEach(function(q, i){
        var p = out3(seg(t, 1.7 + i * .4, 2.9 + i * .4));
        if(p <= 0) return;
        ctx.globalAlpha = fade; ctx.strokeStyle = LOCK; ctx.lineWidth = 2; poly(ctx, q.c, p); ctx.stroke();
        var lp = seg(t, 3 + i * .3, 3.3 + i * .3);
        if(lp > 0){ ctx.globalAlpha = fade * lp; tag(ctx, q.label, q.x + (i === 2 ? -q.R * 1.3 : q.R * 1.3), q.y - q.R * 1.05, LOCK, '#10131a', i === 2 ? 'right' : 'left'); }
      });
      /* a caliper on the node: the stage is read off a measurement */
      var dp = inout(seg(t, 4.2, 4.9));
      if(dp > 0){
        var A = S.dA, B = S.dB, ex = A[0] + (B[0] - A[0]) * dp, ey = A[1] + (B[1] - A[1]) * dp, L = Math.hypot(B[0] - A[0], B[1] - A[1]), nx = -(B[1] - A[1]) / L * 5, ny = (B[0] - A[0]) / L * 5;
        ctx.globalAlpha = fade; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(ex, ey); ctx.moveTo(A[0] - nx, A[1] - ny); ctx.lineTo(A[0] + nx, A[1] + ny); ctx.moveTo(ex - nx, ey - ny); ctx.lineTo(ex + nx, ey + ny); ctx.stroke();
      }
      ctx.restore();
      ctx.globalAlpha = 1;

      /* right: the three answers */
      var x0 = S.vw + .055 * w, x1 = w - .05 * w, W = x1 - x0, y = .15 * h;
      function scale(name, n, to, a, b, yy){
        var p = inout(seg(t, a, b)), gap = W / (n - 1), at = to * p, i;
        text(ctx, name, x0, yy, P.ink2, 'left', 1.02, 500);
        var ly = yy + FZ * 1.75;
        ctx.strokeStyle = rgba(P.ink, .22); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0, ly); ctx.lineTo(x1, ly); ctx.stroke();
        ctx.globalAlpha = fade; ctx.strokeStyle = P.accent; ctx.beginPath(); ctx.moveTo(x0, ly); ctx.lineTo(x0 + at * gap, ly); ctx.stroke(); ctx.globalAlpha = 1;
        for(i = 0; i < n; i++){ dot(ctx, x0 + i * gap, ly, 3.4); ctx.fillStyle = P.paper2; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = rgba(P.ink, .4); ctx.stroke();
          text(ctx, String(i), x0 + i * gap, ly + FZ * 1.75, i === to && p > .98 ? P.ink : P.faint, 'center', .92, 500); }
        if(p > 0){ ctx.globalAlpha = fade; dot(ctx, x0 + at * gap, ly, 6); ctx.fillStyle = P.accent; ctx.fill(); ctx.globalAlpha = 1; }
      }
      scale('N stage', 4, 2, 4.8, 5.5, y);
      scale('T stage', 5, 3, 5.3, 6, y + .235 * h);
      /* recurrence-free survival: a Kaplan-Meier step curve draws in */
      var ky = y + .47 * h, kb = h - .1 * h, kh = kb - ky - FZ, kp = seg(t, 6, 7.5);
      text(ctx, w > 420 ? 'Recurrence-free survival' : 'Survival', x0, ky, P.ink2, 'left', 1.02, 500);
      ctx.strokeStyle = rgba(P.ink, .3); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x0, ky + FZ); ctx.lineTo(x0, kb); ctx.lineTo(x1, kb); ctx.stroke();
      var steps = [[0, 1], [.1, .95], [.18, .9], [.27, .84], [.36, .8], [.46, .74], [.58, .7], [.7, .66], [.84, .63], [1, .63]];
      ctx.save(); ctx.beginPath(); ctx.rect(x0, ky, W * kp + 1, kb - ky); ctx.clip(); ctx.globalAlpha = fade;
      ctx.beginPath();
      steps.forEach(function(q, i){ var X = x0 + q[0] * W, Y = ky + FZ + (1 - q[1]) * kh * 1.7;
        if(i === 0) ctx.moveTo(X, Y); else { ctx.lineTo(X, ky + FZ + (1 - steps[i - 1][1]) * kh * 1.7); ctx.lineTo(X, Y); } });
      ctx.strokeStyle = P.accent; ctx.lineWidth = 2; ctx.stroke();
      ctx.lineTo(x1, kb); ctx.lineTo(x0, kb); ctx.closePath(); ctx.fillStyle = rgba(P.accent, .12); ctx.fill();
      ctx.restore();
    }
  };

  /* ---------- driving scene: a street in true perspective; classes fill in,
     and one animal has no class ---------- */
  SCENES.road = {
    period: 9, still: 6.4,
    init: function(w, h){
      var map, photo = canvas(w * DPR, h * DPR), flat = canvas(w * DPR, h * DPR), self = this;
      var K = P.dark
        ? {sky:'#2f4059', bld:'#55545c', veg:'#456d5a', road:'#3e5378', walk:'#655a7a', veh:'#86aee3', rick:'#cdb267', pole:'#92909a', per:'#c98a9a', line:'#5a719b'}
        : {sky:'#c3d5e8', bld:'#c2bdb1', veg:'#93b69d', road:'#8199bf', walk:'#b7abc9', veh:'#2f62a6', rick:'#c29a3a', pole:'#8b877c', per:'#b8647a', line:'#a3b6d4'};
      [[photo, null], [flat, K]].forEach(function(q){ var c = q[0].getContext('2d'); c.scale(DPR, DPR); c.lineJoin = 'round'; c.lineCap = 'round'; map = self.street(c, w, h, q[1]); });
      return {photo:photo, flat:flat, cow:map};
    },
    street: function(c, w, h, K){
      var R = rng(5), f = 1.02 * h, vx = .5 * w, hy = .43 * h, cam = 1.5, i, j;
      function S(X, Y, Z){ return [vx + f * X / Z, hy + f * (cam - Y) / Z]; }
      function quad(a, b, d, e, col){ shape(c, [a, b, d, e]); c.fillStyle = col; c.fill(); }
      function gray(v, Z){ v = v + (.8 - v) * clamp((Z - 4) / 90, 0, .8); v = Math.round(clamp(v, 0, 1) * 255); return 'rgb(' + v + ',' + v + ',' + Math.round(v * 1.015) + ')'; }
      /* sky */
      if(K){ c.fillStyle = K.sky; c.fillRect(0, 0, w, h); }
      else { var g = c.createLinearGradient(0, 0, 0, hy); g.addColorStop(0, '#a9adb3'); g.addColorStop(1, '#dcdddc'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
      /* ground, pavements, road */
      function strip(x0, x1, col){ quad(S(x0, 0, 1.4), S(x0, 0, 160), S(x1, 0, 160), S(x1, 0, 1.4), col); }
      strip(-40, 40, K ? K.walk : '#8b8b89'); strip(-6.4, 6.4, K ? K.walk : '#9a9a97');
      if(!K){ var rg = c.createLinearGradient(0, hy, 0, h); rg.addColorStop(0, '#9b9c9d'); rg.addColorStop(1, '#55575a'); strip(-3.7, 3.7, rg); } else strip(-3.7, 3.7, K.road);
      for(i = 0; i < 16; i++){ var z = 2 + i * 6; quad(S(-.07, 0, z), S(-.07, 0, z + 2.8), S(.07, 0, z + 2.8), S(.07, 0, z), K ? K.line : 'rgba(236,236,230,.86)'); }
      [-3.45, 3.38].forEach(function(X){ quad(S(X, 0, 1.4), S(X, 0, 120), S(X + .08, 0, 120), S(X + .08, 0, 1.4), K ? K.line : 'rgba(236,236,230,.55)'); });
      /* buildings, far to near on each side */
      [-1, 1].forEach(function(sd){
        var Z = 1.6, list = [];
        while(Z < 100){ var len = 5 + R() * 7; list.push({a:Z, b:Z + len, H:6.5 + R() * 8, v:.5 + R() * .24, X:sd * (6.5 + R() * .7)}); Z += len; }
        list.reverse().forEach(function(b){
          var X = b.X, v = sd < 0 ? b.v * .84 : b.v;
          quad(S(X, 0, b.b), S(X, b.H, b.b), S(X + sd * 9, b.H, b.b), S(X + sd * 9, 0, b.b), K ? K.bld : gray(v * .8, b.b));
          quad(S(X, 0, b.a), S(X, b.H, b.a), S(X, b.H, b.b), S(X, 0, b.b), K ? K.bld : gray(v, (b.a + b.b) / 2));
          if(b.a < 44) quad(S(X, 0, b.a), S(X, b.H, b.a), S(X + sd * 9, b.H, b.a), S(X + sd * 9, 0, b.a), K ? K.bld : gray(v * .9, b.a));
          if(b.a < 60) for(var fl = 3.6; fl < b.H - 1.2; fl += 2.9) for(var q = b.a + .7; q < b.b - 1.2; q += 2.1){
            var lit = R(); if(!K) quad(S(X, fl, q), S(X, fl + 1.5, q), S(X, fl + 1.5, q + 1.2), S(X, fl, q + 1.2), lit > .8 ? gray(.86, q) : gray(v * .52, q)); }
          var sign = R();
          if(!K && b.a < 60){
            quad(S(X, .1, b.a + .4), S(X, 2.4, b.a + .4), S(X, 2.4, b.b - .4), S(X, .1, b.b - .4), gray(v * .62, b.a));       /* shop front */
            quad(S(X, 2.5, b.a + .2), S(X, 3.1, b.a + .2), S(X, 3.1, b.b - .2), S(X, 2.5, b.b - .2), gray(sign > .5 ? .92 : .3, b.a));
          }
          if(K){ c.strokeStyle = 'rgba(20,21,26,.16)'; c.lineWidth = 1; shape(c, [S(X, 0, b.a), S(X, b.H, b.a), S(X, b.H, b.b), S(X, 0, b.b)]); c.stroke(); }
        });
      });
      /* trees */
      function tree(X, Z, s){
        var a = S(X, 0, Z), b = S(X, 2.4 * s, Z), k = f / Z;
        c.strokeStyle = K ? K.veg : gray(.24, Z); c.lineWidth = Math.max(1, .22 * k); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
        for(j = 0; j < 15; j++){ var an = R() * TAU, rr = Math.sqrt(R()) * 1.25 * s, r1 = R(), r2 = R(); dot(c, b[0] + Math.cos(an) * rr * k, b[1] - .9 * s * k + Math.sin(an) * rr * k * .8, (.55 + r1 * .35) * s * k); c.fillStyle = K ? K.veg : gray(.2 + .16 * r2 + (Math.sin(an) < 0 ? .1 : 0), Z); c.fill(); }
      }
      tree(5.3, 40, 1.3); tree(-5.4, 34, 1.2); tree(5.2, 23, 1.35); tree(-5.5, 13.5, 1.15);
      /* poles and the wires between them */
      var tops = [];
      [52, 34, 21, 11.5, 5.4].forEach(function(Z){ var a = S(4.7, 0, Z), b = S(4.7, 7.6, Z), k = f / Z, l = S(4, 7, Z), r = S(5.4, 7, Z); c.strokeStyle = K ? K.pole : gray(.22, Z); c.lineWidth = Math.max(1, .16 * k); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.moveTo(l[0], l[1]); c.lineTo(r[0], r[1]); c.stroke(); tops.push([l, r]); });
      if(!K){ c.strokeStyle = 'rgba(40,41,44,.6)'; c.lineWidth = 1; for(i = 0; i < tops.length - 1; i++) for(j = 0; j < 2; j++){ var p = tops[i][j], q = tops[i + 1][j]; c.beginPath(); c.moveTo(p[0], p[1]); c.quadraticCurveTo((p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + 8, q[0], q[1]); c.stroke(); } }
      function shadow(X, Z, W){ if(K) return; var a = S(X, 0, Z), k = f / Z; c.beginPath(); c.ellipse(a[0], a[1] - .02 * k, W * .62 * k, .16 * k, 0, 0, TAU); c.fillStyle = 'rgba(20,21,24,.45)'; c.fill(); }
      function at(X, Z, draw){ var a = S(X, 0, Z), k = f / Z; c.save(); c.translate(a[0], a[1]); c.scale(k, -k); draw(); c.restore(); }
      function body(pts, col){ shape(c, pts); c.fillStyle = col; c.fill(); }
      /* people on the pavement */
      function person(X, Z, v){ shadow(X, Z, .5); at(X, Z, function(){ var col = K ? K.per : gray(v, Z);
        body([[-.2, .8], [-.24, 1.38], [-.13, 1.5], [.13, 1.5], [.24, 1.38], [.2, .8]], col); body([[-.19, .85], [-.2, 0], [-.05, 0], [0, .7], [.06, 0], [.2, 0], [.19, .85]], K ? K.per : gray(v * .55, Z)); dot(c, 0, 1.64, .125); c.fillStyle = K ? K.per : gray(.34, Z); c.fill(); }); }
      person(-4.9, 17, .7); person(-4.3, 9.6, .78); person(5.6, 14, .3);
      /* cars, further on */
      function car(X, Z, v){ shadow(X, Z, 1.8); at(X, Z, function(){
        body([[-.72, .1], [-.72, .34], [-.5, .34], [-.5, .1]], K ? K.veh : '#1d1e20'); body([[.72, .1], [.72, .34], [.5, .34], [.5, .1]], K ? K.veh : '#1d1e20');
        body([[-.84, .24], [-.87, .55], [-.84, .86], [-.66, .95], [-.52, 1.42], [-.4, 1.49], [.4, 1.49], [.52, 1.42], [.66, .95], [.84, .86], [.87, .55], [.84, .24]], K ? K.veh : gray(v, Z));
        if(!K){ body([[-.56, .97], [-.45, 1.38], [.45, 1.38], [.56, .97]], gray(.18, Z)); body([[-.8, .62], [-.8, .82], [-.56, .82], [-.6, .62]], gray(.3, Z)); body([[.8, .62], [.8, .82], [.56, .82], [.6, .62]], gray(.3, Z)); body([[-.2, .45], [-.2, .57], [.2, .57], [.2, .45]], gray(.95, Z)); } }); }
      car(-1.5, 27, .5); car(1.7, 19, .84);
      /* an auto-rickshaw, the vehicle a European dataset never shows */
      shadow(1.72, 8.6, 1.5); at(1.72, 8.6, function(){
        [-.6, .44].forEach(function(q){ body([[q, .02], [q, .44], [q + .16, .44], [q + .16, .02]], K ? K.rick : '#17181a'); });
        body([[-.64, .3], [-.68, 1.0], [-.6, 1.55], [-.44, 1.76], [.44, 1.76], [.6, 1.55], [.68, 1.0], [.64, .3]], K ? K.rick : gray(.36, 6));
        if(!K){ body([[-.64, .3], [-.67, .88], [.67, .88], [.64, .3]], gray(.6, 6)); body([[-.34, 1.12], [-.34, 1.5], [.34, 1.5], [.34, 1.12]], gray(.72, 6)); body([[-.22, .5], [-.22, .66], [.22, .66], [.22, .5]], gray(.95, 6)); dot(c, -.54, .68, .055); c.fillStyle = gray(.92, 6); c.fill(); dot(c, .54, .68, .055); c.fill(); }
      });
      /* the cow, standing where no training image put one */
      var Z0 = 5.9, X0 = -1.35, k0 = f / Z0, a0 = S(X0, 0, Z0), L = 2.35, u = L / 100;
      shadow(X0, Z0, 2.3);
      c.save(); c.translate(a0[0] - 50 * u * k0, a0[1]); c.scale(u * k0, u * k0); c.translate(0, -60);
      c.beginPath();
      c.moveTo(10, 15); c.bezierCurveTo(22, 11, 40, 14, 53, 13); c.bezierCurveTo(60, 11, 64, 10, 69, 7); c.lineTo(72, 4); c.lineTo(71, 0); c.lineTo(75, 3.4); c.bezierCurveTo(79, 4, 81, 6, 83, 9);
      c.lineTo(92, 18); c.bezierCurveTo(95, 21, 93, 25, 89, 24.4); c.lineTo(81, 22.6); c.bezierCurveTo(77, 25, 75, 28, 73, 32); c.bezierCurveTo(72, 37, 70, 40, 67.5, 41.5);
      c.lineTo(66.6, 60); c.lineTo(62.4, 60); c.lineTo(61.4, 44); c.lineTo(59, 44); c.lineTo(57.4, 60); c.lineTo(53.4, 60); c.lineTo(52.6, 42.4);
      c.bezierCurveTo(44, 45, 34, 44.6, 28, 41); c.lineTo(26.4, 45); c.lineTo(24.4, 60); c.lineTo(20.2, 60); c.lineTo(19.6, 46); c.lineTo(15.6, 40); c.lineTo(13.4, 60); c.lineTo(9.2, 60); c.lineTo(8.4, 36);
      c.bezierCurveTo(5, 29, 6, 20, 10, 15); c.closePath();
      if(K){ c.fillStyle = P.paper2; c.fill(); c.strokeStyle = rgba(P.ink, .55); c.lineWidth = 1.1; c.stroke(); }
      else { c.fillStyle = '#e9e7e1'; c.fill(); c.save(); c.clip(); c.fillStyle = '#6f6a62'; c.beginPath(); c.ellipse(24, 21, 13, 9, .3, 0, TAU); c.fill(); c.beginPath(); c.ellipse(52, 30, 9, 10, -.4, 0, TAU); c.fill(); c.beginPath(); c.ellipse(80, 10, 7, 6, .6, 0, TAU); c.fill(); c.fillStyle = 'rgba(40,38,34,.22)'; c.fillRect(0, 36, 100, 26); c.restore(); }
      c.strokeStyle = K ? rgba(P.ink, .55) : '#c9c5bb'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(8.4, 18); c.bezierCurveTo(3, 24, 5, 34, 3.4, 42); c.stroke();
      c.restore();
      return {x:a0[0] - 53 * u * k0, y:a0[1] - 66 * u * k0, w:104 * u * k0, h:70 * u * k0};
    },
    draw: function(ctx, w, h, t, S){
      var fade = 1 - seg(t, 8.1, 8.9), sx = w * inout(seg(t, .5, 3.6)), C = S.cow;
      ctx.drawImage(S.photo, 0, 0, w, h);
      if(sx > 0){ ctx.save(); ctx.beginPath(); ctx.rect(0, 0, sx, h); ctx.clip(); ctx.globalAlpha = fade; ctx.drawImage(S.flat, 0, 0, w, h); ctx.restore(); }
      if(sx > 0 && sx < w){
        var gr = ctx.createLinearGradient(sx - 46, 0, sx, 0); gr.addColorStop(0, rgba(LOCK, 0)); gr.addColorStop(1, rgba(LOCK, .34));
        ctx.fillStyle = gr; ctx.fillRect(sx - 46, 0, 46, h); ctx.fillStyle = LOCK; ctx.fillRect(sx - 1, 0, 2, h);
      }
      var bp = out3(seg(t, 3.7, 4.3));
      if(bp > 0){
        var g = (1 - bp) * 26, warn = P.warn;
        ctx.globalAlpha = fade * bp;
        ctx.setLineDash([6, 4]); ctx.lineDashOffset = -t * 14; ctx.strokeStyle = warn; ctx.lineWidth = 2;
        ctx.strokeRect(C.x - g, C.y - g, C.w + 2 * g, C.h + 2 * g); ctx.setLineDash([]);
        var cap = 'a cow, standing on the road', n = Math.floor(cap.length * seg(t, 5, 6.3));
        tag(ctx, n > 0 ? '“' + cap.slice(0, n) + (n < cap.length ? '' : '”') : 'unknown', C.x - 1, C.y - 4, warn, P.dark ? '#14151a' : '#ffffff');
        ctx.globalAlpha = 1;
      }
    }
  };

  /* ---------- statistical learning: Bayesian regression, point by point. The lines
     are draws from the posterior after the points seen so far; they really tighten ---------- */
  SCENES.fit = {
    period: 9.2, still: 7.4,
    init: function(w, h){
      var R = rng(29), pts = [], n = 22, i, z = [], order = [];
      for(i = 0; i < n; i++){ var x = .04 + .92 * (i + .2 + R() * .6) / n; pts.push([x, .24 + .5 * x + gauss(R) * .062]); order.push([R(), i]); }
      order.sort(function(a, b){ return a[0] - b[0]; });
      for(i = 0; i < 34; i++) z.push([gauss(R), gauss(R)]);
      return {pts:order.map(function(o){ return pts[o[1]]; }), z:z, m:{l:.06 * w, r:.05 * w, t:.13 * h, b:.1 * h}};
    },
    draw: function(ctx, w, h, t, S){
      var m = S.m, W = w - m.l - m.r, H = h - m.t - m.b, fade = 1 - seg(t, 8.4, 9.1), i, x, s;
      var X = function(x){ return m.l + x * W; }, Y = function(y){ return h - m.b - y * H; };
      /* posterior of (intercept, slope): prior N(.5 and 0, .3 squared), noise .065, each point eased in */
      var al = 1 / (.3 * .3), be = 1 / (.065 * .065), a = al, b = 0, d = al, p = al * .5, q = 0, seen = 0;
      S.pts.forEach(function(o, k){ var wt = out3(seg(t, .7 + k * .27, 1.05 + k * .27)); if(wt > 0) seen++; a += be * wt; b += be * wt * o[0]; d += be * wt * o[0] * o[0]; p += be * wt * o[1]; q += be * wt * o[0] * o[1]; });
      var D = a * d - b * b, c00 = d / D, c01 = -b / D, c11 = a / D, m0 = c00 * p + c01 * q, m1 = c01 * p + c11 * q;
      var l00 = Math.sqrt(c00), l10 = c01 / l00, l11 = Math.sqrt(Math.max(0, c11 - l10 * l10));
      ctx.strokeStyle = rgba(P.ink, .28); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(m.l, m.t * .7); ctx.lineTo(m.l, h - m.b); ctx.lineTo(w - m.r, h - m.b); ctx.stroke();
      ctx.save(); ctx.beginPath(); ctx.rect(m.l, m.t * .4, W, h - m.b - m.t * .4); ctx.clip();
      ctx.globalAlpha = fade;
      ctx.beginPath();
      for(i = 0; i <= 30; i++){ x = i / 30; s = 2 * Math.sqrt(c00 + 2 * c01 * x + c11 * x * x); ctx.lineTo(X(x), Y(m0 + m1 * x + s)); }
      for(i = 30; i >= 0; i--){ x = i / 30; s = 2 * Math.sqrt(c00 + 2 * c01 * x + c11 * x * x); ctx.lineTo(X(x), Y(m0 + m1 * x - s)); }
      ctx.closePath(); ctx.fillStyle = rgba(P.accent, .11); ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = rgba(P.accent, .34);
      S.z.forEach(function(z){ var e0 = m0 + l00 * z[0], e1 = m1 + l10 * z[0] + l11 * z[1]; ctx.beginPath(); ctx.moveTo(X(0), Y(e0)); ctx.lineTo(X(1), Y(e0 + e1)); ctx.stroke(); });
      ctx.strokeStyle = P.accent; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(X(0), Y(m0)); ctx.lineTo(X(1), Y(m0 + m1)); ctx.stroke();
      ctx.restore();
      S.pts.forEach(function(o, k){
        var e = seg(t, .55 + k * .27, .95 + k * .27); if(e <= 0) return;
        var k2 = out3(e), yy = Y(o[1]) - (1 - k2) * 34;
        ctx.globalAlpha = fade * k2; dot(ctx, X(o[0]), yy, 4.4); ctx.fillStyle = P.ink; ctx.fill(); ctx.strokeStyle = P.paper2; ctx.lineWidth = 1.5; ctx.stroke();
        if(e > .6 && e < 1){ dot(ctx, X(o[0]), yy, 4 + 16 * (e - .6)); ctx.strokeStyle = rgba(P.accent, 1 - e); ctx.stroke(); }
      });
      ctx.globalAlpha = fade;
      text(ctx, seen + (seen === 1 ? ' point' : ' points'), m.l + FZ, m.t * .5 + FZ * .9, P.ink2, 'left', 1.02, 500);
      text(ctx, 'slope ' + m1.toFixed(2) + ' ± ' + (2 * Math.sqrt(c11)).toFixed(2), w - m.r, m.t * .5 + FZ * .9, P.ink, 'right', 1.02);
      ctx.globalAlpha = 1;
    }
  };

  /* ---------- the drone: real terrain, real lines of sight, and a route planned
     to stay out of every one of them ---------- */
  SCENES.drone = {
    period: 11, still: 6.2,
    init: function(w, h){
      var G = 96, V = Math.round(G * h / w), cell = w / G, H = new Float32Array((G + 1) * (V + 1)), x, y, i, k;
      var hills = [[.2, .66, .17, 1], [.47, .2, .15, .86], [.6, .6, .13, .72], [.86, .74, .16, .95], [.03, .1, .16, .6], [.82, .06, .13, .5], [.38, .98, .13, .55]];
      function hgt(u, v){
        var s = .05 * Math.sin(u * 9 + 1) * Math.cos(v * 8) + .03 * Math.sin(u * 21 + v * 17);
        hills.forEach(function(q){ var dx = u - q[0], dy = (v - q[1]) * h / w * 1.25; s += q[3] * Math.exp(-(dx * dx + dy * dy) / (2 * q[2] * q[2] * .36)); });
        return s;
      }
      for(y = 0; y <= V; y++) for(x = 0; x <= G; x++) H[y * (G + 1) + x] = hgt(x / G, y / V);
      function at(px, py){ var gx = clamp(px / cell, 0, G - .001), gy = clamp(py / cell, 0, V - .001), a = gx | 0, b = gy | 0, u = gx - a, v = gy - b, o = b * (G + 1) + a;
        return (H[o] * (1 - u) + H[o + 1] * u) * (1 - v) + (H[o + G + 1] * (1 - u) + H[o + G + 2] * u) * v; }
      /* contour lines by marching squares */
      var levels = [];
      for(k = 1; k <= 11; k++){
        var lv = k * .095, pa = new Path2D();
        for(y = 0; y < V; y++) for(x = 0; x < G; x++){
          var o = y * (G + 1) + x, q = [H[o], H[o + 1], H[o + G + 2], H[o + G + 1]], pt = [], c = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
          for(i = 0; i < 4; i++){ var j = (i + 1) % 4; if((q[i] > lv) !== (q[j] > lv)){ var f = (lv - q[i]) / (q[j] - q[i]); pt.push([(c[i][0] + (c[j][0] - c[i][0]) * f) * cell, (c[i][1] + (c[j][1] - c[i][1]) * f) * cell]); } }
          for(i = 0; i + 1 < pt.length; i += 2){ pa.moveTo(pt[i][0], pt[i][1]); pa.lineTo(pt[i + 1][0], pt[i + 1][1]); }
        }
        levels.push(pa);
      }
      /* hillshade, lit from the upper left */
      var sw = Math.ceil(w / 2), sh = Math.ceil(h / 2), sc = canvas(sw, sh), sx = sc.getContext('2d'), im = sx.createImageData(sw, sh), ink = rgb(P.ink);
      for(y = 0; y < sh; y++) for(x = 0; x < sw; x++){
        var X = x * 2, Y = y * 2, nx = (at(X + 4, Y) - at(X - 4, Y)) * 7, ny = (at(X, Y + 4) - at(X, Y - 4)) * 7, l = -(nx + ny) * (P.dark ? .55 : .75);
        i = (y * sw + x) * 4; var col = l > 0 ? [255, 255, 255] : (P.dark ? [0, 0, 0] : ink);
        im.data[i] = col[0]; im.data[i + 1] = col[1]; im.data[i + 2] = col[2]; im.data[i + 3] = clamp(Math.abs(l) * (l > 0 ? (P.dark ? 46 : 190) : (P.dark ? 130 : 62)), 0, 200);
      }
      sx.putImageData(im, 0, 0);
      /* observers stand on hilltops; how far they see along a bearing ends where the ground hides it */
      var obs = [{x:.47 * w, y:.2 * h, a:1.75, sw:.75, ph:0}, {x:.6 * w, y:.6 * h, a:-2.75, sw:.6, ph:1.7}], reach = .4 * w;
      function sight(o, an){
        var z0 = at(o.x, o.y) + .24, best = -9, r, last = 0;
        for(r = cell * 1.5; r < reach; r += cell * .8){
          var X = o.x + Math.cos(an) * r, Y = o.y + Math.sin(an) * r;
          if(X < 0 || Y < 0 || X > w || Y > h) break;
          var s = (at(X, Y) + .02 - z0) / r; if(s >= best - 1e-6){ best = s; last = r; } else if((best - s) * r > .2) break;
        }
        return Math.max(last, cell * 2);
      }
      /* the ground they can ever see costs the route dearly; the cheapest path wins (Dijkstra) */
      var seen = new Float32Array(G * V);
      obs.forEach(function(o){ for(var an = o.a - o.sw - .42; an <= o.a + o.sw + .42; an += .012){ var L = sight(o, an) + cell * 2.5; for(var r = 0; r < L; r += cell * .6){ var gx = ((o.x + Math.cos(an) * r) / cell) | 0, gy = ((o.y + Math.sin(an) * r) / cell) | 0; if(gx >= 0 && gy >= 0 && gx < G && gy < V) seen[gy * G + gx] = 1; } } });
      var N = G * V, dist = new Float32Array(N).fill(1e9), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N), heap = [];
      var start = (Math.round(V * .88)) * G + 3, goal = Math.round(V * .16) * G + G - 6;
      function push(v, p){ heap.push([p, v]); var i = heap.length - 1; while(i){ var q = (i - 1) >> 1; if(heap[q][0] <= heap[i][0]) break; var s = heap[q]; heap[q] = heap[i]; heap[i] = s; i = q; } }
      function pop(){ var top = heap[0], e = heap.pop(); if(heap.length){ heap[0] = e; for(var i = 0;;){ var l = 2 * i + 1, r = l + 1, m = i; if(l < heap.length && heap[l][0] < heap[m][0]) m = l; if(r < heap.length && heap[r][0] < heap[m][0]) m = r; if(m === i) break; var s = heap[m]; heap[m] = heap[i]; heap[i] = s; i = m; } } return top[1]; }
      dist[start] = 0; push(start, 0);
      while(heap.length){
        var v = pop(); if(done[v]) continue; done[v] = 1; if(v === goal) break;
        var vx = v % G, vy = (v / G) | 0;
        for(var dy = -1; dy <= 1; dy++) for(var dx = -1; dx <= 1; dx++){
          if(!dx && !dy) continue; var ux = vx + dx, uy = vy + dy; if(ux < 1 || uy < 1 || ux > G - 2 || uy > V - 2) continue;
          var u = uy * G + ux, z = H[uy * (G + 1) + ux], cost = Math.hypot(dx, dy) * (1 + seen[u] * 60 + z * z * 5 + (Math.min(ux, uy, G - 1 - ux, V - 1 - uy) < 6 ? 5 : 0));
          if(dist[v] + cost < dist[u]){ dist[u] = dist[v] + cost; prev[u] = v; push(u, dist[u]); }
        }
      }
      var path = [], v2 = goal; while(v2 !== -1){ path.push([(v2 % G + .5) * cell, (((v2 / G) | 0) + .5) * cell]); v2 = prev[v2]; }
      path.reverse();
      for(k = 0; k < 14; k++) path = path.map(function(p, i){ return i && i < path.length - 1 ? [(path[i - 1][0] + 2 * p[0] + path[i + 1][0]) / 4, (path[i - 1][1] + 2 * p[1] + path[i + 1][1]) / 4] : p; });
      var len = [0]; for(i = 1; i < path.length; i++) len.push(len[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
      return {levels:levels, shade:sc, obs:obs, sight:sight, path:path, len:len, at:at};
    },
    draw: function(ctx, w, h, t, S){
      var fade = 1 - seg(t, 10.2, 10.9), i;
      ctx.drawImage(S.shade, 0, 0, w, h);
      S.levels.forEach(function(p, k){ ctx.strokeStyle = rgba(P.ink, (k % 4 === 3 ? .34 : .17)); ctx.lineWidth = k % 4 === 3 ? 1.2 : 1; ctx.stroke(p); });

      S.obs.forEach(function(o){
        var a = o.a + o.sw * Math.sin(t * .85 + o.ph), half = .36, n = 40;
        ctx.beginPath(); ctx.moveTo(o.x, o.y);
        for(i = 0; i <= n; i++){ var an = a - half + 2 * half * i / n, L = S.sight(o, an); ctx.lineTo(o.x + Math.cos(an) * L, o.y + Math.sin(an) * L); }
        ctx.closePath(); ctx.fillStyle = rgba(P.warn, .2); ctx.fill(); ctx.strokeStyle = rgba(P.warn, .6); ctx.lineWidth = 1; ctx.stroke();
        dot(ctx, o.x, o.y, 5); ctx.fillStyle = P.warn; ctx.fill(); ctx.strokeStyle = P.paper2; ctx.lineWidth = 1.6; ctx.stroke();
      });

      var u = inout(seg(t, .6, 9)) * S.len[S.len.length - 1], j = 1; while(j < S.len.length - 1 && S.len[j] < u) j++;
      var f = (u - S.len[j - 1]) / (S.len[j] - S.len[j - 1] || 1), d = [S.path[j - 1][0] + (S.path[j][0] - S.path[j - 1][0]) * f, S.path[j - 1][1] + (S.path[j][1] - S.path[j - 1][1]) * f], goal = S.path[S.path.length - 1];
      /* waypoint */
      ctx.strokeStyle = P.ink; ctx.lineWidth = 1.6; dot(ctx, goal[0], goal[1], 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(goal[0] - 12, goal[1]); ctx.lineTo(goal[0] + 12, goal[1]); ctx.moveTo(goal[0], goal[1] - 12); ctx.lineTo(goal[0], goal[1] + 12); ctx.stroke();
      var pp = seg(t, 9, 10.1); if(pp > 0 && pp < 1){ ctx.strokeStyle = rgba(P.accent, 1 - pp); ctx.lineWidth = 2; dot(ctx, goal[0], goal[1], 8 + 22 * pp); ctx.stroke(); }
      ctx.globalAlpha = fade;
      /* the route: planned ahead as dots, flown behind as a line */
      ctx.setLineDash([1, 7]); ctx.strokeStyle = rgba(P.accent, .75); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(d[0], d[1]); for(i = j; i < S.path.length; i++) ctx.lineTo(S.path[i][0], S.path[i][1]); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = P.accent; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(S.path[0][0], S.path[0][1]); for(i = 1; i < j; i++) ctx.lineTo(S.path[i][0], S.path[i][1]); ctx.lineTo(d[0], d[1]); ctx.stroke();
      /* twelve LiDAR rays, each ending where the slope rises past the drone */
      ctx.lineWidth = 1; ctx.fillStyle = P.accent; var z0 = S.at(d[0], d[1]) + .16;
      for(i = 0; i < 12; i++){ var b = i / 12 * TAU + t * .3, r = 6, mx = .085 * w; while(r < mx && S.at(d[0] + Math.cos(b) * r, d[1] + Math.sin(b) * r) < z0) r += 3; var ex = d[0] + Math.cos(b) * r, ey = d[1] + Math.sin(b) * r, hit = r < mx;
        ctx.strokeStyle = rgba(P.accent, hit ? .8 : .32); ctx.beginPath(); ctx.moveTo(d[0], d[1]); ctx.lineTo(ex, ey); ctx.stroke(); if(hit){ dot(ctx, ex, ey, 2.2); ctx.fill(); } }
      ctx.strokeStyle = P.paper2; ctx.lineWidth = 1.4;
      [[-5, -5], [5, -5], [-5, 5], [5, 5]].forEach(function(o){ dot(ctx, d[0] + o[0], d[1] + o[1], 3.4); ctx.fillStyle = P.accent; ctx.fill(); ctx.stroke(); });
      dot(ctx, d[0], d[1], 3.6); ctx.fillStyle = P.ink; ctx.fill();
      ctx.globalAlpha = 1;
    }
  };

  /* ---------- run them ---------- */
  var items = cvs.map(function(c){
    return {c:c, ctx:c.getContext('2d'), sc:SCENES[c.getAttribute('data-teaser')], vis:false, w:0, h:0, S:null, t0:0};
  }).filter(function(it){ return it.sc && it.ctx; });
  if(!items.length) return;

  function fit(it){
    var r = it.c.getBoundingClientRect(), w = Math.round(r.width), h = Math.round(r.height);
    if(!w || !h) return false;
    use(it);
    FZ = clamp(w / 42, 10.5, w > 800 ? 14.5 : 13);
    if(w !== it.w || h !== it.h){
      it.w = w; it.h = h;
      it.c.width = Math.round(w * DPR); it.c.height = Math.round(h * DPR);
      it.S = it.sc.init(w, h);
      if(it.refit) it.refit();
    }
    return true;
  }
  function draw(it, t){
    if(!fit(it)) return;
    var ctx = it.ctx;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, it.w, it.h);
    ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    it.sc.draw(ctx, it.w, it.h, t, it.S, it);
    if(it.ghost){
      var left = 1 - (it.hand.beat - it.since) / .35;
      if(left > 0){ ctx.globalAlpha = left * left; ctx.drawImage(it.ghost, 0, 0, it.w, it.h); ctx.globalAlpha = 1; } else it.ghost = null;
    }
  }
  function stills(){ items.forEach(function(it){ draw(it, it.sc.still); }); }

  var raf = 0;
  function frame(now){
    raf = 0;
    var any = false;
    items.forEach(function(it){
      if(!it.vis) return;
      any = true;
      if(!it.t0) it.t0 = now;                          /* every scene starts at its beginning when first seen */
      if(it.hand && it.hand.on) it.hand.step(now);
      draw(it, ((now - it.t0) / 1000) % it.sc.period);
    });
    if(any && !document.hidden) raf = requestAnimationFrame(frame);
  }
  function kick(){ if(!raf && !still) raf = requestAnimationFrame(frame); }

  /* ---------- the tomography drawing hands its probe over ----------
     A mouse can press anywhere on the ring and the probe is set down there. A finger
     takes the grip, so swiping across the drawing still scrolls the page, and a tap
     sets the probe down at that place. The arrow keys move it one place at a time.
     Every place it is moved across gives one view, and a scan stays as it was left. */
  function hands(it){
    var box = it.c.parentNode, ring = box.querySelector('.ring'), grip = box.querySelector('.grip'), line = box.parentNode.querySelector('.trial');
    if(!ring || !grip || !line) return;
    var say = line.querySelector('span'), btn = line.querySelector('button'), N = 24, STEP = TAU / N, TOP = -Math.PI / 2;
    var held = null, tap = null, last = 0, shown = TOP, spot = '', gone = false;

    var H = it.hand = {
      on:false, at:TOP, goal:TOP, pace:9, hop:false, beat:1, full:0, seen:[],
      time: function(){ return H.full ? 6.3 + H.beat - H.full : 5; },                    /* the moment of the drawing this stands for */
      step: function(now){
        var dt = Math.min(.05, (now - last) / 1000), gap = H.goal - H.at, by;
        last = now; H.beat += dt;
        if(!gap && !H.hop) return;
        by = Math.abs(gap) < .003 ? gap : clamp(gap * (1 - Math.exp(-dt / .05)), -H.pace * dt, H.pace * dt);
        if(H.hop){ H.at += by; if(Math.abs(gap - by) < .05) land(); } else sweep(by);
        value();
      }
    };
    function near(d){ return d - TAU * Math.round(d / TAU); }                             /* the short way round */
    function take(k){ k = (k % N + N) % N; if(H.seen.indexOf(k) < 0) H.seen.push(k); }
    function done(){ if(!H.full && H.seen.length === N){ H.full = H.beat; tell(); } }
    function sweep(by){                                                                   /* along the skin: a view from every place it passes */
      var d = by < 0 ? -1 : 1, k = Math.round((H.at - TOP) / STEP), end;
      H.at += by; end = (H.at - TOP) / STEP;
      for(; d * (end - k) > -.3; k += d) take(k);
      done();
    }
    function land(){ H.hop = false; take(Math.round((H.at - TOP) / STEP)); done(); }      /* set down again: one view */
    function begin(){                                                                     /* an empty ring, with the probe where it stands */
      if(!still && it.w){                                                                 /* what was there dissolves */
        it.ghost = canvas(it.c.width, it.c.height); it.ghost.getContext('2d').drawImage(it.c, 0, 0); it.since = H.beat;
      }
      H.on = true; H.at = H.goal = shown; H.seen = []; H.full = 0; H.hop = true;          /* the first view comes when it is set down */
      tell(); value();
    }
    function put(el, words){ if(el.textContent !== words) el.textContent = words; }
    function tell(){
      put(say, say.getAttribute(H.full ? 'data-done' : 'data-drag'));
      put(btn, btn.getAttribute(H.on ? 'data-again' : 'data-start'));
    }
    function value(){
      var i = ((Math.round((H.at - TOP) / STEP) % N) + N) % N + 1, v = grip.getAttribute('data-value').replace('{i}', i).replace('{n}', H.seen.length);
      if(v === spot) return;
      spot = v; grip.setAttribute('aria-valuenow', i); grip.setAttribute('aria-valuetext', v);
    }
    function move(goal, pace){
      H.goal = goal; H.pace = pace;
      if(!still && 'IntersectionObserver' in window){ kick(); return; }
      if(H.hop){ H.at = H.goal; land(); } else sweep(H.goal - H.at);                      /* no moving pictures: it simply is where it was put */
      value();
      if(H.full) H.beat = H.full + 5.2;
      draw(it, it.sc.still);
    }
    function from(e){ var b = ring.getBoundingClientRect(), x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2; return {a:Math.atan2(y, x), r:Math.hypot(x, y) / b.width}; }
    function aim(p){ if(p.r > .08) move(H.goal + near(p.a + held.off - H.goal), 9); }     /* right in the middle there is no direction */

    ring.addEventListener('pointerdown', function(e){
      var finger = e.pointerType === 'touch', on = grip.contains(e.target), p = from(e);
      tap = finger && !on ? p : null;
      if(e.button || held || tap) return;
      if(!H.on || H.full) begin();
      if(on) land(); else H.hop = true;
      held = {id:e.pointerId, off:on ? near(H.goal - p.a) : 0};
      ring.setPointerCapture(e.pointerId); box.classList.add('held');
      aim(p);
    });
    ring.addEventListener('pointermove', function(e){ if(held && e.pointerId === held.id) aim(from(e)); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function(n){
      ring.addEventListener(n, function(e){ if(held && e.pointerId === held.id){ held = null; box.classList.remove('held'); } });
    });
    ring.addEventListener('click', function(){
      if(!tap) return;
      if(!H.on || H.full) begin();
      H.hop = true; move(H.goal + near(tap.a - H.goal), 9); tap = null;
    });
    grip.addEventListener('keydown', function(e){
      var d = {ArrowRight:1, ArrowUp:1, ArrowLeft:-1, ArrowDown:-1, PageUp:6, PageDown:-6}[e.key];
      if(!d || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      if(!H.on || H.full){ begin(); land(); }
      move(TOP + (Math.round((H.goal - TOP) / STEP) + d) * STEP, 9);
    });
    /* the button starts a scan: the probe takes a few views itself, to show how, and waits */
    btn.addEventListener('click', function(){ begin(); land(); grip.focus({preventScroll:true}); move(TOP + (Math.round((H.at - TOP) / STEP) + 3) * STEP, 1.5); });

    it.refit = function(){
      var r = it.S.rad, gw = clamp(r * .3, 34, 46), gh = clamp(r * .2, 20, 30), d = 2 * (r * 1.11 + gh);
      ring.style.width = ring.style.height = d.toFixed(1) + 'px'; ring.style.top = it.S.cy.toFixed(1) + 'px';
      grip.style.width = gw + 'px'; grip.style.height = gh + 'px'; grip.style.margin = -gh / 2 + 'px 0 0 ' + -gw / 2 + 'px';
      it.reach = r * 1.11 + gh / 2 - 1;
    };
    it.place = function(a, show){
      shown = a;
      grip.style.transform = 'translate(' + (Math.cos(a) * it.reach).toFixed(2) + 'px,' + (Math.sin(a) * it.reach).toFixed(2) + 'px) rotate(' + (a - TOP).toFixed(4) + 'rad)';
      grip.style.opacity = show.toFixed(3);
      if((show < .05) !== gone){ gone = !gone; box.classList.toggle('gone', gone); }
    };
    tell(); value(); line.classList.add('on');
  }
  items.forEach(function(it){ if(it.sc === SCENES.tomo) hands(it); });

  function start(){
    if(still || !('IntersectionObserver' in window)){
      stills();
      addEventListener('resize', stills);
    } else {
      var io = new IntersectionObserver(function(entries){
        entries.forEach(function(e){
          items.forEach(function(it){ if(it.c === e.target) it.vis = e.isIntersecting; });
        });
        kick();
      }, {rootMargin:'60px 0px'});
      items.forEach(function(it){ io.observe(it.c); });
      var idle = window.requestIdleCallback || function(f){ setTimeout(f, 60); };
      var soon = new IntersectionObserver(function(entries){
        entries.forEach(function(e){
          if(!e.isIntersecting) return;
          soon.unobserve(e.target);
          items.forEach(function(it){ if(it.c === e.target) idle(function(){ if(!it.S) fit(it); }, {timeout:700}); });
        });
      }, {rootMargin:'800px 0px'});
      items.forEach(function(it){ soon.observe(it.c); });
      document.addEventListener('visibilitychange', kick);
    }
  }
  /* wait for the text face, so the labels are never drawn in a fallback */
  if(document.fonts && document.fonts.load) Promise.race([document.fonts.load('600 12px Switzer'), new Promise(function(r){ setTimeout(r, 1200); })]).then(start, start); else start();

  /* a theme change swaps the colours; cached images are rebuilt on the next draw */
  function retheme(){
    items.forEach(function(it){ it.w = 0; it.P = null; });
    if(still || !('IntersectionObserver' in window)) stills();
  }
  new MutationObserver(retheme).observe(document.documentElement, {attributes:true, attributeFilter:['data-theme']});
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', retheme);

  /* ?scene=1 hands the scenes to a test page, which draws any moment on demand */
  if(/[?&]scene=/.test(location.search)) window.__scenes = {items:items, draw:draw, still:function(){ still = true; if(raf) cancelAnimationFrame(raf); raf = 0; }};
})();
