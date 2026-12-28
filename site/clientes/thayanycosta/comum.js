// Peças usadas no site, na página da bio e no painel.
window.TH = (function () {
  var demo = !!window.TH_DEMO || /[?&]demo\b/.test(location.search);
  var PROPRIO = /^(www\.)?psithayanycosta\./.test(location.hostname); /* domínio dela: o site abre na raiz */
  var SITE = PROPRIO ? location.origin + '/' : 'https://psithayanycosta.com.br/', API = PROPRIO || /^localhost$|\.vercel\.app$|^(www\.)?vitrinezaphub\.com\.br$/.test(location.hostname) ? '/api' : 'https://vitrinezaphub.com.br/api';
  var LOJA = 'thayanycosta', CH = 'thayany-demo';
  var T = { SITE: SITE, demo: demo, API: API, LOJA: LOJA, base: '' };
  T.$ = function (s, r) { return (r || document).querySelector(s); };
  T.$$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  T.esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  T.url = function (f) { f = String(f || ''); return /^(https:|data:image\/|blob:)/.test(f) ? f : /^fotos\/[\w.-]+$/.test(f) ? T.base + f : ''; };
  T.link = function (u) { return /^https:\/\//.test(u || '') ? u : ''; };
  T.calmo = matchMedia('(prefers-reduced-motion:reduce)').matches;
  T.wa = function (d, t) { return 'https://wa.me/' + d.whatsapp + '?text=' + encodeURIComponent(t); };
  T.le = function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  T.grava = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  T.memoria = null;
  var CU = 'thayany-ultima';
  T.guarda = function (d) { T.grava(CU, { em: Date.now(), d: d }); };
  T.ultima = function () { var g = demo ? null : T.le(CU); return g && g.d && g.d.tipo === 'psi' && g.d.produtos ? g.d : null; };
  T.dados = function () {
    if (demo) return Promise.resolve(T.memoria || T.le(CH) || null);
    return fetch(API + '/loja/?a=' + LOJA, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (d) {
      var g = T.le(CU); if (g && g.d && (!d || Date.now() - g.em < 6e5 && String(g.d.atualizado || '') > String(d.atualizado || ''))) return g.d;
      if (d) T.guarda(d); return d;
    });
  };
  T.salvaDemo = function (d) { T.memoria = JSON.parse(JSON.stringify(d)); T.grava(CH, d); };
  var P = { bolsa: '<path d="M5 8.5h14l1 12H4z"/><path d="M8.5 8.5V7a3.5 3.5 0 0 1 7 0v1.5"/>', casa: '<path d="M4 11l8-7 8 7v9h-5.500v-5.500h-5V20H4z"/>', gente: '<circle cx="12" cy="8" r="4"/><path d="M4.500 20.500c.6-4 3.600-6 7.500-6s6.900 2 7.500 6"/>', sofa: '<path d="M5.500 11V8a3 3 0 0 1 3-3h7a3 3 0 0 1 3 3v3"/><path d="M3.500 11.500a2 2 0 0 1 4 0V14h9v-2.500a2 2 0 0 1 4 0V18h-17zM6 18v2M18 18v2"/>', cel: '<rect x="6.500" y="2.500" width="11" height="19" rx="3"/><path d="M11 18.500h2"/>', foto: '<rect x="3.500" y="4.500" width="17" height="15" rx="4"/><circle cx="9" cy="10" r="1.800"/><path d="M4 17l5-4 3 2.500 3.500-3.500 5 4.500"/>', folha: '<path d="M12 21v-8M12 13C7 11 5.5 7 12 3c6.5 4 5 8 0 10zM12 18c-3.5.3-5.5-1-6-4 3-.3 5 1 6 4z"/>', zap: '<path d="M3.5 20.5l1.3-4.2A8.5 8.5 0 1 1 8 19.3z"/><path d="M8.8 8.4c-.3 3.6 3 6.9 6.6 6.8l.6-1.9-2-1-1 1c-1.2-.5-2-1.4-2.5-2.5l1-1-1-2z"/>', insta: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17 7h.01"/>', lupa: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>', x: '<path d="M5 5l14 14M19 5L5 19"/>', mais: '<path d="M12 5v14M5 12h14"/>', copia: '<rect x="8.5" y="8.5" width="12" height="12" rx="3"/><path d="M15.5 8.5v-2a3 3 0 0 0-3-3h-6a3 3 0 0 0-3 3v6a3 3 0 0 0 3 3h2"/>', ok: '<path d="M4.5 12.5l5 5 10-11"/>', livro: '<path d="M12 6.5C9.5 4.7 6.5 4.5 3.5 5v13.5c3-.5 6-.3 8.5 1.5 2.5-1.8 5.5-2 8.5-1.5V5c-3-.5-6-.3-8.5 1.5zM12 6.5V20"/>', agenda: '<rect x="3.5" y="5" width="17" height="15.5" rx="4"/><path d="M8 3v4M16 3v4M3.5 10.5h17"/>', ticket: '<path d="M3.5 8a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4z"/><path d="M14.5 6v12" stroke-dasharray="2 2.5"/>', papel: '<path d="M6 3.5h8l4.5 4.5v12.5H6z"/><path d="M9 12h6M9 16h4"/>', bilhete: '<path d="M4 5h16v11h-8l-4.5 4v-4H4z"/>', cora: '<path d="M12 20C5 15 3 11.5 3.5 8.5 4.3 4.8 9.5 4 12 8c2.5-4 7.7-3.2 8.5.5C21 11.5 19 15 12 20z"/>', sai: '<path d="M14 4h5.5v16H14M4 12h11M11 8l4 4-4 4"/>', sobe: '<path d="M6 14l6-6 6 6"/>', desce: '<path d="M6 10l6 6 6-6"/>' };
  T.ic = function (n) { return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + P[n] + '</svg>'; };
  T.simbolo = function (f) { return '<svg viewBox="430 22 312 432" fill="' + (f || 'var(--sol)') + '" stroke="currentColor" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g fill="none"><path d="M586 108V441M484 175C484 270 525 335 586 335S688 270 688 175"/></g><path d="M586 35C611 60 611 82 586 108 561 82 561 60 586 35ZM450 106C484 112 492 136 485 171 452 160 440 138 450 106ZM722 106C688 112 680 136 687 171 720 160 732 138 722 106ZM541 223C562 219 579 229 584 252 562 255 546 244 541 223ZM631 262C626 283 611 293 588 291 591 269 607 259 631 262Z"/></svg>'; };
  // Barra em pílula: ícones, o atual mostra o nome, e o botão escuro no fim. Itens: [chave, nome, ícone, endereço]; sem endereço vira botão.
  T.fora = function (x) { return x && x.id === 'planner-2027' ? 'https://planner.psithayanycosta.com.br/conhecer' : ''; }; /* o planner tem página de venda e checkout próprios */
  T.capa = function (x) { return T.url(x.foto) || (T.fora(x) ? T.url('fotos/planner.webp') : ''); }; /* foto do produto; a do painel vale mais que a nossa */
  T.barra = function (el, l) { el.innerHTML = l.map(function (x) { var d = (x[2] ? T.ic(x[2]) : '') + '<span><b>' + x[1] + '</b></span>', c = x[4] ? ' class="forte"' : '', e = x[4] === 2 ? ' target="_blank" rel="noopener"' : ''; return x[3] ? '<a' + c + e + ' data-b="' + x[0] + '" href="' + T.esc(x[3]) + '" aria-label="' + x[1] + '">' + d + '</a>' : '<button type="button"' + c + ' data-b="' + x[0] + '" data-vai="' + x[0] + '" aria-label="' + x[1] + '">' + d + '</button>'; }).join(''); return function (k) { T.$$('[data-b]', el).forEach(function (b) { if (b.dataset.b === String(k)) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }); }; };
  // Abertura igual no site, na bio e no painel: a logo sobe em arame, o nome aparece e ela voa até o lugar dela (c.alvo).
  T.entrada = function (F, c) {
    var h = document.documentElement, E = T.$('#entrada'), t0 = 0, ts = 0, m = null, pronto = false, s = FIO.s; h.classList.add('entrando');
    function sai() { if (m) return; m = c.alvo(); h.classList.remove('entrando'); h.classList.add('chegou'); E.classList.add('sai'); c.sai && c.sai(); ts = performance.now(); }
    function fim() { if (pronto) return; pronto = true; h.classList.remove('chegou'); h.classList.add('pousou'); E.remove(); c.fim(); }
    E.addEventListener('pointerdown', sai); addEventListener('keydown', sai, { once: true });
    (function q(t) {
      if (!t0) t0 = t; var d = (t - t0) / 1000, o = FIO.sobe(d), W = innerWidth, H = innerHeight, T0 = Math.min(H * .42, W * .82, 430), v = m ? s((t - ts) / 900) : 0;
      o.x = W / 2; o.y = H * .41 + o.dy * T0; o.t = T0; if (m) { o.x += (m.x - o.x) * v; o.y += (m.y - o.y) * v; o.t += (m.t - o.t) * v; if (!c.viva) { o.ry *= 1 - v; o.rx *= 1 - v; o.m *= 1 - v; o.chapa = v * v; o.sombra = 1 - v; } o.p = Math.max(o.p, v); }
      F.pinta([o]); if (d > 1.5) E.classList.add('anda'); if (d > 4) sai(); if (m && v >= 1) return fim(); requestAnimationFrame(q);
    })(performance.now());
  };
  // Laço de desenho: chama f(segundos) enquanto a página está visível.
  T.laco = function (f) { var t0 = performance.now(); (function q(t) { if (!document.hidden) f((t - t0) / 1000); requestAnimationFrame(q); })(t0); };
  T.abre = function (u) { var a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); };
  T.credito = function () { return '<div class="cred"><p>Copyright Thayany Costa, ' + new Date().getFullYear() + '. Todos os direitos reservados.</p><a href="https://vitrinezaphub.com.br/?ref=site" target="_blank" rel="noopener">criado por <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4.1 13.2 2.4 17.9 7.2 14.1 Z"/><path d="M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7a2.1 2.1 0 0 1-4.1 0 2.1 2.1 0 0 1-4.2 0 2.1 2.1 0 0 1-4.2 0 2.1 2.1 0 0 1-4.3 0Z"/></svg><b>vitrinezap</b></a><small class="vzc"><a href="https://wa.me/5581988671017" target="_blank" rel="noopener">WhatsApp (81) 98867-1017</a><a href="https://instagram.com/vitrinezap.hub" target="_blank" rel="noopener">@vitrinezap.hub</a><a href="mailto:contato@vitrinezaphub.com.br">contato@vitrinezaphub.com.br</a></small></div>'; };
  var tAviso;
  T.aviso = function (t) { var a = T.$('.aviso'); if (!a) { a = document.createElement('div'); a.className = 'aviso'; a.setAttribute('role', 'status'); document.body.appendChild(a); } var d = T.$('dialog[open]'); (d || document.body).appendChild(a); a.textContent = t; requestAnimationFrame(function () { a.classList.add('vis'); }); clearTimeout(tAviso); tAviso = setTimeout(function () { a.classList.remove('vis'); }, 2600); };
  T.copia = function (t) {
    function velho() { var i = document.createElement('textarea'); i.value = t; i.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(i); i.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (e) {} i.remove(); return ok; }
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(function () { return true; }, velho);
    return Promise.resolve(velho());
  };
  // Troca o rótulo do botão com movimento, sem mudar o botão de lugar.
  T.rotulo = function (b, html) {
    var r = T.$('.rot', b); if (!r) { b.innerHTML = '<span class="enche"></span><span class="rot"><span></span></span>'; r = T.$('.rot', b); }
    if (b._rot === html) return; b._rot = html;
    var v = r.lastElementChild, n = document.createElement('span'); n.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;gap:10px'; n.innerHTML = html; n.className = 'entra';
    T.$$('.sai', r).forEach(function (x) { x.remove(); }); r.appendChild(n); v.setAttribute('aria-hidden', 'true'); v.classList.add('sai'); n.offsetWidth; n.classList.remove('entra'); setTimeout(function () { v.remove(); }, 360);
  };
  // Abas deslizantes: a gota acompanha o dedo enquanto o conteúdo corre para o lado.
  T.abas = function (raiz, aoMudar) {
    var l = T.$('[role=tablist]', raiz), p = T.$('.paineis', raiz), bs = T.$$('[role=tab]', l), ps = [].slice.call(p.children), g = document.createElement('span'), at = -1;
    g.className = 'gota'; l.insertBefore(g, l.firstChild);
    function pinta() {
      if (!p.clientWidth) return;
      var x = Math.max(0, Math.min(bs.length - 1, p.scrollLeft / p.clientWidth)), a = Math.floor(x), f = x - a, A = bs[a], B = bs[Math.min(a + 1, bs.length - 1)], mist = function (k) { return A[k] + (B[k] - A[k]) * f; };
      g.style.transform = 'translateX(' + mist('offsetLeft') + 'px)'; g.style.width = mist('offsetWidth') + 'px';
      var n = Math.round(x); if (n !== at) { at = n; bs.forEach(function (b, i) { b.setAttribute('aria-selected', i === n); b.tabIndex = i === n ? 0 : -1; ps[i].inert = i !== n; }); if (l.scrollWidth > l.clientWidth) l.scrollTo({ left: bs[n].offsetLeft - 40, behavior: 'smooth' }); alt(); aoMudar && aoMudar(n, bs[n]); }
    }
    function alt() { if (at >= 0 && ps[at]) p.style.height = ps[at].offsetHeight + 'px'; }
    function vai(i, foco) { p.scrollTo({ left: i * p.clientWidth, behavior: T.calmo ? 'auto' : 'smooth' }); if (foco) bs[i].focus({ preventScroll: true }); }
    bs.forEach(function (b, i) { b.addEventListener('click', function () { vai(i); }); b.addEventListener('keydown', function (e) { var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); vai((i + d + bs.length) % bs.length, true); } }); });
    p.addEventListener('scroll', pinta, { passive: true });
    var ro = new ResizeObserver(function () { var w = p.clientWidth; if (p._w !== w) { p._w = w; p.scrollLeft = Math.max(0, at) * w; } pinta(); alt(); }); ro.observe(p); ps.concat(bs).forEach(function (x) { ro.observe(x); });
    pinta(); return { vai: vai };
  };
  // Texto em barras que viram as palavras, linha por linha.
  T.chega = function (els, passo) { els.forEach(function (e, i) { var s = document.createElement('span'); s.className = 'chega'; while (e.firstChild) s.appendChild(e.firstChild); e.appendChild(s); setTimeout(function () { s.classList.add('pronto'); }, T.calmo ? 0 : 520 + i * (passo || 130)); }); };
  // Cada bloco com data-v chega com mola quando aparece na tela.
  T.vista = function (raiz) { var io = T._io || (T._io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('la'); io.unobserve(e.target); } }); }, { rootMargin: '0px 0px -9% 0px', threshold: .08 })); T.$$('[data-v]:not(.la)', raiz).forEach(function (e) { io.observe(e); }); };
  document.addEventListener('pointermove', function (e) { var b = e.target.closest && e.target.closest('.bt'); if (b) { var r = b.getBoundingClientRect(); b.style.setProperty('--mx', e.clientX - r.left + 'px'); b.style.setProperty('--my', e.clientY - r.top + 'px'); } }, { passive: true });
  T.valeCupom = function (c) { if (c.ativo === false || !c.marca || !c.beneficio) return false; if (!c.validade) return true; return c.validade >= new Date(Date.now() - 108e5).toISOString().slice(0, 10); };
  return T;
})();
