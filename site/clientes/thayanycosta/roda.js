// Anel de cartões curvos em volta da foto (adaptado do componente Orbit Cards Hero, do 21st).
// Cada cartão é cortado em tiras finas sobre um cilindro, por isso ele dobra. Arrastar gira; tocar num cartão com destino leva até ele.
window.roda = function (el, fotos, avisos, aoTocar) {
  var T = window.TH, R = 470, gira = T.$('.gira', el), eixo = T.$('.eixo', el), lista = [];
  gira.innerHTML = '';
  // uma volta só, foto e atalho se alternando; o anel inteiro fica atrás da pessoa
  var todos = [], a = fotos.slice(), b = avisos.map(function (v, i) { return { v: v, i: i }; }), n = a.length + b.length, ca = 0, cb = 0;
  for (var q = 0; q < n; q++) { if (cb * a.length >= ca * b.length && ca < a.length) todos.push({ f: a[ca++] }); else if (cb < b.length) todos.push({ av: b[cb++] }); else todos.push({ f: a[ca++] }); }
  var vao = 360 / Math.max(1, n), arco = Math.min(27, vao * .86);
  todos.forEach(function (t, i) { lista.push(t.f ? { a: i * vao, arc: arco, y: i % 4 ? -14 : 4, h: Math.round(Math.min(150, arco * 5.7)), foto: T.url(t.f.foto) } : { a: i * vao, arc: Math.min(26, arco), y: i % 4 === 1 ? 26 : -34, h: 84, av: t.av.v, i: t.av.i }); });
  var rad = Math.PI / 180;
  var pn = lista.map(function (p) {
    var k = Math.ceil(p.arc / 3.6), d = p.arc / k, W = R * p.arc * rad, fat = W / k, cor = 2 * R * Math.sin(d * rad / 2) + 1.2, x = document.createElement('div'), h = '';
    var dentro = p.av ? '<div class="pn vd' + (p.i % 2 ? ' par' : '') + '" style="width:' + W.toFixed(1) + 'px;height:' + p.h + 'px"><div class="ct"><i>' + T.ic(p.av.ic) + '</i><span><b>' + T.esc(p.av.t) + '</b><small>' + T.esc(p.av.s) + '</small></span></div></div>'
      : '<div class="pn" style="width:' + W.toFixed(1) + 'px;height:' + p.h + 'px;background-image:url(\'' + p.foto.replace(/'/g, '%27') + '\')"></div>';
    x.className = 'pnl';
    for (var i = 0; i < k; i++) h += '<div class="st"' + (p.av ? ' data-i="' + p.i + '"' : '') + ' style="width:' + cor.toFixed(2) + 'px;height:' + p.h + 'px;left:' + (-cor / 2).toFixed(2) + 'px;top:' + (p.y - p.h / 2) + 'px;transform:rotateY(' + (p.a - p.arc / 2 + d * (i + .5)).toFixed(2) + 'deg) translateZ(' + (R * Math.cos(d * rad / 2)).toFixed(2) + 'px)"><div style="position:absolute;top:0;left:' + (-(i * fat) - (cor - fat) / 2).toFixed(2) + 'px">' + dentro + '</div></div>';
    x.innerHTML = h; gira.appendChild(x); return { x: x, a: p.a, t: null };
  });
  var morto = false, ix = 0, iy = 0, mx = 0, my = 0, ang = 0, vel = 0, pega = null, vis = true, ant = 0, parado = T.calmo, raf = 0;
  function poe() { gira.style.transform = 'rotateY(' + ang.toFixed(2) + 'deg)'; ix += (mx - ix) * .06; iy += (my - iy) * .06; var tt = performance.now() / 1000; eixo.style.transform = 'translateZ(' + (-R) + 'px) rotateX(' + (-8 + iy * 4 + (parado ? 0 : Math.sin(tt * .7) * 1.6)).toFixed(2) + 'deg) rotateZ(' + (-3 + ix * 3.5 + (parado ? 0 : Math.cos(tt * .5) * 1.4)).toFixed(2) + 'deg)'; pn.forEach(function (p) { var t = Math.cos((p.a + ang) * rad) < .02; if (t !== p.t) { p.t = t; p.x.classList.toggle('tras', t); } }); }
  function anda(t) { raf = 0; if (morto) return; var dt = Math.min(.05, (t - ant) / 1000); ant = t; if (!pega) { vel += ((parado ? 0 : 13) - vel) * Math.min(1, dt * 1.6); ang += vel * dt; } poe(); if (vis && el.isConnected) raf = requestAnimationFrame(anda); }
  addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse') { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1; } }, { passive: true });
  var sy = scrollY; addEventListener('scroll', function () { var d = scrollY - sy; sy = scrollY; if (!parado && !pega) vel = Math.max(-120, Math.min(120, vel + d * .5)); }, { passive: true });
  el.onpointerdown = function (e) { var s = e.target.closest('.st'); if (!s) return; pega = { x: e.clientX, y: e.clientY, u: e.clientX, tu: e.timeStamp, a: ang, s: s, m: 0 }; el.classList.add('arrasta'); };
  window.addEventListener('pointermove', function (e) { if (!pega) return; var esc = parseFloat(getComputedStyle(el).getPropertyValue('--e')) || 1, dx = e.clientX - pega.x; pega.m = Math.max(pega.m, Math.abs(dx)); ang = pega.a + dx / esc * .16; var dt = Math.max(8, e.timeStamp - pega.tu); vel = Math.max(-160, Math.min(160, (e.clientX - pega.u) / esc * .16 / dt * 1000)); pega.u = e.clientX; pega.tu = e.timeStamp; if (!raf) poe(); });
  function solta(e) { if (!pega) return; var p = pega; pega = null; el.classList.remove('arrasta'); if (e.type === 'pointerup' && p.m < 6 && p.s.dataset.i != null) aoTocar(avisos[+p.s.dataset.i]); }
  window.addEventListener('pointerup', solta); window.addEventListener('pointercancel', solta);
  new IntersectionObserver(function (x) { vis = x[0].isIntersecting; if (vis && !raf) { ant = performance.now(); raf = requestAnimationFrame(anda); } }).observe(el);
  poe(); return { para: function () { morto = true; } };
};
