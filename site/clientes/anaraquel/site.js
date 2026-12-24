(function () {
  var T = TH, $ = T.$, $$ = T.$$, esc = T.esc, D = T.ultima() || window.SEED;
  $$('[data-simbolo]').forEach(function (x) { x.innerHTML = T.simbolo(); }); $('.fecha').innerHTML = T.ic('x'); $('#cred').innerHTML = T.credito();
  if (T.demo) $('footer a[href="painel/"]').href = 'painel/index.html';
  var seta = T.ic('sobe').replace('<svg', '<svg style="rotate:90deg"');

  /* ---------- barra de navegação: acompanha a parte que está na tela ---------- */
  var marca = T.barra($('#barra'), [['inicio', 'Início', 'casa', '#inicio'], ['terapia', 'Terapia', 'sofa', '#terapia'], ['sobre', 'Sobre', 'gente', '#sobre'], ['ler', 'Ler', 'livro', '#ler'], ['agendar', 'Agendar', 'agenda', '#agendar']]), atual = '', travada = 0;
  $('#barra').addEventListener('click', function (e) { var b = e.target.closest('[data-b]'); if (b) { atual = b.dataset.b; marca(atual); travada = Date.now() + 900; } });

  /* ---------- rolagem: a barra marca a parte da tela e a frase do meio fica em foco ---------- */
  var pedido = 0;
  function quadro() {
    pedido = 0; var h = innerHeight;
    if (Date.now() > travada) { var id = 'inicio'; $$('[data-parte]').forEach(function (s) { if (s.getBoundingClientRect().top < h * .5) id = s.id; }); if (scrollY + h > document.documentElement.scrollHeight - 60) id = 'agendar'; if (id !== atual) { atual = id; marca(id); } }
    var p = $$('#frases p'), n = 0, m = 1e9; p.forEach(function (x, i) { var r = x.getBoundingClientRect(), d = Math.abs(r.top + r.height / 2 - h * .5); if (d < m) { m = d; n = i; } }); p.forEach(function (x, i) { x.classList.toggle('aqui', i === n); });
  }
  function pede() { if (!pedido) pedido = requestAnimationFrame(quadro); }
  addEventListener('scroll', pede, { passive: true }); addEventListener('resize', pede);

  /* ---------- conteúdo ---------- */
  var vivo = function (x) { return x.ativo !== false && x.nome; }, pub = function () { return (D.historias || []).filter(function (h) { return h.publicada !== false && h.titulo; }); }, prods = function () { return (D.produtos || []).filter(vivo); };
  function pars(t) { return String(t || '').split(/\n+/).filter(Boolean).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join(''); }
  function desenha() {
    ['sub', 'crp'].forEach(function (k) { $$('[data-t=' + k + ']').forEach(function (e) { e.textContent = D[k] || ''; }); });
    var ag = D.agendar || {}, sg = window.SEED.agendar; $$('[data-ag]').forEach(function (e) { var k = e.dataset.ag; e.textContent = ag[k] || (k === 'nota' ? '' : sg[k]); });
    /* título como nos posts dela: a primeira letra caligráfica, a primeira linha em itálico, a segunda em pé */
    var t1 = String(D.titulo1 || ''), t2 = String(D.titulo2 || ''), l1 = /^[A-Z]/.test(t1); $('#h1').setAttribute('aria-label', (t1 + ' ' + t2).trim());
    $('#h1').innerHTML = '<span aria-hidden="true"><i>' + (l1 ? '<b>' + t1[0] + '</b>' + esc(t1.slice(1)) : esc(t1)) + '</i> ' + esc(t2) + '</span>';
    var c0 = (D.roda || [])[0], u0 = c0 && T.url(c0.foto) || T.url(window.SEED.roda[0].foto), im = $('#cena'); if (im.getAttribute('src') !== u0) im.src = u0; im.alt = c0 && c0.legenda || '';
    $('#frases').innerHTML = (D.mensagens || []).slice(0, 8).map(function (m) { return '<p>' + esc(m) + '</p>'; }).join(''); $('#ondas').hidden = !(D.mensagens || []).length;
    var ft = T.url(D.fotoTerapia), fi = $('#fterapia'); fi.hidden = !ft; if (ft && fi.getAttribute('src') !== ft) fi.src = ft; $('.faixa').classList.toggle('com', !!ft);
    var sv = (D.servicos || []).filter(vivo); $('#servicos').hidden = !sv.length;
    $('#servs').innerHTML = sv.map(function (x) { return '<div><h3>' + esc(x.nome) + '</h3><p>' + esc(x.texto) + '</p><a class="lk" href="#agendar" data-mod="' + (/presencial/i.test(x.nome) ? 1 : 0) + '">Agendar ' + (/presencial/i.test(x.nome) ? 'presencial' : /online/i.test(x.nome) ? 'online' : 'este') + '</a></div>'; }).join('');
    var pr = prods(); $('#produtos').hidden = !pr.length; $('#prods').innerHTML = pr.map(function (x, i) { return '<button type="button" data-p="' + i + '"><b>' + esc(x.nome) + '</b><span>' + esc(x.resumo) + (x.preco ? '<br><strong>' + esc(x.preco) + '</strong>' : '') + '</span>' + seta + '</button>'; }).join('');
    var f = T.url(D.foto); $('#quem').innerHTML = f ? '<img src="' + esc(f) + '" alt="Ana Raquel Sousa">' : T.simbolo(); $('#quem').classList.toggle('com', !!f);
    $('#tsobre').innerHTML = pars(D.sobre);
    $('#fatos').innerHTML = [['Registro', 'CRP ' + D.crp], ['Formação', D.formacao], ['Abordagem', D.abordagem], ['Quem atendo', D.publico], ['Duração', D.duracao], ['Horários', D.horarios], ['Onde', D.endereco]].filter(function (x) { return x[1]; }).map(function (x) { return '<div><dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd></div>'; }).join('');
    $('#hist').innerHTML = pub().map(function (h, i) { return '<article><h3>' + esc(h.titulo) + '</h3><p>' + esc(i ? h.resumo : String(h.texto || h.resumo).split(/\n+/)[0]) + '</p><button class="lk" type="button" data-h="' + esc(h.id) + '" aria-label="Ler ' + esc(h.titulo) + '">Ler o texto</button></article>'; }).join('') || '<p>Os primeiros textos chegam em breve.</p>';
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
