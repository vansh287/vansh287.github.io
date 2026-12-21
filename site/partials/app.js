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
  var docH = 0, h1Bottom = 0, dirty = true;
  function measure(){
    var y = scrollY;
    menuLinks.forEach(function(x){ x.top = x.t.getBoundingClientRect().top + y; });
    navLinks.forEach(function(x){ x.left = x.a.offsetLeft; x.width = x.a.offsetWidth; });
    docH = document.documentElement.scrollHeight;
    h1Bottom = h1 ? h1.getBoundingClientRect().bottom + y : 0;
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

/* ---------- portrait: the detector pass, once on load and again on hover ---------- */
(function(){
  var p = document.getElementById('portrait');
  if(!p || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var busy = false;
  function run(){
    if(busy) return;
    busy = true;
    if(p.classList.contains('run')){
      /* restart the keyframes a frame later rather than forcing a layout now */
      p.classList.remove('run');
      requestAnimationFrame(function(){ requestAnimationFrame(function(){ p.classList.add('run'); }); });
    } else {
      p.classList.add('run');
    }
    setTimeout(function(){ busy = false; }, 2600);
  }
  run();
  p.addEventListener('mouseenter', run);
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
