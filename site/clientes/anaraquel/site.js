(function () {
  var T = TH, $ = T.$, $$ = T.$$, esc = T.esc, D = T.ultima() || window.SEED;
  $$('[data-simbolo]').forEach(function (x, i) { x.innerHTML = T.simbolo(!i); }); $('.fecha').innerHTML = T.ic('x'); $('#cred').innerHTML = T.credito();
  if (T.demo) $('footer a[href="painel/"]').href = 'painel/index.html';
  var seta = T.ic('sobe').replace('<svg', '<svg style="rotate:90deg"');

  /* ---------- barra de navegação: acompanha a parte que está na tela ---------- */
  var marca = T.barra($('#barra'), [['inicio', 'Início', 'casa', '#inicio'], ['terapia', 'Terapia', 'sofa', '#terapia'], ['sobre', 'Sobre', 'gente', '#sobre'], ['ler', 'Ler', 'livro', '#ler'], ['agendar', 'Agendar', 'agenda', '#agendar']]), atual = '', travada = 0;
  $('#barra').addEventListener('click', function (e) { var b = e.target.closest('[data-b]'); if (b) { atual = b.dataset.b; marca(atual); travada = Date.now() + 900; } });

  /* ---------- rolagem: a barra marca a parte da tela e a frase do meio fica em foco ---------- */
  var pedido = 0;
  function quadro() {
    pedido = 0; var h = innerHeight; move();
    if (Date.now() > travada) { var id = 'inicio'; $$('[data-parte]').forEach(function (s) { if (s.getBoundingClientRect().top < h * .5) id = s.dataset.parte || s.id; }); if (scrollY + h > document.documentElement.scrollHeight - 60) id = 'agendar'; if (id !== atual) { atual = id; marca(id); } }
    var p = $$('#frases p'), n = 0, m = 1e9; p.forEach(function (x, i) { var r = x.getBoundingClientRect(), d = Math.abs(r.top + r.height / 2 - h * .5); if (d < m) { m = d; n = i; } }); p.forEach(function (x, i) { x.classList.toggle('aqui', i === n); });
  }
  /* ---------- movimentos: palavras que acendem, linha dos passos, foto com profundidade ---------- */
  var fim = $('.ondas .fim'); if (!T.calmo) fim.innerHTML = fim.textContent.split(' ').map(function (p) { return '<span>' + p + '</span>'; }).join(' ');
  function move() {
    if (T.calmo) return; var h = innerHeight, r = fim.getBoundingClientRect(), k = (h * .92 - r.top) / (h * .5), ps = fim.children;
    for (var i = 0; i < ps.length; i++) ps[i].style.opacity = Math.max(.16, Math.min(1, k * (ps.length + 2) - i));
    var o = $('.faixa ol'), q = o.getBoundingClientRect(), m = innerWidth <= 820; o.style.setProperty('--l', Math.max(0, Math.min(1, (h * .86 - q.top) / (m ? q.height : h * .42))));
    if (scrollY < h * 1.2) $('.cena').style.setProperty('--y', scrollY * .12 + 'px');
  }
  function pede() { if (!pedido) pedido = requestAnimationFrame(quadro); }
  addEventListener('scroll', pede, { passive: true }); addEventListener('resize', pede);

  /* ---------- conteúdo ---------- */
  var vivo = function (x) { return x.ativo !== false && x.nome; }, pub = function () { return (D.historias || []).filter(function (h) { return h.publicada !== false && h.titulo; }); }, prods = function () { return (D.produtos || []).filter(vivo); };
  function pars(t) { return String(t || '').split(/\n+/).filter(Boolean).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join(''); }
  /* o texto dela vem inteiro: os dois primeiros parágrafos abertos e o resto em Continuar lendo */
  var aberto = false;
  function sobre() {
    var l = String(D.sobre || '').split(/\n+/).filter(Boolean), c = l.length > 3 ? 2 : l.length;
    $('#tsobre').innerHTML = pars(l.slice(0, c).join('\n')) + (c < l.length ? '<div class="resto" id="resto"><div>' + pars(l.slice(c).join('\n')) + '</div></div><button type="button" class="lk" id="mais" aria-controls="resto"></button>' : '');
    var b = $('#mais'); if (!b) return; function pinta() { $('#resto').classList.toggle('on', aberto); $('#resto').inert = !aberto; b.setAttribute('aria-expanded', aberto); b.textContent = aberto ? 'Mostrar menos' : 'Continuar lendo'; }
    b.onclick = function () { aberto = !aberto; pinta(); }; pinta();
  }
  function desenha() {
    ['sub', 'crp'].forEach(function (k) { $$('[data-t=' + k + ']').forEach(function (e) { e.textContent = D[k] || ''; }); });
    var ag = D.agendar || {}, sg = window.SEED.agendar; $$('[data-ag]').forEach(function (e) { var k = e.dataset.ag; e.textContent = ag[k] || (k === 'nota' ? '' : sg[k]); });
    /* a primeira linha do título vai em itálico, como nos posts dela */
    $('#h1').innerHTML = '<span><i>' + esc(D.titulo1) + '</i> ' + esc(D.titulo2) + '</span>';
    var c0 = (D.roda || [])[0], u0 = c0 && T.url(c0.foto) || T.url(window.SEED.roda[0].foto), im = $('#cena'); if (im.getAttribute('src') !== u0) im.src = u0; im.alt = c0 && c0.legenda || '';
    $('#frases').innerHTML = (D.mensagens || []).slice(0, 3).map(function (m) { return '<p>' + esc(m) + '</p>'; }).join('');
    var ft = T.url(D.fotoTerapia), fi = $('#fterapia'); fi.hidden = !ft; if (ft && fi.getAttribute('src') !== ft) fi.src = ft; $('.faixa').classList.toggle('com', !!ft);
    var sv = (D.servicos || []).filter(vivo); $('#servicos').hidden = !sv.length;
    $('#servs').innerHTML = sv.map(function (x) { return '<div><h3>' + esc(x.nome) + '</h3><p>' + esc(x.texto) + '</p><a class="lk" href="#agendar" data-mod="' + (/presencial/i.test(x.nome) ? 1 : 0) + '">Agendar ' + (/presencial/i.test(x.nome) ? 'presencial' : /online/i.test(x.nome) ? 'online' : 'este') + '</a></div>'; }).join('');
    var pr = prods(); $('#produtos').hidden = !pr.length; $('#prods').innerHTML = pr.map(function (x, i) { return '<button type="button" data-p="' + i + '"><b>' + esc(x.nome) + '</b><span>' + esc(x.resumo) + (x.preco ? '<br><strong>' + esc(x.preco) + '</strong>' : '') + '</span>' + seta + '</button>'; }).join('');
    var f = T.url(D.foto); $('#quem').innerHTML = f ? '<img src="' + esc(f) + '" alt="Ana Moreno">' : T.simbolo(); $('#quem').classList.toggle('com', !!f);
    sobre();
    $('#fatos').innerHTML = [['Formação', D.formacao], ['Abordagem', D.abordagem], ['Quem atendo', D.publico], ['Duração', D.duracao], ['Horários', D.horarios], ['Onde', D.endereco]].filter(function (x) { return x[1]; }).map(function (x) { return '<div><dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd></div>'; }).join('');
    $('#hist').innerHTML = pub().map(function (h) { return '<button type="button" data-h="' + esc(h.id) + '">' + esc(h.titulo) + seta + '</button>'; }).join('') || '<p>Os primeiros textos chegam em breve.</p>';
    $('#perg').innerHTML = (D.perguntas || []).map(function (q) { return '<details name="d"><summary>' + esc(q.p) + T.ic('mais') + '</summary><p>' + esc(q.r) + '</p></details>'; }).join(''); $('#duvidas').hidden = !(D.perguntas || []).length;
    $('#fzap').href = T.wa(D, 'Oi, Ana Moreno! Vim pelo seu site.'); $('#fzap').innerHTML = T.ic('zap') + 'WhatsApp'; $('#fins').href = 'https://www.instagram.com/' + encodeURIComponent(D.instagram) + '/'; $('#fins').innerHTML = T.ic('insta') + '@' + esc(D.instagram);
    $('#fatos').hidden = !$('#fatos').children.length; rotulo(); quadro();
  }
  document.addEventListener('click', function (e) { var a = e.target.closest('[data-mod]'); if (a) $('#amod').selectedIndex = +a.dataset.mod; });

  /* ---------- outro olhar: a logo em 3D e os três pontos da TCC ---------- */
  (function () {
    var OLHAR = [[['Penso', '“Fiz alguma coisa errada.”'], ['Sinto', 'Um aperto no peito.'], ['Faço', 'Releio a conversa dez vezes.']], [['Penso', '“Ela pode estar ocupada.”'], ['Sinto', 'Incomoda, mas passa.'], ['Faço', 'Volto para o meu dia.']]],
      lado = 0, sel = 0, C = null, mexeu = false, caixa = $('#m3d'), tri = $('#tri'), bv = $('#virar'), relogio = 0;
    tri.innerHTML = OLHAR[0].map(function (x, i) { return '<button type="button" data-i="' + i + '"><b>' + x[0] + '</b><span></span></button>'; }).join('');
    caixa.insertAdjacentHTML('beforeend', OLHAR[0].map(function (x, i) { return '<button type="button" class="pt" data-i="' + i + '" tabindex="-1" aria-hidden="true"><i></i><b>' + x[0] + '</b></button>'; }).join(''));
    var pts = $$('.pt', caixa), li = $$('button', tri);
    function escreve() { li.forEach(function (b, i) { var s = b.lastElementChild, t = OLHAR[lado][i][1]; if (s.textContent === t) return; if (!s.textContent || T.calmo) { s.textContent = t; return; } s.classList.add('troca'); setTimeout(function () { s.textContent = t; s.classList.remove('troca'); }, 260 + i * 140); }); T.rotulo(bv, lado ? 'Voltar ao primeiro olhar' : 'Olhar por outro ângulo'); bv.setAttribute('aria-pressed', !!lado); }
    function escolhe(i, gira) { sel = i; li.concat(pts).forEach(function (b) { var on = +b.dataset.i === i; b.classList.toggle('on', on); if (b.parentNode === tri) b.setAttribute('aria-pressed', on); }); if (C) C.ativa(i); }
    function toca(e) { var b = e.target.closest('[data-i]'); if (b) { mexeu = true; escolhe(+b.dataset.i); } }
    tri.addEventListener('click', toca); caixa.addEventListener('click', toca); caixa.addEventListener('pointerdown', function () { mexeu = true; });
    bv.addEventListener('click', function () { mexeu = true; lado = 1 - lado; if (C) C.vira(); escreve(); escolhe(0); });
    escreve(); escolhe(0);
    function nasce() {
      if (C || !window.LOGO3D) return; C = LOGO3D($('#cerebro'), { gira: true, tam: innerWidth > 820 ? .7 : .74, soltas: 7, aoMover: function (l) { l.forEach(function (p, i) { var o = Math.max(0, Math.min(1, p.z * 2.4 + .75)); pts[i].style.transform = 'translate(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px)'; pts[i].style.opacity = o; pts[i].style.pointerEvents = o > .5 ? '' : 'none'; }); } });
      if (!C) { caixa.classList.add('sem'); caixa.innerHTML = T.simbolo(true); return; } C.vive(); setTimeout(function () { caixa.classList.add('nasceu'); }, T.calmo ? 0 : 2100); caixa.classList.add('pronto'); escolhe(sel);
      new IntersectionObserver(function (e) { var v = e[0].isIntersecting; clearInterval(relogio); if (v && !T.calmo) relogio = setInterval(function () { if (!mexeu && !document.hidden) escolhe((sel + 1) % 3); }, 3600); }, { threshold: .15 }).observe(caixa);
    }
    var io = new IntersectionObserver(function (e) { if (e[0].isIntersecting) { io.disconnect(); (window.requestIdleCallback || setTimeout)(nasce, { timeout: 400 }); } }, { rootMargin: '0px 0px -25% 0px' }); io.observe(caixa);
  })();

  /* ---------- profundidade: os cartões e a foto dela acompanham o ponteiro ---------- */
  if (!T.calmo && matchMedia('(hover:hover)').matches) document.addEventListener('pointermove', function (e) {
    var a = e.target.closest && e.target.closest('.modos>div>div,.quem'); $$('.gira').forEach(function (x) { if (x !== a) { x.classList.remove('gira'); x.style.removeProperty('--rx'); x.style.removeProperty('--ry'); } });
    if (a) { var r = a.getBoundingClientRect(); a.classList.add('gira'); a.style.setProperty('--ry', ((e.clientX - r.left) / r.width - .5) * 12 + 'deg'); a.style.setProperty('--rx', (.5 - (e.clientY - r.top) / r.height) * 10 + 'deg'); }
    if (scrollY < innerHeight) $('.cena').style.setProperty('--x', (e.clientX / innerWidth - .5) * -16 + 'px');
  }, { passive: true });
  (function () { var o = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('viu'); o.unobserve(e.target); } }); }, { threshold: .25 }); [$('#quem'), $('.modos')].forEach(function (x) { o.observe(x); }); })();

  /* ---------- agendar ---------- */
  function rotulo() { T.rotulo($('#bagenda'), $('#anome').value.trim() ? T.ic('zap') + 'Abrir no WhatsApp' : 'Escreva seu nome'); }
  $('#fagenda').addEventListener('input', rotulo);
  $('#fagenda').addEventListener('submit', function (e) {
    e.preventDefault(); var n = $('#anome').value.trim(); if (!n) return $('#anome').focus();
    var t = 'Oi, Ana Moreno! Meu nome é ' + n + ' e quero agendar uma conversa. Prefiro a sessão ' + $('#amod').value + ', ' + $('#aper').value + '. Quais horários você tem?';
    if (!D.whatsapp) T.copia(t).then(function (ok) { if (ok) T.aviso('Mensagem copiada. É só colar na conversa.'); });
    T.abre(T.wa(D, t));
  });

  /* ---------- leitor ---------- */
  var L = $('#leitor');
  function mostra(t, html, href, rot, f) { $('#lfoto').hidden = !f; if (f) $('#lfoto').src = f; $('#ltit').textContent = t; $('#ltexto').innerHTML = html; $('#lzap').href = href; $('#lzap').innerHTML = rot; L.showModal(); L.scrollTop = 0; $('#ltit').focus(); }
  function abre(id) { var h = pub().find(function (x) { return x.id === id; }); if (h) mostra(h.titulo, pars(h.texto), 'https://wa.me/?text=' + encodeURIComponent(h.titulo + '\n' + T.SITE + '#h-' + h.id), 'Mandar para uma amiga', T.url(h.foto)); }
  $('#hist').addEventListener('click', function (e) { var b = e.target.closest('[data-h]'); if (b) abre(b.dataset.h); });
  $('#prods').addEventListener('click', function (e) { var b = e.target.closest('[data-p]'); if (!b) return; var x = prods()[+b.dataset.p], li = function (l) { return '<ul>' + l.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>'; }; mostra(x.nome, pars(x.descricao || x.resumo) + ((x.itens || []).length ? li(x.itens) : '') + ((x.bonus || []).length ? '<p>Bônus</p>' + li(x.bonus) : '') + (x.preco ? '<p><strong>' + esc(x.preco) + '</strong></p>' : ''), T.link(x.link) || T.wa(D, 'Oi, Ana Moreno! Vi no site "' + x.nome + '" e quero saber mais.'), esc(x.botao || 'Quero este'), T.url(x.foto)); });
  L.addEventListener('click', function (e) { if (e.target === L || e.target.closest('.fecha')) L.close(); });

  /* ---------- abertura: a logo nasce em 3D no meio da tela e voa para o topo; na capa ficam folhas soltas ---------- */
  (function () {
    var html = document.documentElement, E = $('#entrada'), cv = $('#abre3d'), nm = $('.nome', E), foi = false, A = null;
    function folhas() { if (!T.calmo && window.LOGO3D) { var f = LOGO3D($('#folhas'), { so: 'folhas', soltas: innerWidth < 820 ? 8 : 15, kf: innerWidth < 820 ? 1.25 : 1 }); if (f) f.vive(); } }
    if (!html.classList.contains('entrando')) { E.remove(); return folhas(); }
    scrollTo(0, 0); nm.innerHTML = Array.from('Ana Moreno').map(function (c, i) { return '<b style="--n:' + i + '">' + (c === ' ' ? '&nbsp;' : c) + '</b>'; }).join('');
    function sai() {
      if (foi) return; foi = true; try { sessionStorage.setItem('ana-entrada', 1); } catch (e) {}
      var a = cv.getBoundingClientRect(), m = $('.topo .simb').getBoundingClientRect(), k = m.height / (a.height * .74); cv.style.transform = 'translate(' + (m.left + m.width / 2 - a.left - a.width / 2) + 'px,' + (m.top + m.height / 2 - a.top - a.height / 2) + 'px) scale(' + k + ')';
      html.classList.add('chegou'); html.classList.remove('entrando'); E.classList.add('sai'); folhas(); setTimeout(function () { html.classList.add('pousou'); }, 820); setTimeout(function () { if (A) A.para(); E.remove(); }, 1300);
    }
    E.addEventListener('pointerdown', sai); addEventListener('keydown', sai, { once: true }); var lim = setTimeout(sai, 5200);
    try { A = LOGO3D(cv, { tam: .74, soltas: innerWidth < 820 ? 7 : 12 }); } catch (e) {} if (!A) return sai(); E.classList.add('anda'); A.vive(function (t) { if (t > 3.15) { clearTimeout(lim); sai(); } });
  })();

  /* ---------- fita de palavras: passa devagar e acompanha a rolagem ---------- */
  (function () { var f = $('.fita'), t = $('#tfita'), p = 'autonomia emocional \u2003\u2003 ansiedade \u2003\u2003 autoestima \u2003\u2003 relacionamentos \u2003\u2003 '; t.textContent = p + p + p + p; if (T.calmo) return; var on = false, x = 0, u = 0, W = 0; function q(a) { if (!on) return; if (!W) W = t.getComputedTextLength() / 4; x = (x + (u ? Math.min(60, a - u) : 0) * .032) % (W || 1); u = a; t.setAttribute('startOffset', -((x + scrollY * .22) % (W || 1))); requestAnimationFrame(q); } new IntersectionObserver(function (e) { var v = e[0].isIntersecting; if (v && !on) { on = true; u = 0; requestAnimationFrame(q); } on = v; }).observe(f); })();

  desenha(); var m0 = /^#h-([\w-]+)$/.exec(location.hash);
  T.dados().then(function (d) { if (d && d.tipo === 'psi' && JSON.stringify(d) !== JSON.stringify(D)) { D = d; desenha(); } if (m0) abre(m0[1]); });
})();
