/* The two paper figures, once the page has drawn them:
   - the pipeline gets its wires (routed from where the boxes really are, so the
     same code serves the wide and the phone layout) and lights up the path
     through any step you point at;
   - the results can be ranked by the average hospital or by the weakest one. */
(function(){
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches, NS = 'http://www.w3.org/2000/svg';

  /* ---------- pipeline ---------- */
  var box = document.querySelector('[data-pipe]');
  if(box) (function(){
    var svg = box.querySelector('.wires'), flow = box.querySelector('.flow'), say = document.getElementById('pipe-say'),
        nodes = Array.prototype.slice.call(flow.querySelectorAll('.node')), by = {};
    nodes.forEach(function(n){ by[n.dataset.id] = n; });
    /* from, to, route when wide, route when narrow (a number is where along the side it lands) */
    var E = [['scan','crop','h','h'],['crop','unet','h','v'],['unet','masks','h','h'],
      ['masks','geom','bus','bus'],['masks','cnn','bus','top'],['masks','gb','bus','top'],
      ['geom','ord','h','h'],['ord','gate','h','v'],['gate','nst','h','h'],
      ['cnn','blend','h.32','v.32'],['gb','blend','h.68','v.68'],['blend','tst','h','h'],
      ['nst','cox','h.3','right.35'],['tst','cox','h.68','right.65'],['clin','cox','v','h'],['cox','rfs','h','down']];

    function path(p, r){
      var d = 'M' + p[0][0] + ' ' + p[0][1];
      for(var i = 1; i < p.length - 1; i++){
        var a = p[i - 1], b = p[i], c = p[i + 1], u = Math.hypot(b[0] - a[0], b[1] - a[1]), v = Math.hypot(c[0] - b[0], c[1] - b[1]), k = Math.min(r, u / 2, v / 2);
        if(!u || !v) continue;
        d += 'L' + (b[0] - (b[0] - a[0]) / u * k) + ' ' + (b[1] - (b[1] - a[1]) / u * k) +
             'Q' + b[0] + ' ' + b[1] + ' ' + (b[0] + (c[0] - b[0]) / v * k) + ' ' + (b[1] + (c[1] - b[1]) / v * k);
      }
      var z = p[p.length - 1];
      return d + 'L' + z[0] + ' ' + z[1];
    }
    function draw(){
      var o = box.getBoundingClientRect(), f = flow.getBoundingClientRect(), W = {}, id,
          wide = getComputedStyle(flow).gridTemplateColumns.split(' ').length > 3;
      for(id in by){ var q = by[id].getBoundingClientRect(); W[id] = {l:q.left - o.left, r:q.right - o.left, t:q.top - o.top, b:q.bottom - o.top, x:(q.left + q.right) / 2 - o.left, y:(q.top + q.bottom) / 2 - o.top, h:q.height, w:q.width}; }
      var L = f.left - o.left - (wide ? 20 : 10), R = f.right - o.left + (wide ? 20 : 10), g = 7, out = document.createDocumentFragment();
      E.forEach(function(e){
        var a = W[e[0]], b = W[e[1]], m = (wide ? e[2] : e[3]).match(/([a-z]+)(\.\d+)?/), k = m[2] ? +m[2] : .5, p;
        if(m[1] === 'h'){ var y1 = a.y, y2 = m[2] ? b.t + b.h * k : b.y, mx = (a.r + b.l) / 2;
          p = Math.abs(y1 - y2) < 3 ? [[a.r, y2], [b.l - g, y2]] : [[a.r, y1], [mx, y1], [mx, y2], [b.l - g, y2]]; }
        else if(m[1] === 'v'){ var x2 = m[2] ? b.l + b.w * k : b.x, my = (a.b + b.t) / 2;
          p = Math.abs(a.x - x2) < 3 ? [[a.x, a.b], [a.x, b.t - g]] : [[a.x, a.b], [a.x, my], [x2, my], [x2, b.t - g]]; }
        else if(m[1] === 'down') p = [[a.x, a.b], [a.x, b.t - g]];
        else if(m[1] === 'bus') p = [[a.x, a.b], [a.x, a.b + (wide ? 24 : 12)], [L, a.b + (wide ? 24 : 12)], [L, b.y], [b.l - g, b.y]];
        else if(m[1] === 'top') p = [[a.x, a.b], [a.x, a.b + 12], [L, a.b + 12], [L, b.t - 11], [b.x, b.t - 11], [b.x, b.t - g + 3]];
        else p = [[a.r, a.y], [R, a.y], [R, b.t + b.h * k], [b.r + g, b.t + b.h * k]];
        var z = p[p.length - 1], y = p[p.length - 2], an = Math.atan2(z[1] - y[1], z[0] - y[0]), c = Math.cos(an), s = Math.sin(an);
        var w = document.createElementNS(NS, 'path'), t = document.createElementNS(NS, 'path');
        w.setAttribute('d', path(p, 9)); w.dataset.e = e[0] + '>' + e[1];
        t.setAttribute('d', 'M' + (z[0] + c * 6) + ' ' + (z[1] + s * 6) + 'L' + (z[0] - c * 2 - s * 4.4) + ' ' + (z[1] - s * 2 + c * 4.4) + 'L' + (z[0] - c * 2 + s * 4.4) + ' ' + (z[1] - s * 2 - c * 4.4) + 'Z');
        t.setAttribute('class', 'tip'); t.dataset.e = w.dataset.e;
        out.appendChild(w); out.appendChild(t);
      });
      svg.textContent = ''; svg.appendChild(out);
      if(at) light(at);
    }

    /* everything that leads into a step, and everything it leads to */
    var at = null, held = null;
    function walk(id, i, set){ E.forEach(function(e){ if(e[i] === id && !set[e[0] + '>' + e[1]]){ set[e[0] + '>' + e[1]] = 1; walk(e[1 - i], i, set); } }); return set; }
    function light(n){
      at = n;
      var on = n ? Object.assign(walk(n.dataset.id, 1, {}), walk(n.dataset.id, 0, {})) : {}, ids = {};
      Object.keys(on).forEach(function(k){ k.split('>').forEach(function(q){ ids[q] = 1; }); });
      if(n) ids[n.dataset.id] = 1;
      box.classList.toggle('sel', !!n);
      nodes.forEach(function(m){ m.classList.toggle('on', !!ids[m.dataset.id]); m.classList.toggle('at', m === n); });
      Array.prototype.forEach.call(svg.children, function(p){ p.classList.toggle('on', !!on[p.dataset.e]); });
      say.textContent = '';
      if(n){ var b = document.createElement('b'); b.textContent = n.querySelector('b').textContent + '. '; say.appendChild(b); say.appendChild(document.createTextNode(n.dataset.say)); }
      else say.textContent = say.dataset.hint;
    }
    nodes.forEach(function(n, i){
      n.addEventListener('pointerenter', function(e){ if(e.pointerType !== 'touch') light(n); });
      n.addEventListener('focus', function(){ if(n.matches(':focus-visible')){ held = n; light(n); } });
      n.addEventListener('blur', function(){ held = null; light(null); });
      n.addEventListener('click', function(){ held = held === n ? null : n; light(held); });
      n.addEventListener('keydown', function(e){
        var d = {ArrowRight:1, ArrowDown:1, ArrowLeft:-1, ArrowUp:-1}[e.key];
        if(e.key === 'Escape'){ held = null; light(null); return; }
        if(!d) return;
        e.preventDefault();
        var to = nodes[(i + d + nodes.length) % nodes.length];
        n.tabIndex = -1; to.tabIndex = 0; to.focus();
      });
    });
    flow.addEventListener('pointerleave', function(){ light(held); });
    draw();
    if('ResizeObserver' in window) new ResizeObserver(draw).observe(flow); else addEventListener('resize', draw);
    if(document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
  })();

  /* ---------- results: on a phone the three tasks slide sideways, and the keyboard can reach them ---------- */
  var row = document.querySelector('#fig-results .panels');
  if(row && 'ResizeObserver' in window) new ResizeObserver(function(){
    if(row.scrollWidth > row.clientWidth + 2) row.tabIndex = 0; else row.removeAttribute('tabindex');
  }).observe(row);

  /* ---------- results: rank by the average, or by the weakest hospital ---------- */
  var rank = document.querySelector('#fig-results .rank');
  if(rank){
    rank.hidden = false;
    var btns = rank.querySelectorAll('button');
    Array.prototype.forEach.call(btns, function(b){
      b.addEventListener('click', function(){
        if(b.getAttribute('aria-pressed') === 'true') return;
        Array.prototype.forEach.call(btns, function(o){ o.setAttribute('aria-pressed', o === b); });
        Array.prototype.forEach.call(document.querySelectorAll('#fig-results .dots:not(.one) tbody'), function(tb){
          var rows = Array.prototype.slice.call(tb.rows), from = rows.map(function(r){ return r.getBoundingClientRect().top; });
          var next = rows.slice().sort(function(p, q){ return q.dataset[b.dataset.by] - p.dataset[b.dataset.by]; });
          next.forEach(function(r){ tb.appendChild(r); });
          if(calm) return;
          rows.forEach(function(r, i){
            var dy = from[i] - r.getBoundingClientRect().top;
            if(dy) r.animate([{transform:'translateY(' + dy + 'px)'}, {transform:'none'}], {duration:620, easing:'cubic-bezier(.16,1,.3,1)'});
          });
        });
      });
    });
  }
})();
