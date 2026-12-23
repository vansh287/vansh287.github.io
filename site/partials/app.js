document.getElementById('yr').textContent = new Date().getFullYear();

/* ---------- theme ---------- */
(function(){
  var root = document.documentElement,
      btn = document.getElementById('themebtn'),
      mq = matchMedia('(prefers-color-scheme: dark)');

  function current(){
    var set = root.getAttribute('data-theme');
    return set ? set : (mq.matches ? 'dark' : 'light');
  }
  function label(){
    btn.setAttribute('aria-label',
      current() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  }
  label();

  function apply(next){
    root.setAttribute('data-theme', next);
    try{ localStorage.setItem('theme', next); }catch(e){}
    window.setBar(next);
    label();
  }
  btn.addEventListener('click', function(){
    var next = current() === 'dark' ? 'light' : 'dark';
    /* The new theme opens out of the switch like a lens aperture. Without
       view transitions, or with reduced motion, it is a short cross-fade. */
    if(document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches){
      var r = btn.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2,
          end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      var vt = document.startViewTransition(function(){ apply(next); });
      vt.ready.then(function(){
        root.animate({clipPath:['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + end + 'px at ' + x + 'px ' + y + 'px)']},
                     {duration:640, easing:'cubic-bezier(.16,1,.3,1)', pseudoElement:'::view-transition-new(root)'});
      }).catch(function(){});
      return;
    }
    /* damp the cross-fade so the swap reads as one movement, not a flash */
    root.classList.add('theming');
    apply(next);
    setTimeout(function(){ root.classList.remove('theming'); }, 420);
  });

  /* follow the system if the visitor never chose */
  mq.addEventListener('change', function(){
    var stored = null;
    try{ stored = localStorage.getItem('theme'); }catch(e){}
    if(!stored) label();
  });
})();

/* ---------- phone menu ---------- */
(function(){
  var btn = document.getElementById('menubtn'),
      menu = document.getElementById('menu'),
      scrim = document.getElementById('scrim');

  function setOpen(open){
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    menu.classList.toggle('open', open);
    scrim.classList.toggle('open', open);
    document.body.classList.toggle('locked', open);
  }
  btn.addEventListener('click', function(){
    setOpen(btn.getAttribute('aria-expanded') !== 'true');
  });
  scrim.addEventListener('click', function(){ setOpen(false); });
  menu.addEventListener('click', function(e){ if(e.target.closest('a')) setOpen(false); });
  document.addEventListener('keydown', function(e){
    if(e.key === 'Escape' && btn.getAttribute('aria-expanded') === 'true'){ setOpen(false); btn.focus(); }
  });
  /* the desktop bar replaces the menu; never leave it open across a resize */
  matchMedia('(min-width:1000px)').addEventListener('change', function(e){ if(e.matches) setOpen(false); });

  /* keep focus inside the panel while it is open */
  menu.addEventListener('keydown', function(e){
    if(e.key !== 'Tab') return;
    var f = menu.querySelectorAll('a');
    if(!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if(e.shiftKey && document.activeElement === first){ e.preventDefault(); btn.focus(); }
    else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); btn.focus(); }
  });
})();

/* ---------- scroll: progress line, bar state, current section ---------- */
(function(){
  var top = document.getElementById('top'),
      bar = document.getElementById('progress'),
      nav = document.getElementById('topnav'),
      ink = nav ? nav.querySelector('.ink') : null,
      h1 = document.querySelector('#intro h1');

  function group(sel){
    var links = Array.prototype.slice.call(document.querySelectorAll(sel));
    return links.map(function(a){ return {a:a, t:document.querySelector(a.getAttribute('href'))}; })
                .filter(function(x){ return x.t; });
  }
  var menuLinks = group('#menu a[href^="#"]'),
      navLinks = group('#topnav a[href^="#"]');

  /* Positions are measured once, and again only when the page's size changes
     (fonts, images, the summary opening), so a scroll frame only reads scrollY
     and then writes. Nothing forces an extra layout while scrolling. */
  var docH = 0, h1Bottom = 0, dirty = true, room = document.querySelector('section.room'), roomA = 0, roomB = 0;
  function measure(){
    var y = scrollY;
    menuLinks.forEach(function(x){ x.top = x.t.getBoundingClientRect().top + y; });
    navLinks.forEach(function(x){ x.left = x.a.offsetLeft; x.width = x.a.offsetWidth; });
    docH = document.documentElement.scrollHeight;
    h1Bottom = h1 ? h1.getBoundingClientRect().bottom + y : 0;
    if(room){ var q = room.getBoundingClientRect(); roomA = q.top + y - top.offsetHeight / 2; roomB = q.bottom + y - top.offsetHeight / 2; }
    dirty = false;
  }
  function mark(list, on){
    list.forEach(function(x){
      x.a.classList.toggle('here', x === on);
      if(x === on) x.a.setAttribute('aria-current', 'true'); else x.a.removeAttribute('aria-current');
    });
  }

  var ticking = false;
  function update(){
    ticking = false;
    if(dirty) measure();
    var y = scrollY, vh = innerHeight, max = docH - vh, line = y + vh * 0.32, m = null, n = null;
    menuLinks.forEach(function(x){ if(x.top <= line) m = x; });
    /* the last section is short: count it as reached once the page bottoms out */
    if(vh + y >= docH - 4 && menuLinks.length) m = menuLinks[menuLinks.length - 1];
    /* the bar lists fewer sections than the menu: mark one only when you are really in it */
    navLinks.forEach(function(x){ if(m && x.t === m.t) n = x; });

    bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, y / max) : 0) + ')';
    top.classList.toggle('scrolled', y > 8);
    if(h1) top.classList.toggle('past', h1Bottom - y < 40);
    if(room) top.classList.toggle('room', y >= roomA && y < roomB);
    mark(menuLinks, m);
    mark(navLinks, n);
    if(ink){
      if(n){ nav.style.setProperty('--x', n.left + 13 + 'px'); nav.style.setProperty('--w', n.width - 26 + 'px'); nav.classList.add('on'); }
      else nav.classList.remove('on');
    }
  }
  function ask(){ if(!ticking){ ticking = true; requestAnimationFrame(update); } }
  function remeasure(){ dirty = true; ask(); }
  addEventListener('scroll', ask, {passive:true});
  addEventListener('resize', remeasure);
  addEventListener('load', remeasure);
  if(document.fonts && document.fonts.ready) document.fonts.ready.then(remeasure);
  if('ResizeObserver' in window) new ResizeObserver(remeasure).observe(document.body);
  ask();
})();

