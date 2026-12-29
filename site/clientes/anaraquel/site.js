(function () {
  var T = TH, $ = T.$, $$ = T.$$, esc = T.esc, D = T.ultima() || window.SEED;
  T.fundo($('#fundo'));
  $$('[data-simbolo]').forEach(function (x, i) { x.innerHTML = T.simbolo(!i); }); $$('[data-nome]').forEach(function (x) { x.innerHTML = T.nome(); }); $('.fecha').innerHTML = T.ic('x'); $('#cred').innerHTML = T.credito();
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
    [['#frases p'], ['#sinais li']].forEach(function (g) { var p = $$(g[0]), n = 0, m = 1e9; p.forEach(function (x, i) { var r = x.getBoundingClientRect(), d = Math.abs(r.top + r.height / 2 - h * .5); if (d < m) { m = d; n = i; } }); p.forEach(function (x, i) { x.classList.toggle('aqui', i === n); }); });
  }
  /* ---------- movimentos: palavras que acendem, linha dos passos, foto com profundidade ---------- */
  var fim = $('.ondas .fim'); if (!T.calmo) fim.innerHTML = fim.textContent.split(' ').map(function (p) { return '<span>' + p + '</span>'; }).join(' ');
  function move() {
    if (T.calmo) return; var h = innerHeight, r = fim.getBoundingClientRect(), k = (h * .92 - r.top) / (h * .5), ps = fim.children;
    for (var i = 0; i < ps.length; i++) ps[i].style.opacity = Math.max(.16, Math.min(1, k * (ps.length + 2) - i));
    var o = $('.faixa ol'), q = o.getBoundingClientRect(), m = innerWidth <= 820; o.style.setProperty('--l', Math.max(0, Math.min(1, (h * .86 - q.top) / (m ? q.height : h * .42))));
    if (scrollY < h * 1.2) { $('.cena').style.setProperty('--y', scrollY * .12 + 'px'); $('.capa .txt').style.transform = 'translate3d(0,' + scrollY * -.14 + 'px,0)'; }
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
  $('#oi').innerHTML = 'Oi, eu sou a Ana Moreno! Que bom que você chegou.'.split(' ').map(function (p, i) { return '<span style="--k:' + i + '">' + p + '</span>'; }).join(' ');
  function desenha() {
    ['sub', 'sub2', 'crp'].forEach(function (k) { $$('[data-t=' + k + ']').forEach(function (e) { e.textContent = D[k] || ''; }); });
    var ag = D.agendar || {}, sg = window.SEED.agendar; $$('[data-ag]').forEach(function (e) { var k = e.dataset.ag; var v = ag[k] || (k === 'nota' ? '' : sg[k]); if (e.textContent !== v) { e.textContent = v; e.classList.remove('pal', 'veio'); } });
    /* a primeira linha do título vai em itálico, como nos posts dela */
    $('#h1').innerHTML = '<span><i>' + esc(D.titulo1) + '</i> ' + esc(D.titulo2) + '</span>';
    var c0 = (D.roda || [])[0], u0 = c0 && T.url(c0.foto) || T.url(window.SEED.roda[0].foto), im = $('#cena'); if (im.getAttribute('src') !== u0) im.src = u0; im.alt = c0 && c0.legenda || '';
    cenas();
    $('#frases').innerHTML = (D.mensagens || []).slice(0, 3).map(function (m) { return '<p>' + esc(m) + '</p>'; }).join('');
    var ft = T.url(D.fotoTerapia), fi = $('#fterapia'); fi.hidden = !ft; if (ft && fi.getAttribute('src') !== ft) fi.src = ft; $('.faixa').classList.toggle('com', !!ft);
    var sv = (D.servicos || []).filter(vivo); $('#servicos').hidden = !sv.length;
    $('#servs').innerHTML = sv.map(function (x) { return '<div><h3>' + esc(x.nome) + '</h3><p>' + esc(x.texto) + '</p><p class="dois"><a class="lk" href="#agendar" data-mod="' + (/presencial/i.test(x.nome) ? 1 : 0) + '">Agendar ' + (/presencial/i.test(x.nome) ? 'presencial' : /online/i.test(x.nome) ? 'online' : 'este') + '</a><a class="lk" target="_blank" rel="noopener" href="' + esc(T.wa(D, T.msg.servico('seu site', x))) + '">Falar no WhatsApp</a></p></div>'; }).join('');
    var pr = prods(); $('#produtos').hidden = !pr.length; $('#prods').innerHTML = pr.map(function (x, i) { var f = T.url(x.foto); return '<button type="button" data-p="' + i + '"><span class="livro">' + (f ? '<i></i><img src="' + esc(f) + '" alt="" loading="lazy">' : T.simbolo()) + '</span><small>' + esc(x.categoria) + '</small><b>' + esc(x.nome) + '</b><span>' + esc(x.resumo) + (x.link ? x.preco ? '<br><strong>' + esc(x.preco) + '</strong>' : '' : '<br>Em breve') + '</span><em class="lk">Ver detalhes</em></button>'; }).join('');
    var f = T.url(D.foto); $('#quem').innerHTML = f ? '<img src="' + esc(f) + '" alt="Ana Moreno">' : T.simbolo(); $('#quem').classList.toggle('com', !!f);
    sobre();
    $('#fatos').innerHTML = [['Formação', D.formacao], ['Abordagem', D.abordagem], ['Quem atendo', D.publico], ['Duração', D.duracao], ['Horários', D.horarios], ['Onde', D.endereco]].filter(function (x) { return x[1]; }).map(function (x) { return '<div><dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd></div>'; }).join('');
    $('#hist').innerHTML = pub().map(function (h) { return '<button type="button" data-h="' + esc(h.id) + '">' + esc(h.titulo) + seta + '</button>'; }).join('') || '<p>Os primeiros textos chegam em breve.</p>';
    $('#perg').innerHTML = (D.perguntas || []).map(function (q) { return '<details name="d"><summary>' + esc(q.p) + T.ic('mais') + '</summary><p>' + esc(q.r) + '</p></details>'; }).join(''); $('#duvidas').hidden = !(D.perguntas || []).length;
    $('#registro').textContent = D.nomeRegistro && D.nomeRegistro !== D.nome ? D.nomeRegistro + '. ' : ''; $('#adireto').href = T.wa(D, T.msg.saber('seu site'));
    $('#fzap').href = T.wa(D, T.msg.saber('seu site')); $('#fzap').innerHTML = T.ic('zap') + 'WhatsApp'; $('#fins').href = 'https://www.instagram.com/' + encodeURIComponent(D.instagram) + '/'; $('#fins').innerHTML = T.ic('insta') + '@' + esc(D.instagram);
    $('#fatos').hidden = !$('#fatos').children.length; rotulo(); sobe(); quadro();
  }
  document.addEventListener('click', function (e) { var a = e.target.closest('[data-mod]'); if (a) { $('#amod').selectedIndex = +a.dataset.mod + 1; cheio(); } });

  /* ---------- o cérebro: fica só na seção dele, com um ponto por região; gira quando a pessoa toca ou arrasta ---------- */
  var faixa01 = function (x, a, b) { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  (function () {
    /* nome, texto, lugar no 3D, função, estrutura profunda */
    var REG = [['Córtex pré-frontal', 'Participa da nossa capacidade de planejar, avaliar situações, tomar decisões e regular emoções. Ajuda a considerar diferentes possibilidades antes de agir.', [.32, .32, .84, -.55], 'Planejamento, decisões e regulação emocional', 0],
      ['Amígdala', 'Participa do processamento das emoções e da identificação de possíveis ameaças. Na ansiedade, podemos experimentar respostas de alerta mesmo quando não existe um perigo imediato.', [.45, -.30, .45, -.95], 'Processamento emocional e percepção de ameaças', 1],
      ['Ínsula', 'Ajuda você a perceber e interpretar sinais internos do corpo, como o coração acelerado, o aperto no peito e o frio na barriga. Participa da integração dessas sensações com as experiências emocionais.', [.66, -.08, .10, -1.3], 'Percepção das sensações corporais', 1],
      ['Hipocampo', 'Tem um papel importante na formação de novas memórias e na compreensão do contexto das experiências que vivemos. Participa da maneira como relacionamos experiências anteriores às situações do presente.', [.55, -.33, -.16, -1.5], 'Memória, aprendizagem e contexto', 1],
      ['Lobo parietal', 'Participa do direcionamento da atenção e da integração das informações que recebemos pelos sentidos, ajudando na percepção do nosso corpo e do ambiente ao redor.', [.42, .58, -.42, -1.6, .36], 'Atenção e integração sensorial', 0]],
      sel = -1, C = null, caixa = $('#m3d'), tri = $('#tri'), camada = $('#pts'), logo = $('#nasce'), alvo2 = $('.p2');
    
    tri.innerHTML = REG.map(function (x, i) { return '<div><button type="button" data-i="' + i + '" aria-expanded="false"><b>' + x[0] + '</b>' + T.ic('mais') + '</button><div class="abre"><p><em>' + x[3] + '</em>' + x[1] + '</p></div></div>'; }).join('');
    camada.innerHTML = REG.map(function (x, i) { return '<button type="button" class="pt' + (x[4] ? ' fundo' : '') + '" data-i="' + i + '" tabindex="-1" aria-hidden="true"><i></i><b>' + x[0] + '</b></button>'; }).join('');
    var pts = $$('.pt', camada), li = $$('button', tri);
    function escolhe(i) { sel = i; li.forEach(function (b, k) { b.parentNode.classList.toggle('on', k === i); b.setAttribute('aria-expanded', k === i); b.nextElementSibling.inert = k !== i; }); pts.forEach(function (b, k) { b.classList.toggle('on', k === i); }); if (C) C.ativa(i); }
    function toca(e) { var b = e.target.closest('[data-i]'); if (!b) return; escolhe(+b.dataset.i); if (C) C.toca(); }
    tri.addEventListener('click', toca); camada.addEventListener('click', toca); caixa.addEventListener('pointerdown', function () { }); escolhe(0);
    function lugar() { var r = alvo2.getBoundingClientRect(), h = Math.min(r.height * .84, r.width * .66); return r.bottom < 0 || r.top > innerHeight ? null : { x: r.left + r.width / 2, y: r.top + r.height / 2, h: h, giro: 0, m: 1.2, alfa: 1, foco: 1 }; }
    function nasce() {
      if (C || !window.CEREBRO3D) return; try { C = CEREBRO3D($('#viagem'), { fora: lugar, alvo: caixa, gira: true, pontos: REG.map(function (x) { return x[2]; }), aoTocar: function (i) { escolhe(i); }, aoMover: function (l, t, k) { camada.style.visibility = l && k > .25 ? 'visible' : 'hidden'; if (l) l.forEach(function (p, i) { var o = Math.max(0, Math.min(1, p.z * 3 + .5)) * faixa01(k, .4, 1); pts[i].style.transform = 'translate(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px)'; pts[i].style.opacity = o; pts[i].style.pointerEvents = o > .4 ? '' : 'none'; pts[i].classList.toggle('esq', innerWidth < 821 ? p.x > innerWidth * .56 : p.x > innerWidth * .34); }); } }); } catch (e) {}
      if (!C) { caixa.classList.add('sem'); caixa.innerHTML = T.simbolo(true); camada.remove(); return; }
      C.vive(); C.ativa(sel);
    }
    var io = new IntersectionObserver(function (e) { if (e.some(function (x) { return x.isIntersecting; })) { io.disconnect(); (window.requestIdleCallback || setTimeout)(nasce, { timeout: 400 }); } }, { rootMargin: '60% 0px 60% 0px' }); io.observe(alvo2);

    /* o convite final: o fio se desenha com a rolagem e vira a logo; depois ela acompanha o dedo ou o ponteiro */
    (function () {
      var cv = $('canvas', logo), G = null, rx = 0, ry = 0, ax = 0, ay = 0, pega = null, solto = 0;
      function plano() { logo.innerHTML = T.simbolo(true); }
      if (T.calmo || !window.LOGO3D) return plano();
      new IntersectionObserver(function (es) {
        var v = es[0].isIntersecting; if (v && !G) { try { G = LOGO3D(cv, { quadro: quadroLogo }); } catch (e) { return plano(); } } if (G) { if (v) G.vive(); else G.dorme(); }
      }, { rootMargin: '10% 0px' }).observe(logo);
      function quadroLogo(t) {
        var V = innerHeight, p = Math.max(0, Math.min(1, (V * .98 - logo.getBoundingClientRect().top - logo.clientHeight * .25) / (V * .5))), k = faixa01(p, 0, 1), livre = faixa01(p, .9, 1); if (!pega && performance.now() - solto > 700) { ax += (0 - ax) * .03; ay += (0 - ay) * .03; } rx += (ax - rx) * .12; ry += (ay - ry) * .12; if (k <= 0) return null;
        return { x: cv.clientWidth / 2, y: cv.clientHeight * .48, w: cv.clientWidth * .80, p: k, m: .22 + .9 * (1 - k) + Math.min(.8, Math.abs(ry) * .9), ry: (1 - k) * 1.1 + livre * (Math.sin(t * .8) * .20) + ry, rx: livre * Math.sin(t * .55 + 1) * .07 + rx };
      }
      cv.addEventListener('pointerdown', function (e) { pega = [e.clientX, e.clientY, ax, ay]; try { cv.setPointerCapture(e.pointerId); } catch (x) {} });
      cv.addEventListener('pointermove', function (e) { if (pega) { ay = pega[3] + (e.clientX - pega[0]) * .009; ax = Math.max(-.8, Math.min(.8, pega[2] + (e.clientY - pega[1]) * .006)); } else if (e.pointerType === 'mouse') { var r = cv.getBoundingClientRect(); ay = ((e.clientX - r.left) / r.width - .5) * 1.1; ax = ((e.clientY - r.top) / r.height - .5) * .5; solto = performance.now(); } });
      ['pointerup', 'pointercancel'].forEach(function (x) { cv.addEventListener(x, function () { if (pega) { ay = Math.atan2(Math.sin(ay), Math.cos(ay)); pega = null; solto = performance.now(); } }); });
    })();
  })();

  /* ---------- TCC: quatro partes que se influenciam, com setas nos dois sentidos ---------- */
  (function () {
    var N = [['Pensamentos', 200, 64], ['Emoções', 336, 200], ['Comportamentos', 200, 336], ['Sensações físicas', 64, 200]], L = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [3, 1]], R = 62, s = '';
    L.forEach(function (l, i) { var a = N[l[0]], b = N[l[1]], x = b[1] - a[1], y = b[2] - a[2], d = Math.hypot(x, y), u = x / d, v = y / d, r = R + 9; s += '<path style="--i:' + i + '" pathLength="1" d="M' + (a[1] + u * r).toFixed(1) + ' ' + (a[2] + v * r).toFixed(1) + 'L' + (b[1] - u * r).toFixed(1) + ' ' + (b[2] - v * r).toFixed(1) + '"/>'; [[a, u, v], [b, -u, -v]].forEach(function (p) { var X = p[0][1] + p[1] * r, Y = p[0][2] + p[2] * r, c = Math.atan2(p[2], p[1]), q = function (k) { return (X + Math.cos(c + k) * 9).toFixed(1) + ' ' + (Y + Math.sin(c + k) * 9).toFixed(1); }; s += '<path class="pt2" style="--i:' + i + '" d="M' + q(.5) + 'L' + X.toFixed(1) + ' ' + Y.toFixed(1) + 'L' + q(-.5) + '"/>'; }); });
    $('#ciclo').innerHTML = '<svg viewBox="0 0 400 400" role="img" aria-label="Pensamentos, emoções, comportamentos e sensações físicas se influenciam nos dois sentidos.">' + s + N.map(function (n, i) { var w = n[0].split(' '); return '<g style="--i:' + i + '"><circle cx="' + n[1] + '" cy="' + n[2] + '" r="' + R + '"/><text x="' + n[1] + '" y="' + (n[2] + (w.length > 1 ? -3 : 5)) + '">' + w.map(function (p, k) { return '<tspan x="' + n[1] + '" dy="' + (k ? 16 : 0) + '">' + p + '</tspan>'; }).join('') + '</text></g>'; }).join('') + '</svg>';
    $('#temas').innerHTML = [['ansiedade', 'Ansiedade', 'Preocupação excessiva, antecipação de problemas e dificuldade de desacelerar.'], ['autonomia', 'Autonomia emocional', 'Necessidade de aprovação, insegurança nas decisões e dependência emocional.'], ['autoestima', 'Autoestima', 'Autocrítica, comparação e dificuldade de reconhecer o próprio valor.'], ['relacionamentos', 'Relacionamentos', 'Dificuldades de comunicação, insegurança afetiva e estabelecimento de limites.'], ['regulacao', 'Regulação emocional', 'Compreensão das emoções e estratégias para lidar com situações difíceis.'], ['cobranca', 'Autocobrança', 'Perfeccionismo, sobrecarga e dificuldade de reconhecer os próprios limites.']].map(function (x) { return '<div>' + T.ic(x[0]) + '<h3>' + x[1] + '</h3><p>' + x[2] + '</p></div>'; }).join('');
  })();

  /* ---------- profundidade: os cartões e a foto dela acompanham o ponteiro ---------- */
  if (!T.calmo && matchMedia('(hover:hover)').matches) document.addEventListener('pointermove', function (e) {
    var a = e.target.closest && e.target.closest('.modos>div>div,.quem'); $$('.gira').forEach(function (x) { if (x !== a) { x.classList.remove('gira'); x.style.removeProperty('--rx'); x.style.removeProperty('--ry'); } });
    if (a) { var r = a.getBoundingClientRect(); a.classList.add('gira'); a.style.setProperty('--ry', ((e.clientX - r.left) / r.width - .5) * 12 + 'deg'); a.style.setProperty('--rx', (.5 - (e.clientY - r.top) / r.height) * 10 + 'deg'); }
    if (scrollY < innerHeight) $('.cena').style.setProperty('--x', (e.clientX / innerWidth - .5) * -16 + 'px');
  }, { passive: true });
  (function () { var o = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('viu'); o.unobserve(e.target); } }); }, { threshold: .25 }); [$('#quem'), $('.modos'), $('#ciclo')].forEach(function (x) { o.observe(x); }); })();

  /* ---------- agendar ---------- */
  function rotulo() { T.rotulo($('#bagenda'), $('#anome').value.trim() ? T.ic('zap') + 'Abrir no WhatsApp' : 'Escreva seu nome'); }
  function cheio() { $$('#fagenda select').forEach(function (x) { x.classList.toggle('ok', !!x.value); }); rotulo(); }
  $('#fagenda').addEventListener('input', cheio); $('#aidade').addEventListener('input', function () { this.value = this.value.replace(/\D/g, ''); });
  /* a mensagem leva só o que ela preencheu, um dado por linha */
  function recado() {
    var v = function (i) { return $('#' + i).value.trim(); }, l = [['Nome', v('anome')], ['Idade', v('aidade') && v('aidade') + ' anos'], ['Cidade', v('acidade')], ['Assunto', v('amotivo')], ['Sessão', v('amod')], ['Melhor horário', [v('adia'), v('aper')].filter(Boolean).join(', ')], ['Recado', v('arec')]];
    return 'Oi, Ana! Vim pelo seu site e quero agendar uma conversa.\n\n' + l.filter(function (x) { return x[1]; }).map(function (x) { return '*' + x[0] + ':* ' + x[1]; }).join('\n') + '\n\nQuais horários você tem?';
  }
  $('#fagenda').addEventListener('submit', function (e) { e.preventDefault(); if (!$('#anome').value.trim()) return $('#anome').focus(); T.abre(T.wa(D, recado())); });

  /* ---------- leitor ---------- */
  var L = $('#leitor');
  function mostra(t, html, href, rot, f) { $('#lfoto').hidden = !f; if (f) $('#lfoto').src = f; $('#ltit').textContent = t; $('#ltexto').innerHTML = html; $('#lzap').href = href; $('#lzap').innerHTML = rot; L.showModal(); L.scrollTop = 0; $('#ltit').focus(); }
  function abre(id) { var h = pub().find(function (x) { return x.id === id; }); if (h) mostra(h.titulo, pars(h.texto), 'https://wa.me/?text=' + encodeURIComponent(h.titulo + '\n' + T.SITE + '#h-' + h.id), 'Mandar para uma amiga', T.url(h.foto)); }
  $('#hist').addEventListener('click', function (e) { var b = e.target.closest('[data-h]'); if (b) abre(b.dataset.h); });
  $('#prods').addEventListener('click', function (e) { var b = e.target.closest('[data-p]'); if (!b) return; var x = prods()[+b.dataset.p], li = function (l) { return '<ul>' + l.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>'; }; mostra(x.nome, (x.link ? '' : '<p><strong>Em breve</strong></p>') + pars(x.descricao || x.resumo) + ((x.itens || []).length ? li(x.itens) : '') + ((x.bonus || []).length ? '<p>Bônus</p>' + li(x.bonus) : '') + (x.link && x.preco ? '<p><strong>' + esc(x.preco) + '</strong></p>' : '') + '<p>Material digital em PDF. Não substitui a psicoterapia.</p>', T.link(x.link) || T.wa(D, T.msg.avisa(x)), x.link ? esc(x.botao || 'Quero este') : 'Quero saber quando sair', T.url(x.foto)); });
  L.addEventListener('click', function (e) { if (e.target === L || e.target.closest('.fecha')) L.close(); });

  /* ---------- abertura: a mesma do painel (T.abertura); aqui a logo voa para o topo ---------- */
  (function () {
    var html = document.documentElement, E = $('#entrada'); if (!html.classList.contains('entrando')) { E.remove(); return; } scrollTo(0, 0);
    T.abertura(E, {
      alvo: function () { html.classList.add('chegou'); var m = $('.topo .simb').getBoundingClientRect(); return { x: m.left + m.width / 2, y: m.top + m.height / 2, w: m.width }; },
      sai: function () { try { sessionStorage.setItem('ana-entrada', 1); } catch (e) {} html.classList.remove('entrando'); }, pousa: function () { html.classList.add('pousou'); }
    });
  })();

  /* ---------- fita de palavras: passa devagar e acompanha a rolagem ---------- */
  (function () { var f = $('.fita'), t = $('#tfita'), p = 'autonomia emocional \u2003\u2003 ansiedade \u2003\u2003 autoestima \u2003\u2003 relacionamentos \u2003\u2003 '; t.textContent = p + p + p + p; if (T.calmo) return; var on = false, x = 0, u = 0, W = 0; function q(a) { if (!on) return; if (!W) W = t.getComputedTextLength() / 4; x = (x + (u ? Math.min(60, a - u) : 0) * .032) % (W || 1); u = a; t.setAttribute('startOffset', -((x + scrollY * .22) % (W || 1))); requestAnimationFrame(q); } new IntersectionObserver(function (e) { var v = e[0].isIntersecting; if (v && !on) { on = true; u = 0; requestAnimationFrame(q); } on = v; }).observe(f); })();

  /* ---------- fotos com ganchos: a bolha de vidro cresce e vira a próxima foto ---------- */
  var FT = [], fi0 = -1, fsig = '', VD = null, fimg = [], fvez = 0, fauto = !T.calmo, fvisto = false, FTEMPO = 9000;
  function cenas() {
    var l = (Array.isArray(D.ganchos) ? D.ganchos : window.SEED.ganchos || []).filter(function (g) { return g && T.url(g.foto); }), sig = JSON.stringify(l); $('#cenas').hidden = !l.length; if (sig === fsig) return; fsig = sig; FT = l; fimg = []; fi0 = -1; if (!l.length) return;
    $('#glista').innerHTML = l.map(function (g, i) { return '<button type="button" data-g="' + i + '"><i></i>' + esc(g.rotulo || i + 1) + '</button>'; }).join(''); if (fvisto) foto(0);
  }
  function corre(c, x) { var a = c.scrollLeft, t0 = performance.now(); x = Math.max(0, Math.min(c.scrollWidth - c.clientWidth, x)); if (T.calmo) { c.scrollLeft = x; return; } (function q(t) { var k = Math.max(0, Math.min(1, (t - t0) / 700)); c.scrollLeft = a + (x - a) * (1 - Math.pow(1 - k, 3)); if (k < 1) requestAnimationFrame(q); })(t0); }
  function carrega(i) { return fimg[i] || (fimg[i] = new Promise(function (ok, no) { var m = new Image(); m.onload = function () { (m.decode ? m.decode() : Promise.resolve()).then(function () { ok(m); }, function () { ok(m); }); }; var u = T.url(FT[i].foto); /* foto enviada pelo painel fica em outro endereço: sem crossOrigin o vidro 3D não consegue usá-la */
    if (/^https:/.test(u)) m.crossOrigin = 'anonymous'; m.onerror = function () { if (!m.crossOrigin) return no(); m = new Image(); m._plana = true; m.onload = function () { ok(m); }; m.onerror = no; m.src = u; }; m.src = u; })); }
  function foto(i) {
    if (i === fi0 || !FT[i]) return; var g = FT[i], v = ++fvez, antes = fi0; fi0 = i;
    $$('#glista button').forEach(function (b, k) { b.classList.toggle('on', k === i); b.setAttribute('aria-pressed', k === i); if (k === i && antes >= 0) { var c = $('#glista'); corre(c, b.offsetLeft - (c.clientWidth - b.offsetWidth) / 2); } });
    var q = $('#gancho'); q.classList.remove('foi');
    carrega(i).then(function (m) {
      if (v !== fvez) return; var im = $('#gfoto'), f = g.foco || [.5, .4]; if (!VD && !T.calmo) { try { VD = window.VIDRO && VIDRO($('#gvidro')); } catch (e) {} if (!VD) $('#gvidro').hidden = true; } else if (T.calmo) $('#gvidro').hidden = true;
      var gl = false; if (VD && !m._plana) try { if (antes < 0 || !$('#cenas').classList.contains('viva')) VD.poe(m, f); else VD.troca(m, f); gl = true; } catch (e) {} $('#cenas').classList.toggle('viva', gl); im.src = m.src; im.alt = g.legenda || ''; im.style.objectPosition = f[0] * 100 + '% ' + f[1] * 100 + '%';
      setTimeout(function () { if (v !== fvez) return; q.innerHTML = String(g.texto || '').split(/\s+/).map(function (p, k) { return '<span style="--k:' + k + '">' + esc(p) + '</span>'; }).join(' '); q.offsetWidth; q.classList.add('foi'); }, antes < 0 ? 0 : 520);
      conta0(); carrega((i + 1) % FT.length).catch(function () {});
    }, function () { conta0(); });
  }
  var frel = 0; function conta0() { clearTimeout(frel); $('#cenas').classList.toggle('auto', fauto && fvisto); if (fauto && fvisto && FT.length > 1) frel = setTimeout(function () { if (!document.hidden) foto((fi0 + 1) % FT.length); else conta0(); }, FTEMPO); }
  $('#glista').addEventListener('click', function (e) { var b = e.target.closest('[data-g]'); if (b) { fauto = false; foto(+b.dataset.g); conta0(); } });
  (function () { var x0 = null, c = $('.vista'); c.addEventListener('pointerdown', function (e) { x0 = e.clientX; }); addEventListener('pointerup', function (e) { if (x0 === null) return; var d = e.clientX - x0; x0 = null; if (e.target.closest && e.target.closest('.vista') && Math.abs(d) < 8) d = -99; if (Math.abs(d) > 45 && FT.length) { fauto = false; foto((fi0 + (d < 0 ? 1 : FT.length - 1)) % FT.length); conta0(); } }); addEventListener('pointercancel', function () { x0 = null; }); })();
  new IntersectionObserver(function (e) { fvisto = e[0].isIntersecting; if (fvisto && fi0 < 0) foto(0); else conta0(); }, { rootMargin: '0px 0px -15% 0px' }).observe($('#cenas'));

  /* ---------- botões que levam a outra parte: a mesma bolha nasce no botão e mostra o destino ---------- */
  if (document.startViewTransition && !T.calmo) document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]'), d = a && !a.classList.contains('pular') && !e.metaKey && !e.ctrlKey && document.getElementById(a.getAttribute('href').slice(1)); if (!d) return; e.preventDefault();
    var r = a.getBoundingClientRect(), x = e.clientX || r.left + r.width / 2, y = e.clientY || r.top + r.height / 2, h = document.documentElement; h.style.setProperty('--vx', x + 'px'); h.style.setProperty('--vy', y + 'px'); h.style.setProperty('--vr', Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) * 1.06 + 'px'); h.classList.add('bolha');
    var tr = document.startViewTransition(function () { d.scrollIntoView({ behavior: 'instant', block: 'start' }); try { history.pushState(null, '', '#' + d.id); } catch (x) {} quadro(); }); tr.finished.finally(function () { h.classList.remove('bolha'); });
  });

  /* ---------- títulos sobem palavra por palavra; listas e cartões entram um depois do outro ---------- */
  function sobe() {
    if (T.calmo) return;
    $$('main h2:not(.so-leitor):not(.fim):not(.pal),#agendar h2:not(.pal)').forEach(function (x) { if (!x.textContent) return; x.classList.add('pal'); x.innerHTML = x.textContent.split(' ').map(function (p, i) { return '<span class="pv"><span style="--i:' + i + '">' + esc(p) + '</span></span>'; }).join(' '); olho.observe(x); });
    $$('.faixa li,#servs>div,#temas>div,#sinais>li,.espelho p,.intro p,.tcc p,#prods>*,#hist>*,#perg>details,#fatos>div,#tsobre>p,.mtx>p,.tri>div,.frase').forEach(function (x) { if (x.classList.contains('vem')) return; x.classList.add('vem'); x.style.setProperty('--i', Math.min(4, [].indexOf.call(x.parentNode.children, x))); olho.observe(x); });
  }
  var olho = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('veio'); olho.unobserve(e.target); } }); }, { rootMargin: '0px 0px -9% 0px', threshold: .05 });

  desenha(); var m0 = /^#h-([\w-]+)$/.exec(location.hash);
  T.dados().then(function (d) { if (d && d.tipo === 'psi' && JSON.stringify(d) !== JSON.stringify(D)) { D = d; desenha(); } if (m0) abre(m0[1]); });
})();
