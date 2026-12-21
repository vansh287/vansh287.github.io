/* Small drawn animations beside each project, one per research topic.
   Every scene is drawn from scratch on a canvas in the page's own colours
   (no patient data, no dataset images). A scene runs only while it is on
   screen; a visitor who asks for reduced motion gets one still frame. */
(function(){
  var cvs = Array.prototype.slice.call(document.querySelectorAll('canvas[data-teaser]'));
  if(!cvs.length) return;

  var still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var DPR = Math.min(2, window.devicePixelRatio || 1);
  var P = {};
  var FONT = '600 10px Switzer, "Helvetica Neue", Arial, sans-serif';

  /* ---------- helpers ---------- */
  function readPalette(){
    var s = getComputedStyle(document.documentElement);
    ['ink','ink2','faint','rule','accent','paper','paper2','warn'].forEach(function(k){
      P[k] = s.getPropertyValue('--' + k).trim() || '#888888';
    });
  }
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
  function clamp(x, a, b){ return x < a ? a : x > b ? b : x; }
  function seg(t, a, b){ return clamp((t - a) / (b - a), 0, 1); }        /* progress of t through [a, b] */
  function out3(x){ x = clamp(x, 0, 1); return 1 - Math.pow(1 - x, 3); }
  function inout(x){ x = clamp(x, 0, 1); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }

  /* a small filled label, used for "B-mode", "T", "unknown" and the like */
  function tag(ctx, text, x, y, bg, fg, align){
    ctx.font = FONT;
    var tw = ctx.measureText(text).width, pw = tw + 10, ph = 15;
    var left = align === 'right' ? x - pw : align === 'center' ? x - pw / 2 : x;
    ctx.fillStyle = bg; ctx.fillRect(left, y - ph, pw, ph);
    ctx.fillStyle = fg; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, left + 5, y - 4);
    return pw;
  }
  function text(ctx, s, x, y, col, align){
    ctx.font = FONT; ctx.fillStyle = col; ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(s, x, y);
  }
  /* a closed, slightly irregular outline: what a segmentation contour looks like */
  function blob(cx, cy, rx, ry, k){
    var pts = [];
    for(var i = 0; i < 72; i++){
      var a = i / 72 * Math.PI * 2;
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

  var SCENES = {};

  /* ---------- tomography: a probe circles a heart slice, each view paints a strip,
     the strips settle into one clean image, and the slices stack into a volume ---------- */
  SCENES.tomo = {
    period: 10.5, still: 8.6,
    init: function(w, h){
      var R = rng(31), rad = Math.min(.4 * h, .3 * w), n = Math.ceil(rad * 2), i, x, y;
      var raw = document.createElement('canvas'), clean = document.createElement('canvas');
      raw.width = raw.height = clean.width = clean.height = n;
      var a = raw.getContext('2d'), b = clean.getContext('2d');
      var ia = a.createImageData(n, n), ib = b.createImageData(n, n), lo = [13, 14, 17], hi = [236, 235, 230];
      for(y = 0; y < n; y++) for(x = 0; x < n; x++){
        i = (y * n + x) * 4;
        var u = (x + .5) / n * 2 - 1, v = (y + .5) / n * 2 - 1, r = Math.hypot(u, v), th = Math.atan2(v, u);
        if(r > 1) continue;
        /* the muscle wall: a thick ring, a little uneven, darker outside and in the cavity */
        var mid = .6 + .035 * Math.sin(2 * th + .6) + .02 * Math.sin(3 * th), half = .19 + .035 * Math.cos(th + .5);
        var d = Math.abs(r - mid) / half, wall = 1 / (1 + Math.exp((d - 1) * 14));
        /* fibres wind round the wall, their angle turning with depth */
        var fib = .5 + .5 * Math.sin(th * 26 + (r - mid) * 34 * ((r - mid) / half));
        var sp = Math.sqrt(-2 * Math.log(R() || 1e-6));
        var va = clamp(sp * (.08 + .5 * wall), 0, 1), vb = .05 + wall * (.5 + .34 * fib);
        for(var k = 0; k < 3; k++){
          ia.data[i + k] = lo[k] + (hi[k] - lo[k]) * va;
          ib.data[i + k] = lo[k] + (hi[k] - lo[k]) * vb;
        }
        ia.data[i + 3] = ib.data[i + 3] = 255 * clamp((1 - r) * rad, 0, 1);
      }
      a.putImageData(ia, 0, 0); b.putImageData(ib, 0, 0);
      return {raw:raw, clean:clean, rad:rad, cx:.5 * w, cy:.52 * h, views:18};
    },
    draw: function(ctx, w, h, t, S){
      var N = S.views, rad = S.rad, cx = S.cx, cy = S.cy, i;
      var go = seg(t, .4, 5), pos = go * N, done = Math.min(N, Math.floor(pos + .35));
      var a0 = -Math.PI / 2, step = Math.PI * 2 / N;
      var merge = inout(seg(t, 5.1, 6.3)), lift = inout(seg(t, 6.6, 8)), fade = 1 - seg(t, 9.8, 10.4);
      var half = rad * .2;

      ctx.globalAlpha = fade;
      if(lift === 0){
        /* the circle the probe travels on */
        ctx.setLineDash([2, 5]); ctx.strokeStyle = rgba(P.ink, .3 * (1 - merge)); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(cx, cy, rad * 1.13, 0, 7); ctx.stroke(); ctx.setLineDash([]);

        /* only what some view has seen is painted */
        if(done > 0 && merge < 1){
          ctx.save(); ctx.beginPath();
          for(i = 0; i < done; i++){
            var a = a0 + i * step, ca = Math.cos(a), sa = Math.sin(a);
            ctx.moveTo(cx + ca * rad - sa * half, cy + sa * rad + ca * half);
            ctx.lineTo(cx + ca * rad + sa * half, cy + sa * rad - ca * half);
            ctx.lineTo(cx + ca * rad * .12 + sa * half, cy + sa * rad * .12 - ca * half);
            ctx.lineTo(cx + ca * rad * .12 - sa * half, cy + sa * rad * .12 + ca * half);
            ctx.closePath();
          }
          ctx.clip(); ctx.drawImage(S.raw, cx - rad, cy - rad, rad * 2, rad * 2); ctx.restore();
        }
        if(merge > 0){
          ctx.globalAlpha = fade * merge;
          ctx.drawImage(S.clean, cx - rad, cy - rad, rad * 2, rad * 2);
          ctx.globalAlpha = fade;
        }

        /* the probe and its beam */
        if(t > .15 && merge < 1){
          var pa = a0 + Math.min(pos, N - 1) * step, on = (1 - merge) * seg(t, .15, .4);
          ctx.save(); ctx.translate(cx, cy); ctx.rotate(pa); ctx.globalAlpha = fade * on;
          if(go < 1){
            var gr = ctx.createLinearGradient(rad * 1.05, 0, rad * .12, 0);
            gr.addColorStop(0, rgba(P.accent, .5)); gr.addColorStop(1, rgba(P.accent, .04));
            ctx.fillStyle = gr; ctx.fillRect(rad * .12, -half, rad * .94, half * 2);
            ctx.strokeStyle = rgba(P.accent, .75); ctx.lineWidth = 1.2;
            for(i = 0; i < 3; i++){                          /* pulses travelling in */
              var px = rad * (1.05 - .93 * ((t * 1.1 + i / 3) % 1));
              ctx.beginPath(); ctx.moveTo(px, -half); ctx.lineTo(px, half); ctx.stroke();
            }
          }
          ctx.fillStyle = P.accent;
          ctx.fillRect(rad * 1.07, -half * 1.15, rad * .11, half * 2.3);
          ctx.fillRect(rad * 1.18, -half * .5, rad * .1, half);
          ctx.restore();
        }
      } else {
        /* the slice tips over and its neighbours stack up under it */
        var L = 9, sq = 1 - .56 * lift, gap = rad * .125 * lift, turn = (t - 6.6) * .28 * lift;
        for(i = 0; i < L; i++){
          var yy = cy + (L - 1) / 2 * gap - i * gap;
          var top = i === L - 1;
          ctx.save(); ctx.translate(cx, yy); ctx.scale(1, sq); ctx.rotate(turn);
          ctx.globalAlpha = fade * (top ? 1 : lift);
          ctx.drawImage(S.clean, -rad, -rad, rad * 2, rad * 2);
          ctx.strokeStyle = rgba(P.accent, top ? .9 * lift : .5); ctx.lineWidth = top ? 1.4 : 1;
          ctx.beginPath(); ctx.arc(0, 0, rad - .5, 0, 7); ctx.stroke();
          ctx.restore();
        }
      }
      ctx.globalAlpha = fade;
      if(done > 0 && merge < .5) tag(ctx, done + (done === 1 ? ' view' : ' views'), 8, 22, rgba(P.paper, .9), P.accent);
      if(merge >= .5) tag(ctx, lift > .5 ? 'one volume' : 'one image', 8, 22, P.accent, P.paper);
      ctx.globalAlpha = 1;
    }
  };

  /* ---------- QuantUS: raw RF lines become a B-mode image behind a sweep ---------- */
  SCENES.quantus = {
    period: 6.6, still: 3.1,
    init: function(w, h){
      var R = rng(7), fw = Math.ceil(w / 2), fh = Math.ceil(h / 2);
      var f = new Float32Array(fw * fh), g = new Float32Array(fw * fh);
      var lx = .64 * fw, ly = .6 * fh, lr = .2 * Math.min(fw, fh);
      var x, y, i;
      for(y = 0; y < fh; y++) for(x = 0; x < fw; x++){
        var sp = Math.sqrt(-2 * Math.log(R() || 1e-6));                      /* Rayleigh speckle */
        var depth = y / fh;
        var tissue = .5 + .16 * Math.sin(depth * 6 + x / fw * 1.4)
                   + .9 * Math.exp(-Math.pow((depth - .22) / .03, 2));         /* a bright fascia line */
        var d = Math.hypot((x - lx) / lr, (y - ly) / (lr * .78));
        var lesion = d < 1 ? .14 + .86 * d * d * d : 1;                       /* a dark (hypoechoic) lesion */
        var rim = .55 * Math.exp(-Math.pow((d - 1.02) / .1, 2));
        f[y * fw + x] = sp * (tissue * lesion + rim) * (1 - .4 * depth);      /* attenuation with depth */
      }
      for(y = 0; y < fh; y++) for(x = 0; x < fw; x++){                         /* speckle is elongated sideways */
        i = y * fw + x;
        g[i] = (2 * f[i] + f[x > 0 ? i - 1 : i] + f[x < fw - 1 ? i + 1 : i]) / 4;
      }
      var oc = document.createElement('canvas'); oc.width = fw; oc.height = fh;
      /* drawn the way a scanner shows it, light speckle on black, in either theme */
      var octx = oc.getContext('2d'), img = octx.createImageData(fw, fh), lo = [13, 14, 17], hi = [236, 235, 230];
      for(i = 0; i < fw * fh; i++){
        var v = clamp(g[i] / 1.7, 0, 1);
        img.data[i * 4] = lo[0] + (hi[0] - lo[0]) * v;
        img.data[i * 4 + 1] = lo[1] + (hi[1] - lo[1]) * v;
        img.data[i * 4 + 2] = lo[2] + (hi[2] - lo[2]) * v;
        img.data[i * 4 + 3] = 255;
      }
      octx.putImageData(img, 0, 0);
      var cols = Math.max(12, Math.round(w / 10)), ph = [];
      for(i = 0; i < cols; i++) ph.push(R() * 6.283);
      return {oc:oc, g:g, fw:fw, fh:fh, cols:cols, dx:w / cols, ph:ph};
    },
    draw: function(ctx, w, h, t, S){
      ctx.fillStyle = P.paper2; ctx.fillRect(0, 0, w, h);
      var back = seg(t, 5.5, 6.4);                     /* the image dissolves back into RF before the loop */
      var sx = -10 + (w + 20) * inout(seg(t, .5, 4.9));

      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, Math.max(0, sx), h); ctx.clip();
      ctx.globalAlpha = 1 - back;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(S.oc, 0, 0, w, h);
      ctx.restore();

      ctx.strokeStyle = P.accent; ctx.lineWidth = 1;
      for(var c = 0; c < S.cols; c++){
        var x0 = (c + .5) * S.dx, a = x0 > sx ? .85 : back * .85;
        if(a <= 0) continue;
        ctx.globalAlpha = a;
        var fx = Math.min(S.fw - 1, Math.floor(x0 / 2));
        ctx.beginPath();
        for(var y = 0; y <= h; y++){
          var e = S.g[Math.min(S.fh - 1, y >> 1) * S.fw + fx];
          var xx = x0 + Math.min(S.dx * .6, e * S.dx * .36) * Math.sin(y * 1.15 + S.ph[c] + t * 5);
          if(y === 0) ctx.moveTo(xx, y); else ctx.lineTo(xx, y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      if(sx > 0 && sx < w && back === 0){
        var gr = ctx.createLinearGradient(sx - 26, 0, sx, 0);
        gr.addColorStop(0, rgba(P.accent, 0)); gr.addColorStop(1, rgba(P.accent, .24));
        ctx.fillStyle = gr; ctx.fillRect(sx - 26, 0, 26, h);
        ctx.fillStyle = P.accent; ctx.fillRect(sx - 1, 0, 2, h);
      }
      if(sx > 70 && back < .5) tag(ctx, 'B-mode', 8, 22, 'rgba(236,235,230,.92)', '#14151a');
      if(sx < w - 40 || back > .5) tag(ctx, 'raw RF', w - 8, 22, rgba(P.paper, .9), P.accent, 'right');
    }
  };

  /* ---------- PET/CT: hot spots get outlined, staged, then a survival curve ---------- */
  SCENES.petct = {
    period: 7.6, still: 5.6,
    init: function(w, h){
      var cx = .38 * w, cy = .53 * h, rx = Math.min(.3 * w, .5 * h), ry = .4 * h, m = Math.min(w, h);
      var spots = [
        {x:cx + .2 * rx, y:cy - .2 * ry, r:.13 * m, k:1.3, label:'T'},
        {x:cx - .56 * rx, y:cy + .02 * ry, r:.065 * m, k:4.1, label:'N'},
        {x:cx + .64 * rx, y:cy + .14 * ry, r:.055 * m, k:2.6, label:'N'}
      ];
      spots.forEach(function(s){ s.c = blob(s.x, s.y, s.r * 1.18, s.r * 1.05, s.k); });
      var body = blob(cx, cy, rx, ry, .4).map(function(p){ return [cx + (p[0] - cx) * .97, cy + (p[1] - cy) * .97]; });
      return {cx:cx, cy:cy, rx:rx, ry:ry, spots:spots, body:body,
              km:{x:.76 * w, y:.2 * h, w:.19 * w, h:.46 * h}};
    },
    draw: function(ctx, w, h, t, S){
      var fade = 1 - seg(t, 6.7, 7.5);
      /* the neck in cross-section: soft tissue, spine, airway */
      shape(ctx, S.body); ctx.fillStyle = rgba(P.ink, .07); ctx.fill();
      ctx.strokeStyle = rgba(P.ink, .28); ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(S.cx, S.cy + .5 * S.ry, .2 * S.ry, .17 * S.ry, 0, 0, 7); ctx.fillStyle = rgba(P.ink, .16); ctx.fill();
      ctx.beginPath(); ctx.ellipse(S.cx - .05 * S.rx, S.cy - .3 * S.ry, .13 * S.ry, .1 * S.ry, 0, 0, 7); ctx.fillStyle = P.paper2; ctx.fill();

      /* metabolic hot spots, the way a PET reads them */
      S.spots.forEach(function(s, i){
        var gr = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r * 1.3);
        gr.addColorStop(0, rgba(P.ink, .92)); gr.addColorStop(.55, rgba(P.ink, .5)); gr.addColorStop(1, rgba(P.ink, 0));
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(s.x, s.y, s.r * 1.3, 0, 7); ctx.fill();
      });

      /* contours trace on, one structure after another */
      ctx.lineWidth = 1.6; ctx.strokeStyle = P.accent;
      S.spots.forEach(function(s, i){
        var p = out3(seg(t, .8 + i * .45, 2.1 + i * .45));
        if(p <= 0) return;
        ctx.globalAlpha = fade;
        poly(ctx, s.c, p); ctx.stroke();
        if(p >= 1){ shape(ctx, s.c); ctx.fillStyle = rgba(P.accent, .16 * seg(t, 2.4 + i * .3, 3)); ctx.fill(); }
        var lp = seg(t, 3 + i * .15, 3.3 + i * .15);
        if(lp > 0){
          ctx.globalAlpha = fade * lp;
          tag(ctx, s.label, s.x + s.r * 1.2 + 2, s.y - s.r * .6, P.accent, P.paper);
        }
      });
      ctx.globalAlpha = 1;

      /* recurrence-free survival: a Kaplan-Meier step curve draws in */
      var K = S.km, kp = seg(t, 3.6, 5.6);
      ctx.globalAlpha = fade * seg(t, 3.3, 3.7);
      ctx.strokeStyle = rgba(P.ink, .35); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(K.x, K.y); ctx.lineTo(K.x, K.y + K.h); ctx.lineTo(K.x + K.w, K.y + K.h); ctx.stroke();
      text(ctx, 'RFS', K.x, K.y - 5, P.ink2);
      var steps = [[0, 1], [.14, .93], [.27, .84], [.41, .78], [.56, .71], [.7, .67], [.86, .62], [1, .62]];
      ctx.save(); ctx.beginPath(); ctx.rect(K.x, K.y - 2, K.w * kp + 1, K.h + 4); ctx.clip();
      ctx.strokeStyle = P.accent; ctx.lineWidth = 1.6; ctx.beginPath();
      steps.forEach(function(s, i){
        var X = K.x + s[0] * K.w, Y = K.y + (1 - s[1]) * K.h * 1.9;
        if(i === 0) ctx.moveTo(X, Y);
        else { ctx.lineTo(X, K.y + (1 - steps[i - 1][1]) * K.h * 1.9); ctx.lineTo(X, Y); }
      });
      ctx.stroke(); ctx.restore();
      ctx.globalAlpha = 1;
    }
  };

  /* ---------- driving scene: classes fill in, one object has no class ---------- */
  SCENES.road = {
    period: 7.6, still: 5.2,
    init: function(w, h){
      var yh = .42 * h, vx = .52 * w;
      var L = function(x, y){ return [x * w, y * h]; };
      var V = function(dx, dy){ return [vx + dx * w, yh + dy * h]; };
      var S = {
        sky:   [L(0, 0), L(1, 0), L(1, .1), V(.05, -.08), V(-.05, -.06), L(0, .04)],
        bldL:  [L(0, .04), V(-.05, -.06), V(-.05, 0), L(0, .8)],
        bldR:  [L(1, .1), V(.05, -.08), V(.05, 0), L(1, .8)],
        walkL: [L(0, .8), V(-.05, 0), V(-.022, 0), L(.07, 1), L(0, 1)],
        walkR: [L(1, .8), V(.05, 0), V(.022, 0), L(.95, 1), L(1, 1)],
        road:  [V(-.022, 0), V(.022, 0), L(.95, 1), L(.07, 1)],
        car:   [L(.61, .83), L(.61, .73), L(.645, .715), L(.668, .635), L(.762, .635), L(.785, .715), L(.82, .73), L(.82, .83)],
        cow:   {x:.37 * w, y:.64 * h, s:Math.min(w, h) / 175},
        yh:yh, vx:vx
      };
      S.lines = [];                                       /* vertical breaks between buildings */
      [.18, .4, .62].forEach(function(u){
        var xL = u * (vx - .05 * w);
        S.lines.push([[xL, .04 * h + u * (yh - .06 * h - .04 * h)], [xL, .8 * h - u * (.8 * h - yh)]]);
        var xR = w - u * (w - vx - .05 * w);
        S.lines.push([[xR, .1 * h + u * (yh - .08 * h - .1 * h)], [xR, .8 * h - u * (.8 * h - yh)]]);
      });
      return S;
    },
    cow: function(ctx, C, fill, stroke){
      var s = C.s, x = C.x, y = C.y;
      ctx.beginPath();
      ctx.ellipse(x, y, 12 * s, 6 * s, 0, 0, 7);
      ctx.moveTo(x + 15 * s + 3.6 * s, y - 5 * s); ctx.ellipse(x + 15 * s, y - 5 * s, 3.6 * s, 3 * s, 0, 0, 7);
      ctx.fillStyle = fill; ctx.fill();
      ctx.strokeStyle = stroke; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.beginPath();
      [-8, -4, 5, 9].forEach(function(dx){ ctx.moveTo(x + dx * s, y + 4 * s); ctx.lineTo(x + dx * s, y + 11 * s); });
      ctx.stroke();
    },
    draw: function(ctx, w, h, t, S){
      var fade = 1 - seg(t, 6.8, 7.5);
      var sx = w * inout(seg(t, .4, 2.9));
      var classes = [['sky', rgba(P.accent, .1)], ['bldL', rgba(P.ink, .14)], ['bldR', rgba(P.ink, .14)],
                     ['walkL', rgba(P.ink, .06)], ['walkR', rgba(P.ink, .06)], ['road', rgba(P.accent, .26)],
                     ['car', rgba(P.accent, .62)]];

      /* class colours, painted only behind the sweep */
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, sx, h); ctx.clip();
      ctx.globalAlpha = fade;
      classes.forEach(function(c){ shape(ctx, S[c[0]]); ctx.fillStyle = c[1]; ctx.fill(); });
      ctx.restore();
      ctx.globalAlpha = 1;

      /* the line drawing on top */
      ctx.strokeStyle = rgba(P.ink, .42); ctx.lineWidth = 1;
      ['bldL', 'bldR', 'walkL', 'walkR', 'road', 'car'].forEach(function(k){ shape(ctx, S[k]); ctx.stroke(); });
      ctx.beginPath();
      S.lines.forEach(function(l){ ctx.moveTo(l[0][0], l[0][1]); ctx.lineTo(l[1][0], l[1][1]); });
      ctx.stroke();
      ctx.beginPath();                                      /* lane dashes in perspective */
      for(var u = .12; u < 1; u += .17){
        var a = u * u, b = Math.min(1, (u + .07) * (u + .07));
        ctx.moveTo(S.vx + (.52 * w - S.vx) * a, S.yh + (h - S.yh) * a);
        ctx.lineTo(S.vx + (.52 * w - S.vx) * b, S.yh + (h - S.yh) * b);
      }
      ctx.stroke();

      /* the object no class covers stays a hole in the map */
      this.cow(ctx, S.cow, P.paper2, rgba(P.ink, .7));

      if(sx > 0 && sx < w){
        ctx.fillStyle = P.accent; ctx.fillRect(sx - 1, 0, 2, h);
      }

      var bp = seg(t, 3.1, 3.5);
      if(bp > 0){
        var C = S.cow, bx = C.x - 16 * C.s, by = C.y - 12 * C.s, bw = 37 * C.s, bh = 26 * C.s;
        ctx.globalAlpha = fade * bp;
        ctx.setLineDash([3, 3]); ctx.lineDashOffset = -t * 14;
        ctx.strokeStyle = P.warn; ctx.lineWidth = 1.5; ctx.strokeRect(bx, by, bw, bh);
        ctx.setLineDash([]);
        var cap = 'cow on the road', n = Math.floor(cap.length * seg(t, 4, 5));
        var word = n > 0 ? '“' + cap.slice(0, n) + (n < cap.length ? '' : '”') : 'unknown';
        tag(ctx, word, bx, by - 3, P.warn, P.paper);
        ctx.globalAlpha = 1;
      }
    }
  };

  /* ---------- statistical learning: a line and its uncertainty settle onto the data ---------- */
  SCENES.fit = {
    period: 7, still: 5.5,
    init: function(w, h){
      var R = rng(23), pts = [], n = 26, i;
      for(i = 0; i < n; i++){
        var x = .06 + .88 * (i + R() * .8) / n;
        var noise = (R() + R() + R() - 1.5) * .16;
        pts.push([x, .22 + .52 * x + noise]);
      }
      var mx = 0, my = 0;
      pts.forEach(function(p){ mx += p[0]; my += p[1]; }); mx /= n; my /= n;
      var sxy = 0, sxx = 0, syy = 0;
      pts.forEach(function(p){ sxy += (p[0] - mx) * (p[1] - my); sxx += (p[0] - mx) * (p[0] - mx); syy += (p[1] - my) * (p[1] - my); });
      var slope = sxy / sxx, icpt = my - slope * mx;
      var r2 = sxy * sxy / (sxx * syy);
      return {pts:pts, slope:slope, icpt:icpt, r2:r2, m:{l:16, r:12, t:20, b:16}};
    },
    draw: function(ctx, w, h, t, S){
      var m = S.m, W = w - m.l - m.r, H = h - m.t - m.b;
      var X = function(x){ return m.l + x * W; }, Y = function(y){ return h - m.b - y * H; };
      var tau = seg(t, .5, 4.6), fade = 1 - seg(t, 6.2, 6.9);
      var k = Math.exp(-3.4 * tau) * Math.cos(6 * tau);
      var s = S.slope + (-.4 - S.slope) * k, b = S.icpt + (.72 - S.icpt) * k;

      ctx.strokeStyle = rgba(P.ink, .3); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(m.l, m.t - 4); ctx.lineTo(m.l, h - m.b); ctx.lineTo(w - m.r + 4, h - m.b); ctx.stroke();

      ctx.globalAlpha = fade;
      /* the band narrows as the posterior tightens, wider at the ends as it should be */
      var spread = .035 + .3 * Math.exp(-3 * tau);
      ctx.beginPath();
      var x, i;
      for(i = 0; i <= 24; i++){ x = i / 24; ctx.lineTo(X(x), Y(s * x + b + spread * Math.sqrt(1 + 3 * (x - .5) * (x - .5)))); }
      for(i = 24; i >= 0; i--){ x = i / 24; ctx.lineTo(X(x), Y(s * x + b - spread * Math.sqrt(1 + 3 * (x - .5) * (x - .5)))); }
      ctx.closePath(); ctx.fillStyle = rgba(P.accent, .15); ctx.fill();

      var rp = seg(t, 4.4, 5);
      if(rp > 0){
        ctx.strokeStyle = rgba(P.ink, .3 * rp); ctx.beginPath();
        S.pts.forEach(function(p){ ctx.moveTo(X(p[0]), Y(p[1])); ctx.lineTo(X(p[0]), Y(s * p[0] + b)); });
        ctx.stroke();
      }
      ctx.strokeStyle = P.accent; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(X(0), Y(b)); ctx.lineTo(X(1), Y(s + b)); ctx.stroke();
      ctx.globalAlpha = 1;

      ctx.fillStyle = P.ink2;
      S.pts.forEach(function(p){ ctx.beginPath(); ctx.arc(X(p[0]), Y(p[1]), 2.3, 0, 7); ctx.fill(); });

      ctx.globalAlpha = fade;
      text(ctx, 'iter ' + Math.round(tau * 200), m.l + 6, 14, P.faint);
      if(rp > 0){ ctx.globalAlpha = fade * rp; text(ctx, 'R² ' + S.r2.toFixed(2), w - m.r, 14, P.accent, 'right'); }
      ctx.globalAlpha = 1;
    }
  };

  /* ---------- the drone: reach the waypoint without entering a view cone ---------- */
  SCENES.drone = {
    period: 9, still: 4.4,
    init: function(w, h){
      var R = rng(11), hills = [[.22, .62, .3], [.62, .3, .34], [.86, .82, .22]], rings = [];
      var m = Math.min(w, h);
      hills.forEach(function(hl, j){
        for(var i = 0; i < 4; i++){
          var r = hl[2] * m * (.3 + .24 * i);
          rings.push(blob(hl[0] * w, hl[1] * h, r * 1.25, r, j * 2.1 + i * .7 + R()));
        }
      });
      return {
        rings:rings,
        obs:[{x:.3 * w, y:.18 * h, a:2.05, sw:.42, ph:0}, {x:.6 * w, y:.42 * h, a:-2.3, sw:.38, ph:2}],
        reach:.42 * m,
        path:[[.06 * w, .82 * h], [.45 * w, .99 * h], [1.02 * w, .8 * h], [.9 * w, .16 * h]],
        rays:Array.apply(null, Array(12)).map(function(){ return R(); })
      };
    },
    at: function(p, u){
      var v = 1 - u;
      return [v * v * v * p[0][0] + 3 * v * v * u * p[1][0] + 3 * v * u * u * p[2][0] + u * u * u * p[3][0],
              v * v * v * p[0][1] + 3 * v * v * u * p[1][1] + 3 * v * u * u * p[2][1] + u * u * u * p[3][1]];
    },
    draw: function(ctx, w, h, t, S){
      var self = this;
      ctx.strokeStyle = rgba(P.ink, .14); ctx.lineWidth = 1;
      S.rings.forEach(function(r){ shape(ctx, r); ctx.stroke(); });

      /* observers sweep their cones back and forth */
      S.obs.forEach(function(o){
        var a = o.a + o.sw * Math.sin(t * 1.05 + o.ph), half = .36;
        ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.arc(o.x, o.y, S.reach, a - half, a + half); ctx.closePath();
        ctx.fillStyle = rgba(P.warn, .13); ctx.fill();
        ctx.strokeStyle = rgba(P.warn, .4); ctx.stroke();
        ctx.beginPath(); ctx.arc(o.x, o.y, 3, 0, 7); ctx.fillStyle = P.warn; ctx.fill();
      });

      var goal = S.path[3], u = inout(seg(t, .6, 7.2)), fade = 1 - seg(t, 8.4, 9);

      /* waypoint, with a ring that pulses once the drone arrives */
      ctx.strokeStyle = P.ink2; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(goal[0], goal[1], 6, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(goal[0] - 9, goal[1]); ctx.lineTo(goal[0] + 9, goal[1]); ctx.moveTo(goal[0], goal[1] - 9); ctx.lineTo(goal[0], goal[1] + 9); ctx.stroke();
      var pp = seg(t, 7.2, 8.3);
      if(pp > 0 && pp < 1){
        ctx.strokeStyle = rgba(P.accent, 1 - pp); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(goal[0], goal[1], 6 + 14 * pp, 0, 7); ctx.stroke();
      }

      ctx.globalAlpha = fade;
      /* the flown path */
      ctx.setLineDash([2, 4]); ctx.strokeStyle = rgba(P.accent, .6); ctx.lineWidth = 1.2;
      ctx.beginPath();
      for(var i = 0; i <= 40; i++){
        var q = self.at(S.path, u * i / 40);
        if(i === 0) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]);
      }
      ctx.stroke(); ctx.setLineDash([]);

      /* twelve LiDAR rays and the drone itself */
      var d = self.at(S.path, u);
      ctx.strokeStyle = rgba(P.accent, .38); ctx.lineWidth = .8; ctx.fillStyle = rgba(P.accent, .7);
      S.rays.forEach(function(r, k){
        var a = k / 12 * Math.PI * 2 + t * .4, len = 12 + 10 * (.5 + .5 * Math.sin(t * 1.7 + r * 9));
        var ex = d[0] + Math.cos(a) * len, ey = d[1] + Math.sin(a) * len;
        ctx.beginPath(); ctx.moveTo(d[0], d[1]); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.fillRect(ex - .8, ey - .8, 1.6, 1.6);
      });
      ctx.fillStyle = P.accent;
      [[-3.2, -3.2], [3.2, -3.2], [-3.2, 3.2], [3.2, 3.2]].forEach(function(o){
        ctx.beginPath(); ctx.arc(d[0] + o[0], d[1] + o[1], 1.9, 0, 7); ctx.fill();
      });
      ctx.beginPath(); ctx.arc(d[0], d[1], 2.2, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
    }
  };

  /* ---------- run them ---------- */
  var items = cvs.map(function(c){
    return {c:c, ctx:c.getContext('2d'), sc:SCENES[c.getAttribute('data-teaser')], vis:false, w:0, h:0, S:null};
  }).filter(function(it){ return it.sc && it.ctx; });
  if(!items.length) return;

  function fit(it){
    var r = it.c.getBoundingClientRect(), w = Math.round(r.width), h = Math.round(r.height);
    if(!w || !h) return false;
    if(w !== it.w || h !== it.h){
      it.w = w; it.h = h;
      it.c.width = Math.round(w * DPR); it.c.height = Math.round(h * DPR);
      it.S = it.sc.init(w, h);
    }
    return true;
  }
  function draw(it, t){
    if(!fit(it)) return;
    var ctx = it.ctx;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, it.w, it.h);
    ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    it.sc.draw(ctx, it.w, it.h, t, it.S);
  }
  function stills(){ items.forEach(function(it){ draw(it, it.sc.still); }); }

  var t0 = performance.now(), raf = 0;
  function frame(now){
    raf = 0;
    var any = false;
    items.forEach(function(it){
      if(!it.vis) return;
      any = true;
      draw(it, ((now - t0) / 1000) % it.sc.period);
    });
    if(any && !document.hidden) raf = requestAnimationFrame(frame);
  }
  function kick(){ if(!raf && !still) raf = requestAnimationFrame(frame); }

  readPalette();
  if(still || !('IntersectionObserver' in window)){
    stills();
    addEventListener('resize', stills);
  } else {
    var io = new IntersectionObserver(function(entries){
      entries.forEach(function(e){
        items.forEach(function(it){ if(it.c === e.target) it.vis = e.isIntersecting; });
      });
      kick();
    }, {rootMargin:'80px 0px'});
    items.forEach(function(it){ io.observe(it.c); });
    document.addEventListener('visibilitychange', kick);
  }

  /* a theme change swaps the colours; cached images are rebuilt on the next draw */
  function retheme(){
    readPalette();
    items.forEach(function(it){ it.w = 0; });
    if(still || !('IntersectionObserver' in window)) stills();
  }
  new MutationObserver(retheme).observe(document.documentElement, {attributes:true, attributeFilter:['data-theme']});
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', retheme);
})();
