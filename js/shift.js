/* "The same spots, a new scanner": a small experiment that really runs.
   Two models learn, on scans from one hospital, to tell large spots from small
   ones. Then the scanner changes. One model weighs every pixel (a logistic
   regression, 24 x 24 weights), the other measures the spot and compares it with
   one number. All the training and testing happens in a worker, with fixed seeds,
   so everyone sees the same result and the page never waits for it. */
(function(){
  var fig = document.getElementById('fig-shift');
  if(!fig) return;
  var one = function(s){ return fig.querySelector(s); },
      all = function(s){ return Array.prototype.slice.call(fig.querySelectorAll(s)); },
      calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- the scans and the two ways of reading them (page and worker) ---------- */
  function Lab(){
    var N = 24, D = N * N, L = {N:N, D:D}, sm = new Float32Array(D), rim = new Float32Array(4 * N);
    L.rng = function(a){ return function(){
      a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    }; };
    /* n spots, every second one large. Size, place, shape and noise are fixed here,
       before any scanner looks at them. */
    L.scene = function(n, seed){
      var r = L.rng(seed), S = {n:n, y:new Uint8Array(n), up:new Float32Array(n), d:new Float32Array(n * D), z:new Float32Array(n * D)};
      for(var i = 0, o = 0; i < n; i++){
        var y = S.y[i] = i & 1, R = y ? 4.9 + 1.9 * r() : 2.4 + 1.9 * r(),
            cx = 11.5 + 4.8 * (r() - .5), cy = 11.5 + 4.8 * (r() - .5), e = .84 + .35 * r(), a = Math.PI * r(), c = Math.cos(a), s = Math.sin(a);
        S.up[i] = .78 + .44 * r();
        for(var q = 0; q < D; q++, o++){
          var dx = q % N - cx, dy = (q / N | 0) - cy, u = (dx * c + dy * s) * e, v = (dy * c - dx * s) / e;
          S.d[o] = Math.sqrt(u * u + v * v) - R;
          S.z[o] = Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
        }
      }
      return S;
    };
    /* spot i on scanner s: 0 is the one they learned on, 1 the furthest from it.
       Brighter, with more contrast, a little blurrier and a little noisier. */
    L.look = function(S, i, s, x){
      var off = .18 + .20 * s, gain = (.40 + .22 * s) * S.up[i], k = 1 / (.45 + .65 * s), nz = .06 + .025 * s, o = i * D;
      for(var q = 0; q < D; q++, o++) x[q] = off + gain / (1 + Math.exp(S.d[o] * k)) + nz * S.z[o];
      return x;
    };
    /* the pixel model: a weight for every pixel, added up */
    L.score = function(m, x){
      var q, a = m.mu, c = m.sd, z = m.b, w = m.w;
      if(m.own){                                            /* each scan put on its own scale first */
        for(a = 0, q = 0; q < D; q++) a += x[q];
        for(a /= D, c = 0, q = 0; q < D; q++) c += (x[q] - a) * (x[q] - a);
        c = Math.sqrt(c / D);
      }
      for(q = 0; q < D; q++) z += w[q] * (x[q] - a) / c;
      return z;
    };
    /* the measuring model: smooth, take the background from the rim and the peak from
       the brightest pixels, count what lies above half way between them */
    L.measure = function(x){
      var q, i, j, u, v, t, k = 0, n = 0, sx = 0, sy = 0, top = [];
      for(i = 0; i < N; i++) for(j = 0; j < N; j++){
        for(t = 0, u = -1; u < 2; u++) for(v = -1; v < 2; v++)
          t += x[Math.max(0, Math.min(N - 1, i + u)) * N + Math.max(0, Math.min(N - 1, j + v))];
        sm[i * N + j] = t / 9;
      }
      for(i = 0; i < N; i++){ rim[k++] = sm[i]; rim[k++] = sm[D - N + i]; rim[k++] = sm[i * N]; rim[k++] = sm[i * N + N - 1]; }
      rim.sort();
      for(q = 0; q < D; q++){
        if(top.length < 12 || sm[q] > top[0]){
          for(i = 0; i < top.length && top[i] < sm[q]; i++);
          top.splice(i, 0, sm[q]);
          if(top.length > 12) top.shift();
        }
      }
      for(t = 0, i = 0; i < 12; i++) t += top[i] / 12;
      t = ((rim[2 * N - 1] + rim[2 * N]) / 2 + t) / 2;
      for(q = 0; q < D; q++) if(sm[q] > t){ n++; sx += q % N; sy += q / N | 0; }
      return {d:2 * Math.sqrt(n / Math.PI), x:n ? sx / n : 0, y:n ? sy / n : 0};
    };
    return L;
  }

  /* ---------- learn, then test on 500 new spots at 21 scanner settings ---------- */
  function run(L, post){
    var D = L.D, t0 = Date.now(), n = 600, S = L.scene(n, 11), T = L.scene(500, 99), x = new Float32Array(D), i, k, q,
        FIVE = [0, .12, .24, .36, .48], M = {none:{}, norm:{own:true}, five:{}};

    function train(m, at, snap){
      var X = new Float32Array(n * D), r = L.rng(5), o = 0, a = 0, c = 0, v;
      for(i = 0; i < n; i++, o += D){
        L.look(S, i, at(i), x);
        if(m.own){
          for(a = 0, q = 0; q < D; q++) a += x[q];
          for(a /= D, c = 0, q = 0; q < D; q++) c += (x[q] - a) * (x[q] - a);
          for(c = Math.sqrt(c / D), q = 0; q < D; q++) x[q] = (x[q] - a) / c;
        }
        X.set(x, o);
      }
      m.mu = 0; m.sd = 1;
      if(!m.own){
        for(a = 0, q = 0; q < X.length; q++) a += X[q];
        for(a /= X.length, c = 0, q = 0; q < X.length; q++) c += (X[q] - a) * (X[q] - a);
        for(c = Math.sqrt(c / X.length), q = 0; q < X.length; q++) X[q] = (X[q] - a) / c;
        m.mu = a; m.sd = c;
      }
      /* logistic regression, trained with Adam on batches of 32 */
      var w = new Float32Array(D), g = new Float32Array(D), m1 = new Float32Array(D), m2 = new Float32Array(D), b = 0, b1 = 0, b2 = 0, step = 0, order = [];
      for(i = 0; i < n; i++) order.push(i);
      for(var ep = 0; ep < 60; ep++){
        for(i = n - 1; i > 0; i--){ k = r() * (i + 1) | 0; v = order[i]; order[i] = order[k]; order[k] = v; }
        for(var from = 0; from < n; from += 32){
          var to = Math.min(n, from + 32), gb = 0;
          g.fill(0);
          for(k = from; k < to; k++){
            o = order[k] * D;
            for(v = b, q = 0; q < D; q++) v += w[q] * X[o + q];
            v = 1 / (1 + Math.exp(-v)) - S.y[order[k]]; gb += v;
            for(q = 0; q < D; q++) g[q] += v * X[o + q];
          }
          step++;
          var c1 = 1 - Math.pow(.9, step), c2 = 1 - Math.pow(.999, step), nb = to - from;
          for(q = 0; q < D; q++){
            v = g[q] / nb + .002 * w[q];
            m1[q] = .9 * m1[q] + .1 * v; m2[q] = .999 * m2[q] + .001 * v * v;
            w[q] -= .02 * m1[q] / c1 / (Math.sqrt(m2[q] / c2) + 1e-8);
          }
          gb /= nb; b1 = .9 * b1 + .1 * gb; b2 = .999 * b2 + .001 * gb * gb;
          b -= .02 * b1 / c1 / (Math.sqrt(b2 / c2) + 1e-8);
          if(snap && (step < 24 ? step % 3 === 1 : step % 60 === 0)) snap(w);
        }
      }
      m.w = w; m.b = b;
    }
    train(M.none, function(){ return 0; }, function(w){ post({snap:w.slice()}); });
    train(M.norm, function(){ return 0; });
    train(M.five, function(i){ return FIVE[i % 5]; });

    /* the measuring model has one number to learn: the size that splits them best */
    var size = [], best = 0, cut = 0;
    for(i = 0; i < n; i++) size.push(L.measure(L.look(S, i, 0, x)).d);
    for(k = 0; k < 200; k++){
      var c = 3 + 14 * k / 199, hit = 0;
      for(i = 0; i < n; i++) hit += (size[i] > c) === !!S.y[i];
      if(hit > best){ best = hit; cut = c; }
    }

    var right = {none:[], norm:[], five:[], ms:[]}, large = {none:[], norm:[], five:[]}, h;
    for(k = 0; k <= 20; k++){
      var ok = {none:0, norm:0, five:0, ms:0}, up = {none:0, norm:0, five:0};
      for(i = 0; i < T.n; i++){
        L.look(T, i, k / 20, x);
        for(h in M){ q = L.score(M[h], x) > 0; ok[h] += q === !!T.y[i]; up[h] += q; }
        ok.ms += (L.measure(x).d > cut) === !!T.y[i];
      }
      for(h in ok) right[h].push(ok[h] / T.n);
      for(h in up) large[h].push(up[h] / T.n);
    }
    post({models:M, cut:cut, right:right, large:large, five:FIVE, ms:Date.now() - t0});
  }

  /* ---------- the page ---------- */
  var L = Lab(), x = new Float32Array(L.D), SHOW = L.scene(8, 4), order = [1, 0, 3, 2, 4, 5, 7, 6],
      tiles = all('.scan'), range = one('input[type=range]'), say = one('.labsay'), note = one('.labnote'),
      wcv = one('.weights canvas'), wx = wcv.getContext('2d', {willReadFrequently:true}), words = JSON.parse(fig.getAttribute('data-words')),
      R = null, s = 0, help = 'none', snaps = [], W = new Float32Array(L.D), curve = null, seen = 0, touched = false, live = false, said = '';

  function lerp(a, t){ var k = Math.max(0, Math.min(1, t)) * (a.length - 1), i = Math.min(a.length - 2, k | 0); return a[i] + (a[i + 1] - a[i]) * (k - i); }
  function pct(v){ return Math.round(v * 100) + '%'; }
  function play(ms, step, end){
    if(calm){ step(1); if(end) end(); return function(){}; }
    var t0 = 0, dead = false;
    requestAnimationFrame(function f(now){
      if(dead) return;
      if(!t0) t0 = now;
      var p = Math.min(1, (now - t0) / ms);
      step(p);
      if(p < 1) requestAnimationFrame(f); else if(end) end();
    });
    return function(){ dead = true; };
  }

  function scans(){
    tiles.forEach(function(t, i){
      var j = order[i], cv = t.querySelector('canvas'), c = cv.getContext('2d', {willReadFrequently:true}), im = c.createImageData(L.N, L.N), q, v;
      L.look(SHOW, j, s, x);
      for(q = 0; q < L.D; q++){ v = Math.max(0, Math.min(255, 255 * x[q])); im.data[q * 4] = v; im.data[q * 4 + 1] = v; im.data[q * 4 + 2] = Math.min(255, v + 4); im.data[q * 4 + 3] = 255; }
      c.putImageData(im, 0, 0);
      if(!R) return;
      var m = L.measure(x), o = t.querySelector('circle'), y = !!SHOW.y[j];
      o.setAttribute('cx', m.x + .5); o.setAttribute('cy', m.y + .5); o.setAttribute('r', m.d / 2);
      answer(t.querySelector('.px'), L.score(R.models[help], x) > 0, y);
      answer(t.querySelector('.ms'), m.d > R.cut, y);
    });
  }
  function answer(el, big, truth){
    var w = big ? words.large : words.small, b = el.querySelector('b');
    if(b.textContent !== w) b.textContent = w;
    el.classList.toggle('no', big !== truth);
  }

  /* the weights as a picture: orange where brightness votes "large", ink where it votes "small" */
  var tint = null;
  function colours(){
    var c = document.createElement('canvas').getContext('2d'), st = getComputedStyle(fig);
    tint = ['--s-worst', '--ink'].map(function(n){ c.fillStyle = st.getPropertyValue(n).trim(); c.fillRect(0, 0, 1, 1); return c.getImageData(0, 0, 1, 1).data; });
  }
  function weights(){
    if(!tint) colours();
    var im = wx.createImageData(L.N, L.N), top = 0, q;
    for(q = 0; q < L.D; q++) top = Math.max(top, Math.abs(W[q]));
    for(q = 0; q < L.D; q++){
      var v = W[q] / (top || 1), c = tint[v > 0 ? 0 : 1];
      im.data[q * 4] = c[0]; im.data[q * 4 + 1] = c[1]; im.data[q * 4 + 2] = c[2];
      im.data[q * 4 + 3] = 255 * Math.min(1, Math.pow(Math.abs(v), .85) * 1.15);
    }
    wx.putImageData(im, 0, 0);
  }

  function yy(a){ return (1 - a) / .6 * 100; }                /* the plot runs from 40% to 100% */
  function line(a){ return 'M' + a.map(function(v, i){ return i * 100 / (a.length - 1) + ' ' + yy(v).toFixed(2); }).join('L'); }
  function lines(){
    one('.l-px').setAttribute('d', line(curve));
    one('.l-ms').setAttribute('d', line(R.right.ms));
    one('.l-was').setAttribute('d', line(R.right.none));
  }

  function update(){
    scans();
    if(!R) return;
    if(s > seen){ seen = s; one('.reveal-by').style.clipPath = seen > .995 ? 'none' : 'inset(-20% ' + (100 - seen * 100) + '% -20% -5%)'; }
    var a = lerp(curve, s), b = lerp(R.right.ms, s);
    one('.p-px').style.cssText = 'left:' + s * 100 + '%;top:' + yy(a) + '%';
    one('.p-ms').style.cssText = 'left:' + s * 100 + '%;top:' + yy(b) + '%';
    one('.cursor').style.left = s * 100 + '%';
    one('[data-acc=px]').textContent = pct(a); one('[data-acc=ms]').textContent = pct(b);
    range.setAttribute('aria-valuetext', words.value.replace('{px}', pct(a)).replace('{ms}', pct(b)));
    var t = help === 'none' ? (a > .93 ? words.same : a > .7 ? words.slip : words.fail.replace('{large}', Math.round(lerp(R.large.none, s) * 100))) : words[help];
    if(t !== said){ said = t; say.textContent = t; }
  }

  /* ---------- controls ---------- */
  var auto = function(){}, morph = function(){};
  /* the visitor takes over: whatever was playing by itself jumps to its end */
  function mine(){
    if(touched) return;
    touched = true; auto();
    say.setAttribute('aria-live', 'polite');
    W.set(R.models[help].w); weights(); settle();
    seen = 1; one('.reveal-by').style.clipPath = 'none';
  }
  function settle(){
    fig.classList.add('on');
    note.textContent = words.done.replace('{t}', (Math.max(50, R.ms) / 1000).toFixed(1));
    update();
  }
  range.addEventListener('input', function(){ mine(); s = range.value / 100; update(); });
  all('.help button').forEach(function(b){
    b.addEventListener('click', function(){
      if(!R || help === b.dataset.help) return;
      mine();
      all('.help button').forEach(function(o){ o.setAttribute('aria-pressed', o === b); });
      help = b.dataset.help;
      fig.classList.toggle('helped', help !== 'none');
      fig.classList.toggle('five', help === 'five');
      one('.ends span').textContent = help === 'five' ? words.from_five : words.from;
      var c0 = curve.slice(), c1 = R.right[help], w0 = W.slice(), w1 = R.models[help].w;
      morph();
      morph = play(700, function(p){
        var e = 1 - Math.pow(1 - p, 3);
        curve = c0.map(function(v, i){ return v + (c1[i] - v) * e; });
        for(var q = 0; q < L.D; q++) W[q] = w0[q] + (w1[q] - w0[q]) * e;
        lines(); weights(); update();
      });
    });
  });

  /* the training, replayed; then the scanner slides away once by itself */
  function show(){
    if(!live || !R || touched || show.done) return;
    show.done = true;
    var last = R.models.none.w, S = snaps.concat([last]);
    auto = play(1300, function(p){
      var k = p * (S.length - 1), i = Math.min(S.length - 2, k | 0), f = k - i;
      for(var q = 0; q < L.D; q++) W[q] = S[i][q] + (S[i + 1][q] - S[i][q]) * f;
      weights();
    }, function(){
      settle();
      var wait = setTimeout(function(){
        auto = play(4200, function(p){ s = calm ? 1 : .5 - .5 * Math.cos(Math.PI * p); range.value = Math.round(s * 100); update(); });
      }, calm ? 0 : 900);
      auto = function(){ clearTimeout(wait); };
    });
  }

  function got(m){
    if(m.snap){ snaps.push(m.snap); return; }
    R = m; curve = R.right.none.slice();
    one('.marks').innerHTML = R.five.map(function(v){ return '<i style="left:' + v * 100 + '%"></i>'; }).join('');
    range.disabled = false;
    all('.help button').forEach(function(b){ b.disabled = false; });
    lines(); show();
  }

  scans(); weights();
  try{
    var src = URL.createObjectURL(new Blob(['(' + run + ')((' + Lab + ')(),function(m){postMessage(m)})'], {type:'text/javascript'})),
        w = new Worker(src);
    w.onmessage = function(e){ got(e.data); if(e.data.models){ w.terminate(); URL.revokeObjectURL(src); } };
    w.onerror = function(){ if(!R){ snaps = []; setTimeout(function(){ run(Lab(), got); }, 60); } };
  }catch(err){ setTimeout(function(){ run(Lab(), got); }, 60); }

  if('IntersectionObserver' in window){
    var io = new IntersectionObserver(function(es){ if(es[0].isIntersecting){ io.disconnect(); live = true; show(); } }, {threshold:.5});
    io.observe(one('.chart'));
  } else { live = true; show(); }

  /* the picture of the weights is painted in theme colours */
  function repaint(){ tint = null; weights(); }
  new MutationObserver(repaint).observe(document.documentElement, {attributes:true, attributeFilter:['data-theme']});
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', repaint);

  /* for checking the numbers from outside: ?lab=1 */
  if(/[?&]lab=1/.test(location.search)) window.__lab = {get:function(){ return R; }, set:function(v){ mine(); s = v; range.value = v * 100; update(); }, W:function(){ return Array.prototype.slice.call(W); }};
})();
