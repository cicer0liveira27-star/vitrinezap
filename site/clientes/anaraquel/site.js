(function () {
  var T = TH, $ = T.$, $$ = T.$$, esc = T.esc, D = T.ultima() || window.SEED;
  $$('[data-simbolo]').forEach(function (x) { x.innerHTML = T.simbolo(); }); $('.fecha').innerHTML = T.ic('x'); $('#cred').innerHTML = T.credito();
  if (T.demo) $('footer a[href="painel/"]').href = 'painel/index.html';
  var seta = T.ic('sobe').replace('<svg', '<svg style="rotate:90deg"');

  /* ---------- barra de navegação: acompanha a parte que está na tela ---------- */
  var marca = T.barra($('#barra'), [['inicio', 'Início', 'casa', '#inicio'], ['terapia', 'Terapia', 'sofa', '#terapia'], ['sobre', 'Sobre', 'gente', '#sobre'], ['ler', 'Ler', 'livro', '#ler'], ['agendar', 'Agendar', 'agenda', '#agendar']]), atual = '', travada = 0;
  $('#barra').addEventListener('click', function (e) { var b = e.target.closest('[data-b]'); if (b) { atual = b.dataset.b; marca(atual); travada = Date.now() + 900; } });

  /* ---------- tudo que se move com a rolagem ---------- */
  var voa = $('#voa'), pedido = 0;
  function quadro() {
    pedido = 0; var h = innerHeight, largo = innerWidth > 820;
    if (Date.now() > travada) { var id = 'inicio'; $$('[data-parte]').forEach(function (s) { if (s.getBoundingClientRect().top < h * .5) id = s.id; }); if (scrollY + h > document.documentElement.scrollHeight - 60) id = 'agendar'; if (id !== atual) { atual = id; marca(id); } }
    if (T.calmo) return;
    if (scrollY < h * 1.2) voa.style.setProperty('--sy', (-scrollY / h * 6).toFixed(3));
    var esp = largo ? innerWidth * .44 : innerWidth * .1;
    $$('#frases p').forEach(function (p) { var r = p.getBoundingClientRect(), k = (r.top + r.height / 2 - h / 2) / (h / 2); if (k < -1.6 || k > 1.6) return; var c = Math.min(1, Math.abs(k)); p.style.transform = 'translateX(' + (esp * (1 - c * c)).toFixed(1) + 'px)'; p.style.opacity = (1 - c * c * .82).toFixed(3); });
    var li = $$('#passos li'), n = 0; li.forEach(function (x, i) { if (x.getBoundingClientRect().top < h * .56) n = i; }); li.forEach(function (x, i) { x.classList.toggle('aqui', i === n); }); $('.fixa').style.setProperty('--z', 1 + n * .07);
  }
  function pede() { if (!pedido) pedido = requestAnimationFrame(quadro); }
  addEventListener('scroll', pede, { passive: true }); addEventListener('resize', pede);
  if (!T.calmo && matchMedia('(hover:hover)').matches) $('.capa').addEventListener('pointermove', function (e) { voa.style.setProperty('--mx', ((e.clientX / innerWidth - .5) * -1.6).toFixed(3)); voa.style.setProperty('--my', ((e.clientY / innerHeight - .5) * -1.6).toFixed(3)); }, { passive: true });

  /* ---------- capa: lugar, tamanho, foco e profundidade de cada peça ---------- */
  function capa() {
    var P = innerWidth > 820 ? ['--x:4%;--y:21%;--w:clamp(130px,15vw,230px);--ry:26deg;--d:16;--t:10s', '--x:80.5%;--y:47%;--w:clamp(130px,15.5vw,240px);--ry:-24deg;--d:22;--t:12s', '--x:81%;--y:15%;--w:clamp(80px,8vw,125px);--ry:-30deg;--bl:2.5px;--d:7;--t:14s'] : ['--x:6%;--y:96px;--w:33%;--ry:20deg;--d:9;--t:10s', '--x:62%;--y:116px;--w:32%;--ry:-20deg;--d:12;--t:12s', '--x:42%;--y:88px;--w:17%;--ry:-24deg;--bl:2px;--d:5;--t:14s'];
    var f = (D.roda || []).map(function (x) { return T.url(x.foto); }).filter(Boolean).slice(0, 3);
    voa.innerHTML = f.map(function (u, i) { return '<div style="' + P[i] + '"><span class="c"><img src="' + esc(u) + '" alt=""></span></div>'; }).join('') +
      '<div class="so-largo" style="--x:15%;--y:76%;--w:max-content;--ry:14deg;--d:26;--t:9s"><span class="c fala">Olá! Seja bem-vinda</span></div>' +
      '<div class="so-largo" style="--x:5%;--y:68%;--w:clamp(60px,6vw,92px);--ry:28deg;--bl:3px;--d:6;--t:13s"><span class="c cor">' + T.simbolo() + '</span></div>';
  }
  var eraLargo = innerWidth > 820; addEventListener('resize', function () { if ((innerWidth > 820) !== eraLargo) { eraLargo = !eraLargo; capa(); } });

  /* ---------- conteúdo ---------- */
  var vivo = function (x) { return x.ativo !== false && x.nome; }, pub = function () { return (D.historias || []).filter(function (h) { return h.publicada !== false && h.titulo; }); }, prods = function () { return (D.produtos || []).filter(vivo); };
  function pars(t) { return String(t || '').split(/\n+/).filter(Boolean).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join(''); }
  function desenha() {
    ['titulo1', 'titulo2', 'sub', 'crp'].forEach(function (k) { $$('[data-t=' + k + ']').forEach(function (e) { e.textContent = D[k] || ''; }); });
    var ag = D.agendar || {}, sg = window.SEED.agendar; $$('[data-ag]').forEach(function (e) { var k = e.dataset.ag; e.textContent = ag[k] || (k === 'nota' ? '' : sg[k]); });
    capa();
    $('#frases').innerHTML = (D.mensagens || []).slice(0, 8).map(function (m) { return '<p>' + esc(m) + '</p>'; }).join(''); $('#arco').hidden = !(D.mensagens || []).length;
    var ft = T.url(D.fotoTerapia) || T.url(window.SEED.fotoTerapia); if ($('#fterapia').getAttribute('src') !== ft) $('#fterapia').src = ft;
    var sv = (D.servicos || []).filter(vivo); $('#servicos').hidden = !sv.length;
    $('#servs').innerHTML = sv.map(function (x) { return '<a class="linha" href="#agendar" data-mod="' + (/presencial/i.test(x.nome) ? 1 : 0) + '"><b>' + esc(x.nome) + '</b><span>' + esc(x.texto) + '</span>' + seta + '</a>'; }).join('');
    var pr = prods(); $('#produtos').hidden = !pr.length; $('#prods').innerHTML = pr.map(function (x, i) { return '<button class="linha" type="button" data-p="' + i + '"><b>' + esc(x.nome) + '</b><span>' + esc(x.resumo) + (x.preco ? '<br><strong>' + esc(x.preco) + '</strong>' : '') + '</span>' + seta + '</button>'; }).join('');
    var f = T.url(D.foto); $('#quem').innerHTML = f ? '<img src="' + esc(f) + '" alt="Ana Raquel Sousa">' : T.simbolo();
    $('#tsobre').innerHTML = pars(D.sobre);
    $('#fatos').innerHTML = [['Registro', 'CRP ' + D.crp], ['Formação', D.formacao], ['Abordagem', D.abordagem], ['Quem atendo', D.publico], ['Duração', D.duracao], ['Horários', D.horarios], ['Onde', D.endereco]].filter(function (x) { return x[1]; }).map(function (x) { return '<div><dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd></div>'; }).join('');
    $('#hist').innerHTML = pub().map(function (h) { return '<button class="linha" type="button" data-h="' + esc(h.id) + '"><b>' + esc(h.titulo) + '</b><span>' + esc(h.resumo) + '</span>' + seta + '</button>'; }).join('') || '<p>Os primeiros textos chegam em breve.</p>';
    $('#perg').innerHTML = (D.perguntas || []).map(function (q) { return '<details name="d"><summary>' + esc(q.p) + T.ic('mais') + '</summary><p>' + esc(q.r) + '</p></details>'; }).join(''); $('#duvidas').hidden = !(D.perguntas || []).length;
    $('#fzap').href = T.wa(D, 'Oi, Ana Raquel! Vim pelo seu site.'); $('#fzap').innerHTML = T.ic('zap') + 'WhatsApp'; $('#fins').href = 'https://www.instagram.com/' + encodeURIComponent(D.instagram) + '/'; $('#fins').innerHTML = T.ic('insta') + '@' + esc(D.instagram);
    rotulo(); quadro();
  }
  document.addEventListener('click', function (e) { var a = e.target.closest('[data-mod]'); if (a) $('#amod').selectedIndex = +a.dataset.mod; });

  /* ---------- agendar ---------- */
  function rotulo() { T.rotulo($('#bagenda'), $('#anome').value.trim() ? T.ic('zap') + 'Abrir no WhatsApp' : 'Escreva seu nome'); }
  $('#fagenda').addEventListener('input', rotulo);
  $('#fagenda').addEventListener('submit', function (e) {
    e.preventDefault(); var n = $('#anome').value.trim(); if (!n) return $('#anome').focus();
    var t = 'Oi, Ana Raquel! Meu nome é ' + n + ' e quero agendar uma conversa. Prefiro a sessão ' + $('#amod').value + ', ' + $('#aper').value + '. Quais horários você tem?';
    if (!D.whatsapp) T.copia(t).then(function (ok) { if (ok) T.aviso('Mensagem copiada. É só colar na conversa.'); });
    T.abre(T.wa(D, t));
  });

  /* ---------- leitor ---------- */
  var L = $('#leitor');
  function mostra(t, html, href, rot, f) { $('#lfoto').hidden = !f; if (f) $('#lfoto').src = f; $('#ltit').textContent = t; $('#ltexto').innerHTML = html; $('#lzap').href = href; $('#lzap').innerHTML = rot; L.showModal(); L.scrollTop = 0; $('#ltit').focus(); }
  function abre(id) { var h = pub().find(function (x) { return x.id === id; }); if (h) mostra(h.titulo, pars(h.texto), 'https://wa.me/?text=' + encodeURIComponent(h.titulo + '\n' + T.SITE + '#h-' + h.id), 'Mandar para uma amiga', T.url(h.foto)); }
  $('#hist').addEventListener('click', function (e) { var b = e.target.closest('[data-h]'); if (b) abre(b.dataset.h); });
  $('#prods').addEventListener('click', function (e) { var b = e.target.closest('[data-p]'); if (!b) return; var x = prods()[+b.dataset.p], li = function (l) { return '<ul>' + l.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>'; }; mostra(x.nome, pars(x.descricao || x.resumo) + ((x.itens || []).length ? li(x.itens) : '') + ((x.bonus || []).length ? '<p>Bônus</p>' + li(x.bonus) : '') + (x.preco ? '<p><strong>' + esc(x.preco) + '</strong></p>' : ''), T.link(x.link) || T.wa(D, 'Oi, Ana Raquel! Vi no site "' + x.nome + '" e quero saber mais.'), esc(x.botao || 'Quero este'), T.url(x.foto)); });
  L.addEventListener('click', function (e) { if (e.target === L || e.target.closest('.fecha')) L.close(); });

  desenha(); var m0 = /^#h-([\w-]+)$/.exec(location.hash);
  T.dados().then(function (d) { if (d && d.tipo === 'psi' && JSON.stringify(d) !== JSON.stringify(D)) { D = d; desenha(); } if (m0) abre(m0[1]); });
})();