/* ---------- portrait: the photo the way a machine starts to see it.
   Real edge detection on the real picture, in the browser: blur, Sobel
   gradients, keep the ridge of every edge, colour it by direction. It runs in
   short slices after the page has loaded, so nothing waits for it. ---------- */
(function(){
  var fig = document.getElementById('portrait');
  if(!fig) return;
  var frame = fig.querySelector('.frame'), img = frame.querySelector('img'), cv = fig.querySelector('.edges'),
      seam = fig.querySelector('.seam'),
      btn = document.getElementById('seebtn'), cap = document.getElementById('seecap'),
      calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function edges(done){
    var W = Math.round(Math.min(720, Math.max(480, frame.clientWidth * Math.min(1.6, devicePixelRatio || 1)))),
        H = Math.round(W * 1105 / 880), n = W * H,
        c = document.createElement('canvas'), x = c.getContext('2d', {willReadFrequently:true});
    c.width = W; c.height = H;
    x.drawImage(img, 0, 0, W, H);
    var d = x.getImageData(0, 0, W, H), px = d.data,
        g = new Float32Array(n), t = new Float32Array(n), gx = new Float32Array(n), gy = new Float32Array(n),
        m = new Float32Array(n), r = new Float32Array(n), A = .0614, B = .2448, C = .3877;
    for(var q = 0, o = (H >> 1) * W * 4, rough = 0; q < W - 1; q++) rough += Math.abs(px[o + q * 4] - px[o + q * 4 + 4]) / W;
    if(!rough || rough > 40) throw new Error('no real pixels');            /* some private browsers hand back blank or random ones */
    var passes = [
      function(y){ for(var i = y * W, e = i + W; i < e; i++) g[i] = .299 * px[i * 4] + .587 * px[i * 4 + 1] + .114 * px[i * 4 + 2]; },
      function(y){ for(var o = y * W, u = 0; u < W; u++){
        var l2 = u > 1 ? u - 2 : 0, l1 = u > 0 ? u - 1 : 0, r1 = u < W - 1 ? u + 1 : u, r2 = u < W - 2 ? u + 2 : W - 1;
        t[o + u] = A * (g[o + l2] + g[o + r2]) + B * (g[o + l1] + g[o + r1]) + C * g[o + u]; } },
      function(y){ var u2 = Math.max(0, y - 2) * W, u1 = Math.max(0, y - 1) * W, o = y * W, d1 = Math.min(H - 1, y + 1) * W, d2 = Math.min(H - 1, y + 2) * W;
        for(var u = 0; u < W; u++) g[o + u] = A * (t[u2 + u] + t[d2 + u]) + B * (t[u1 + u] + t[d1 + u]) + C * t[o + u]; },
      function(y){ if(y < 1 || y > H - 2) return;
        for(var i = y * W + 1, e = i + W - 2; i < e; i++){
          var a = g[i - W - 1], b = g[i - W], q = g[i - W + 1], f = g[i - 1], h = g[i + 1], j = g[i + W - 1], k = g[i + W], l = g[i + W + 1];
          gx[i] = q + 2 * h + l - a - 2 * f - j; gy[i] = j + 2 * k + l - a - 2 * b - q; m[i] = Math.sqrt(gx[i] * gx[i] + gy[i] * gy[i]);
        } },
      function(y){ if(y < 1 || y > H - 2) return;
        for(var i = y * W + 1, e = i + W - 2; i < e; i++){
          if(m[i] < 20) continue;
          var ax = Math.abs(gx[i]), ay = Math.abs(gy[i]), s;
          s = ay < ax * .414 ? 1 : ax < ay * .414 ? W : gx[i] * gy[i] > 0 ? W + 1 : W - 1;
          if(m[i] >= m[i - s] && m[i] >= m[i + s]) r[i] = Math.pow(Math.min(1, (m[i] - 20) / 130), .6);
        } },
      function(y){ for(var o = y * W, u = 0; u < W; u++){
        var i = o + u, v = r[i];
        if(u > 0 && u < W - 1 && y > 0 && y < H - 1) v += .3 * (r[i - 1] + r[i + 1] + r[i - W] + r[i + W]);
        v += .3 * Math.max(0, Math.min(1, (m[i] - 30) / 330));
        v = Math.min(1, v);
        var w = gx[i] * gx[i] / (gx[i] * gx[i] + gy[i] * gy[i] + 1e-6);
        w = Math.max(0, Math.min(1, .5 + (w - .5) * 1.5));             /* upright edges orange, level ones blue */
        px[i * 4]     = 14 + (169 + 71 * w - 14) * v;
        px[i * 4 + 1] = 17 + (209 - 55 * w - 17) * v;
        px[i * 4 + 2] = 26 + (255 - 164 * w - 26) * v;
      } }
    ];
    var pass = 0, y = 0;
    (function slice(){
      var t0 = performance.now();
      while(pass < passes.length){
        passes[pass](y);
        if(++y === H){ y = 0; pass++; }
        if((y & 7) === 0 && performance.now() - t0 > 5){ setTimeout(slice, 0); return; }
      }
      cv.width = W; cv.height = H;
      cv.getContext('2d', {willReadFrequently:true}).putImageData(d, 0, 0);     /* kept in main memory, so a busy graphics card can't lose it */
      done();
    })();
  }

  /* A line splits the picture: photo on its left, machine view on its right.
     It rests at the right end, where a thin strip and a handle say there is
     something to slide. A mouse or a finger drags it, and it stays where it is left. */
  var STRIP = 32, at = 100, goal = 100, raf = 0, last = 0, run = 0, held = null, used = false, machine = false;
  function end(){ return 100 - STRIP / frame.clientWidth * 100; }          /* the left end mirrors it: 100 - end() */
  function within(v){ var e = end(); return Math.max(100 - e, Math.min(e, v)); }
  function put(v){
    at = v;
    cv.style.clipPath = 'inset(0 0 0 ' + v.toFixed(2) + '%)';
    seam.style.transform = 'translateX(' + v.toFixed(2) + 'cqw)';
    seam.style.opacity = v < 99.5 ? 1 : 0;
  }
  function follow(now){
    raf = 0;
    var dt = Math.min(50, now - last); last = now;
    put(calm ? goal : at + (goal - at) * (1 - Math.exp(-dt / 45)));
    if(Math.abs(goal - at) > .06) raf = requestAnimationFrame(follow); else put(goal);
  }
  function to(v){                                                          /* by hand */
    run++; used = true; goal = within(v);
    if((goal < 50) !== machine) show(goal < 50);
    if(!raf){ last = performance.now(); raf = requestAnimationFrame(follow); }
  }
  function glide(dest, ms, then){                                          /* by itself; a hand on the line stops it */
    var me = ++run, from = at, t0 = 0;
    cancelAnimationFrame(raf); raf = 0; goal = dest;
    if(calm){ put(dest); if(then) then(); return; }
    requestAnimationFrame(function f(now){
      if(me !== run) return;
      if(!t0) t0 = now;
      var p = Math.min(1, (now - t0) / ms), e = p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      put(from + (dest - from) * e);
      if(p < 1) requestAnimationFrame(f); else if(then) then();
    });
  }
  function x(e){ var b = frame.getBoundingClientRect(); return (e.clientX - b.left) / b.width * 100; }
  function show(m){                                                        /* the button and the caption go with the picture */
    machine = m;
    btn.lastChild.textContent = btn.getAttribute(m ? 'data-on' : 'data-off');
    cap.textContent = cap.getAttribute(m ? 'data-machine' : 'data-photo');
  }

  function slider(){
    btn.hidden = false;
    btn.addEventListener('click', function(){ used = true; show(!machine); glide(machine ? 100 - end() : end(), 760); });
    /* a mouse brings the line to itself, a finger moves it by as much as it moves; up and down still scrolls the page */
    frame.addEventListener('pointerdown', function(e){
      if(e.button || held) return;
      var p = x(e), finger = e.pointerType === 'touch';
      held = {id:e.pointerId, off:finger || Math.abs(at - p) * frame.clientWidth < 2600 ? at - p : 0};
      if(!finger){ frame.setPointerCapture(e.pointerId); to(p + held.off); }
    });
    frame.addEventListener('pointermove', function(e){ if(held && e.pointerId === held.id) to(x(e) + held.off); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function(n){
      frame.addEventListener(n, function(e){ if(held && e.pointerId === held.id) held = null; });
    });
    /* until someone has used it, the strip opens a little under a passing mouse */
    frame.addEventListener('pointerenter', function(e){ if(!used && !calm && e.pointerType === 'mouse') glide(end() - 5, 260); });
    frame.addEventListener('pointerleave', function(){ if(!used) glide(end(), 420); });
    addEventListener('resize', function(){ if(!raf) put(within(at)); });
  }

  if(!calm) fig.classList.add('wait');
  var idle = window.requestIdleCallback || function(f){ setTimeout(f, 200); };
  function lock(){ fig.classList.remove('wait'); fig.classList.add('run'); }
  function begin(){
    idle(function(){
      try{
        edges(function(){
          fig.classList.add('see');
          slider();
          glide(84, 1000, function(){ glide(end(), 800); });               /* out a little, then back: it moves */
          setTimeout(lock, calm ? 0 : 900);
        });
      }catch(err){ cap.hidden = true; lock(); }                            /* no slider, so no line to drag */
    }, {timeout:1200});
  }
  if(img.complete && img.naturalWidth) begin();
  else { img.addEventListener('load', begin, {once:true}); img.addEventListener('error', function(){ fig.classList.remove('wait'); }, {once:true}); }
})();

/* ---------- publication: fold the long summary, copy the BibTeX ---------- */
(function(){
  var btn = document.querySelector('.morebtn');
  if(btn){
    var box = document.getElementById(btn.getAttribute('aria-controls')),
        lbl = btn.querySelector('span');
    box.inert = true;
    btn.addEventListener('click', function(){
      var open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      box.classList.toggle('open', open);
      box.inert = !open;
      lbl.textContent = open ? 'Show less' : 'Read the full summary';
    });
  }

  var bib = document.getElementById('bibbtn'),
      status = document.getElementById('bibstatus');
  if(!bib) return;
  function copied(ok){
    bib.textContent = ok ? 'Copied' : 'Copy failed';
    bib.classList.toggle('done', ok);
    status.textContent = ok ? 'BibTeX copied to the clipboard.' : 'Could not copy. Select the citation in the paper PDF instead.';
    setTimeout(function(){ bib.textContent = 'Copy BibTeX'; bib.classList.remove('done'); }, 2000);
  }
  function fallback(text){
    var t = document.createElement('textarea');
    t.value = text; t.setAttribute('readonly', '');
    t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select();
    var ok = false;
    try{ ok = document.execCommand('copy'); }catch(e){}
    document.body.removeChild(t);
    copied(ok);
  }
  bib.addEventListener('click', function(){
    var text = bib.getAttribute('data-bib');
    if(navigator.clipboard && window.isSecureContext){
      navigator.clipboard.writeText(text).then(function(){ copied(true); }, function(){ fallback(text); });
    } else fallback(text);
  });
})();

/* ---------- map: read out the place under the cursor ---------- */
(function(){
  var out = document.getElementById('mapread');
  if(!out) return;
  var idle = out.textContent;
  document.querySelectorAll('.map .node').forEach(function(n){
    n.addEventListener('mouseenter', function(){ out.textContent = n.dataset.blurb; });
    n.addEventListener('mouseleave', function(){ out.textContent = idle; });
    n.addEventListener('click', function(){ out.textContent = n.dataset.blurb; });
  });
})();

/* ---------- places: on a phone the list is a row of names, if this browser can draw the globe they steer.
   Decided before the first paint, so the page never changes length later. ---------- */
(function(){
  var w = document.getElementById('globewrap');
  if(w && window.WebGLRenderingContext) w.classList.add('chips');
})();

/* ---------- visit counter: a real count kept by a free counter service.
   One browser adds at most one visit a day, so reloads don't inflate it, and
   local previews never count. Nothing about the visitor is sent or stored
   beyond the date of their last visit, in their own browser. If the service
   is unreachable the counter simply stays hidden. ---------- */
(function(){
  var el = document.getElementById('visits');
  if(!el || !window.fetch) return;
  var base = parseInt(el.dataset.base, 10) || 0, out = el.querySelector('b');
  var today = new Date().toISOString().slice(0, 10), seen = null;
  try{ seen = localStorage.getItem('visited'); }catch(e){}
  var count = location.hostname.slice(-10) === '.github.io' && seen !== today && !navigator.webdriver;
  fetch('https://abacus.jasoncameron.dev/' + (count ? 'hit/' : 'get/') + el.dataset.key, {referrerPolicy:'no-referrer'})
    .then(function(r){ return r.ok ? r.json() : r.status === 404 ? {value:0} : Promise.reject(); })
    .then(function(d){
      if(typeof d.value !== 'number') return;
      if(count) try{ localStorage.setItem('visited', today); }catch(e){}
      show(base + d.value);
    }).catch(function(){});

  function show(n){
    var put = function(v){ out.textContent = Math.round(v).toLocaleString('en-IN'); };
    el.hidden = false; put(n);
    if(!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var io = new IntersectionObserver(function(es){            /* counts up once, when first seen */
      if(!es[0].isIntersecting) return;
      io.disconnect();
      var t0 = performance.now(), from = Math.max(0, n - 60);
      (function step(now){
        var p = Math.min(1, Math.max(0, (now - t0) / 1100));
        put(from + (n - from) * (1 - Math.pow(1 - p, 3)));
        if(p < 1) requestAnimationFrame(step);
      })(t0);
    });
    io.observe(el);
  }
})();

/* ---------- contact: copy the address (a mail link does nothing without a mail app) ---------- */
(function(){
  var b = document.getElementById('copymail');
  if(!b) return;
  var word = b.querySelector('span'), status = document.getElementById('mailstatus'), timer = 0;
  b.hidden = false;
  function show(ok){
    b.classList.toggle('done', ok);
    word.textContent = ok ? 'Copied' : 'Copy failed';
    if(status) status.textContent = ok ? 'Email address copied.' : 'Could not copy. The address is ' + b.getAttribute('data-copy') + '.';
    clearTimeout(timer);
    timer = setTimeout(function(){ b.classList.remove('done'); word.textContent = 'Copy'; if(status) status.textContent = ''; }, 2200);
  }
  function fallback(text){
    var t = document.createElement('textarea');
    t.value = text; t.setAttribute('readonly', '');
    t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select();
    var ok = false;
    try{ ok = document.execCommand('copy'); }catch(e){}
    document.body.removeChild(t);
    show(ok);
  }
  b.addEventListener('click', function(){
    var text = b.getAttribute('data-copy');
    if(navigator.clipboard && window.isSecureContext){
      navigator.clipboard.writeText(text).then(function(){ show(true); }, function(){ fallback(text); });
    } else fallback(text);
  });
})();
