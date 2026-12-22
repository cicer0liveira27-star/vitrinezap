(function () {
  var T = TH, $ = T.$, $$ = T.$$, esc = T.esc, D = window.SEED;
  $$('[data-simbolo]').forEach(function (x) { x.innerHTML = T.simbolo(x.dataset.simbolo); });
  $$('[data-ic]').forEach(function (x) { x.innerHTML = T.ic(x.dataset.ic); });
  $('#abrebusca').innerHTML = T.ic('lupa'); if (T.demo) $('footer a[href="painel/"]').href = 'painel/index.html';
  $('#cred').innerHTML = T.credito();
  var wa = function (t) { return T.wa(D, t); };

  /* ---------- fuso de cada estado ---------- */
  var UF = { AC: ['do Acre', 'Rio_Branco'], AL: ['de Alagoas', 'Maceio'], AP: ['do Amapá', 'Belem'], AM: ['do Amazonas', 'Manaus'], BA: ['da Bahia', 'Bahia'], CE: ['do Ceará', 'Fortaleza'], DF: ['do Distrito Federal', 'Sao_Paulo'], ES: ['do Espírito Santo', 'Sao_Paulo'], GO: ['de Goiás', 'Sao_Paulo'], MA: ['do Maranhão', 'Fortaleza'], MT: ['de Mato Grosso', 'Cuiaba'], MS: ['de Mato Grosso do Sul', 'Campo_Grande'], MG: ['de Minas Gerais', 'Sao_Paulo'], PA: ['do Pará', 'Belem'], PB: ['da Paraíba', 'Fortaleza'], PR: ['do Paraná', 'Sao_Paulo'], PE: ['de Pernambuco', 'Recife'], PI: ['do Piauí', 'Fortaleza'], RJ: ['do Rio de Janeiro', 'Sao_Paulo'], RN: ['do Rio Grande do Norte', 'Fortaleza'], RS: ['do Rio Grande do Sul', 'Sao_Paulo'], RO: ['de Rondônia', 'Porto_Velho'], RR: ['de Roraima', 'Boa_Vista'], SC: ['de Santa Catarina', 'Sao_Paulo'], SP: ['de São Paulo', 'Sao_Paulo'], SE: ['de Sergipe', 'Maceio'], TO: ['do Tocantins', 'Araguaina'] };
  function hora(z) { var p = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/' + z, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()).split(':'); return [+p[0], +p[1]]; }
  function dif(uf) { var a = hora(UF[uf][1]), b = hora('Sao_Paulo'), d = a[0] - b[0]; return d > 12 ? d - 24 : d < -12 ? d + 24 : d; }
  function ponteiros(s, h) { $('.hh', s).style.transform = 'rotate(' + (h[0] % 12 * 30 + h[1] / 2) + 'deg)'; $('.mm', s).style.transform = 'rotate(' + h[1] * 6 + 'deg)'; }
  var dois = function (n) { return (n < 10 ? '0' : '') + n; }, fala = function (h) { return dois(h[0]) + 'h' + dois(h[1]); };
  $('#auf').innerHTML = '<option value="" disabled selected>de qual estado?</option>' + Object.keys(UF).map(function (k) { return '<option value="' + k + '">' + UF[k][0] + '</option>'; }).join('');
  function fuso() {
    var r = hora('Sao_Paulo'), rs = $$('.relogios svg'), uf = $('#auf').value; ponteiros(rs[0], r);
    $('#h1').style.cssText = 'transform-origin:20px 20px;transform:rotate(' + (r[0] % 12 * 30 + r[1] / 2) + 'deg)'; $('#m1').style.cssText = 'transform-origin:20px 20px;transform:rotate(' + r[1] * 6 + 'deg)';
    var pres = $('#amod').value === 'presencial', d = uf && !pres ? dif(uf) : 0, n = Math.abs(d), t = pres ? 'O consultório fica na Madalena, em Recife. O endereço completo vai pelo WhatsApp.' : 'Atendo por vídeo em todo o Brasil.';
    $('.relogios').toggleAttribute('hidden', !d); $('#rel2').toggleAttribute('hidden', !d);
    if (d) { ponteiros(rs[1], hora(UF[uf][1])); t = 'Seu relógio está ' + n + (n > 1 ? ' horas ' : ' hora ') + (d < 0 ? 'atrás' : 'à frente') + ' de Brasília. Já vai escrito na mensagem, para a gente marcar no seu horário.'; }
    if ($('#fuso').textContent !== t) $('#fuso').textContent = t;
  }
  function agenda(tocou) {
    var n = $('#anome').value.trim(), u = $('#auf').value, p = $('#aper').value, f = (n ? 1 : 0) + (u ? 1 : 0) + (p ? 1 : 0), b = $('#bagenda');
    b.style.setProperty('--p', f / 3); T.rotulo(b, !n ? 'Escreva seu nome' : !u ? 'Escolha seu estado' : !p ? 'Escolha o período' : T.ic('zap') + 'Abrir no WhatsApp');
    return !n ? $('#anome') : !u ? $('#auf') : !p ? $('#aper') : null;
  }
  $('#fagenda').addEventListener('input', function () { agenda(); fuso(); });
  $('#fagenda').addEventListener('submit', function (e) {
    e.preventDefault(); var falta = agenda(); if (falta) { falta.focus(); return; }
    var u = $('#auf').value, pres = $('#amod').value === 'presencial', d = pres ? 0 : dif(u), n = Math.abs(d);
    T.abre(wa('Oi, Thayany! Meu nome é ' + $('#anome').value.trim() + ', falo ' + UF[u][0] + ' e quero marcar uma conversa ' + (pres ? 'presencial, no consultório da Madalena' : 'por vídeo') + '. Prefiro ' + $('#adia').value + ', ' + $('#aper').value + (d ? ' no meu horário (aqui são ' + n + (n > 1 ? ' horas' : ' hora') + (d < 0 ? ' a menos' : ' a mais') + ' que em Brasília)' : '') + '. Quais horários você tem?'));
  });
  setInterval(fuso, 20000);

  var hs = hora('Sao_Paulo')[0]; $('#sauda').textContent = hs < 5 || hs >= 18 ? 'Boa noite' : hs < 12 ? 'Bom dia' : 'Boa tarde';
  $('#fagenda').addEventListener('change', function (e) { var c = e.target; c.classList.remove('pulou'); void c.offsetWidth; c.classList.add('pulou'); });

  /* ---------- fita de mensagens e paralaxe ---------- */
  function trechos() { var m = D.mensagens || []; return m.length ? m.map(function (x) { return x.replace(/[.]$/, ''); }).join('\u2003\u2022\u2003') + '\u2003\u2022\u2003' : ''; }
  var larguraFita = 0, pf = 0, vf = 46, yf = scrollY, fitaVe = false, tfita = 0;
  function fita(t) {
    var dt = Math.min(.05, (t - tfita) / 1000), d = scrollY - yf; tfita = t; yf = scrollY; if (!fitaVe) return;
    if (!larguraFita) { try { larguraFita = $('.fita text').getSubStringLength(0, trechos().length); } catch (e) {} }
    vf += ((46 + Math.abs(d) * 14) - vf) * .12; pf = (pf + vf * dt) % (larguraFita || 2000); $('#tf').setAttribute('startOffset', (-pf).toFixed(1)); requestAnimationFrame(fita);
  }
  new IntersectionObserver(function (e) { var v = e[0].isIntersecting && !T.calmo, antes = fitaVe; fitaVe = v; if (v && !antes) { tfita = performance.now(); yf = scrollY; requestAnimationFrame(fita); } }, { rootMargin: '90px' }).observe($('.fita svg'));
  if (!T.calmo) addEventListener('scroll', function () { var q = $('.retrato'), b = q.getBoundingClientRect(); if (b.bottom > 0 && b.top < innerHeight) q.style.setProperty('--pp', ((b.top + b.height / 2) / innerHeight - .5) * -7 + '%'); }, { passive: true });

  /* ---------- conteúdo ---------- */
  var iMsg = 0, pub = function () { return (D.historias || []).filter(function (h) { return h.publicada !== false && h.titulo; }); }, cup = function () { return (D.cupons || []).filter(T.valeCupom); };
  function mostraMsg() { var m = D.mensagens || [], b = $('#msg'); if (!m.length) return; iMsg = (iMsg + m.length) % m.length; b.innerHTML = '<span>' + esc(m[iMsg]) + '</span>'; T.chega([b], 0); $('#mandar').href = 'https://wa.me/?text=' + encodeURIComponent(m[iMsg] + '\n\nMensagem da psicóloga Thayany Costa: ' + T.SITE); }
  $('#outra').onclick = function () { iMsg++; mostraMsg(); };
  var anel = null;
  function desenha() {
    ['titulo1', 'titulo2', 'sub', 'crp'].forEach(function (k) { $$('[data-t=' + k + ']').forEach(function (e) { if (D[k] && e.textContent !== D[k]) e.textContent = D[k]; }); });
    var f = T.url(D.foto); if (f && $('#pessoa').getAttribute('src') !== f) { $('#pessoa').removeAttribute('height'); $('#pessoa').src = f; }
    var c = cup(), pr = prods(), kk = pr.length;
    $$('[data-se-cupons]').forEach(function (e) { e.hidden = !c.length; }); $('#cupons').hidden = !c.length; $$('[data-se-prod]').forEach(function (e) { e.hidden = !kk; });
    var av = [{ t: 'Agendar', s: 'Online, por vídeo', ic: 'agenda', v: '#agendar' }, { t: 'Histórias', s: 'Textos curtos para ler', ic: 'livro', v: '#ler' }];
    if (c.length) av.push({ t: 'Cupons', s: c.length + (c.length > 1 ? ' descontos ativos' : ' desconto ativo'), ic: 'ticket', v: '#cupons' });
    av.push({ t: 'Mensagens', s: 'Para os dias corridos', ic: 'bilhete', v: 'msg' }); if (kk) av.push({ t: 'Produtos', s: 'Materiais e recursos', ic: 'papel', v: '#produtos' }); av.push({ t: 'Opinião', s: 'Conte como foi', ic: 'cora', v: '#opiniao' });
    $$('[data-fila]>*').forEach(function (x, i) { x.dataset.v = ''; x.style.setProperty('--i', i); });
    if (anel) anel.para(); anel = roda($('#palco'), (D.roda || []).filter(function (x) { return T.url(x.foto); }).slice(0, 10), av, function (a) { if (a.v === 'msg') { abLer.vai(1); a = { v: '#ler' }; } $(a.v).scrollIntoView(); });
    $('#sobre').innerHTML = String(D.sobre || '').split(/\n+/).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('');
    $('#fatos').innerHTML = [['Formação', D.formacao], ['Abordagem', D.abordagem], ['Quem eu atendo', D.publico], ['Duração da sessão', D.duracao], ['Horários', D.horarios], ['Consultório', D.endereco]].filter(function (x) { return x[1]; }).map(function (x) { return '<div><dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd></div>'; }).join('');
    $('#duvidas').innerHTML = (D.perguntas || []).map(function (q) { return '<details name="d"><summary>' + esc(q.p) + T.ic('mais') + '</summary><p>' + esc(q.r) + '</p></details>'; }).join('');
    $('#hist').innerHTML = pub().map(function (h) { return '<button data-v data-h="' + esc(h.id) + '"><span class="im" style="display:block">' + (T.url(h.foto) ? '<img src="' + esc(T.url(h.foto)) + '" alt="" loading="lazy">' : '') + '</span><span><h3>' + esc(h.titulo) + '</h3><p>' + esc(h.resumo) + '</p></span></button>'; }).join('') || '<p>Os primeiros textos chegam em breve.</p>';
    $('#lcupons').innerHTML = c.map(function (x, i) { return '<div class="cupom" data-v="pula" style="--i:' + i + '"><div><h3>' + esc(x.marca) + '</h3><p>' + esc(x.beneficio) + '</p>' + (T.link(x.link) ? '<a href="' + esc(x.link) + '" target="_blank" rel="noopener sponsored">Abrir a loja</a>' : '') + (x.validade ? '<small>Vale até ' + x.validade.split('-').reverse().join('/') + '</small>' : '') + '</div>' + (x.codigo ? '<button data-c="' + i + '" aria-label="Copiar o código ' + esc(x.codigo) + '">' + T.ic('copia') + '<span>' + esc(x.codigo) + '</span></button>' : '') + '</div>'; }).join('');
    $('#prods').innerHTML = pr.map(function (x, i) {
      var f = T.url(x.foto), lk = T.link(x.link);
      return '<article class="prod" data-v style="--i:' + i + '"><button class="pim" data-p="' + i + '" aria-label="Ver detalhes de ' + esc(x.nome) + '">' + (f ? '<img src="' + esc(f) + '" alt="" loading="lazy">' : capinha(x, i)) + '</button><div class="pin">' + (x.categoria ? '<small class="tag">' + esc(x.categoria) + '</small>' : '') + '<h3>' + esc(x.nome) + '</h3><p>' + esc(x.resumo) + '</p>' + preco(x) + '<div class="pa"><a class="bt" href="' + esc(lk || wa('Oi, Thayany! Vi no site "' + x.nome + '" e quero saber mais.')) + '" target="_blank" rel="noopener">' + (lk ? '' : T.ic('zap')) + esc(x.botao || 'Quero este') + '</a><button class="ln" data-p="' + i + '">Ver detalhes</button></div></div></article>';
    }).join('');
    depoimentos();
    $('#fzap').href = wa('Oi, Thayany! Vim pelo seu site.'); $('#fzap').innerHTML = T.ic('zap') + 'WhatsApp'; $('#fins').href = 'https://www.instagram.com/' + encodeURIComponent(D.instagram) + '/'; $('#fins').innerHTML = T.ic('insta') + '@' + esc(D.instagram);
    var op = D.opinioes || {}; $('#opiniao').hidden = op.ativo === false; $('#publicas').innerHTML = (op.publicas || []).map(function (o) { return '<div><blockquote>' + esc(o.texto) + '</blockquote><p>' + esc(o.nome || 'Anônimo') + ', sobre ' + (o.sobre === 'kit' ? 'os produtos' : 'os textos do site') + '</p></div>'; }).join('');
    var fl = trechos(); $('.fita').hidden = !fl; $('#tf').textContent = fl ? Array(Math.ceil(900 / fl.length) + 1).join(fl) : ''; larguraFita = 0;
    mostraMsg(); agenda(); fuso(); T.vista();
  }
  function prods() { return (D.produtos || []).filter(function (x) { return x.ativo !== false && x.nome; }); }
  function preco(x) { return x.preco ? '<p class="preco">' + (x.precoAntes ? '<s>' + esc(x.precoAntes) + '</s> ' : '') + '<b>' + esc(x.preco) + '</b></p>' : ''; }
  function capinha(x, i) { return '<span class="ph ph' + i % 4 + '">' + T.simbolo('none') + '</span>'; }
  function abreProd(i) {
    var x = prods()[i]; if (!x) return; var l = $('#leitor'), f = T.url(x.foto), lk = T.link(x.link);
    $('#lfoto').hidden = !f; if (f) $('#lfoto').src = f; $('#ltag').textContent = x.categoria || ''; $('#ltit').textContent = x.nome;
    $('#ltexto').innerHTML = String(x.descricao || x.resumo || '').split(/\n\s*\n/).map(function (p) { return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join('') + ((x.itens || []).length ? '<h3>O que vem</h3><ul class="lista">' + x.itens.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '') + ((x.bonus || []).length ? '<h3>Bônus</h3><ul class="lista">' + x.bonus.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '') + preco(x);
    $('#lzap').href = lk || wa('Oi, Thayany! Vi no site "' + x.nome + '" e quero saber mais.'); $('#lzap').innerHTML = (lk ? '' : T.ic('zap')) + esc(x.botao || 'Quero este');
    l.showModal(); $('.lcx').scrollTop = 0; $('#ltit').focus();
  }
  $('#prods').addEventListener('click', function (e) { var b = e.target.closest('[data-p]'); if (b) abreProd(+b.dataset.p); });
  /* depoimentos: cartões na horizontal, com setas e pontinhos */
  var ESTRELA = '<svg viewBox="0 0 24 24"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"/></svg>';
  function depoimentos() {
    var o = D.depoimentos || {}, l = (o.lista || []).filter(function (x) { return x.ativo !== false && x.nome && x.texto; });
    $('#depoimentos').hidden = o.ativo === false || !l.length; if ($('#depoimentos').hidden) return;
    $('#dtit').textContent = o.titulo || 'O que dizem sobre os produtos'; $('#dsub').textContent = o.sub || '';
    $('#dtrilho').innerHTML = l.map(function (x) { var f = T.url(x.foto), n = +x.estrelas || 5; return '<figure class="dep"><div class="dh"><span class="av">' + (f ? '<img src="' + esc(f) + '" alt="" loading="lazy">' : esc(x.nome.trim()[0] || '')) + '</span><div><b>' + esc(x.nome) + '</b><span class="est" role="img" aria-label="' + n + ' de 5 estrelas">' + [0, 1, 2, 3, 4].map(function (k) { return k < n ? ESTRELA : ESTRELA.replace('<svg', '<svg class="vz"'); }).join('') + '</span></div></div><blockquote>' + esc(x.texto) + '</blockquote>' + (x.produto ? '<figcaption>Sobre ' + esc(x.produto) + '</figcaption>' : '') + '</figure>'; }).join('');
    pontos();
  }
  function porTela() { var t = $('#dtrilho'), c = t.firstElementChild; return c ? Math.max(1, Math.round(t.clientWidth / (c.offsetWidth + 24))) : 1; }
  function pontos() { var t = $('#dtrilho'), n = Math.ceil(t.children.length / porTela()); $('#dpontos').innerHTML = n > 1 ? Array(n + 1).join('<i></i>') : ''; $('#dant').hidden = $('#dprox').hidden = n < 2; marca(); }
  function marca() { var t = $('#dtrilho'), m = t.scrollWidth - t.clientWidth, ps = $$('#dpontos i'), k = m > 0 ? Math.round(t.scrollLeft / m * (ps.length - 1)) : 0; ps.forEach(function (p, i) { p.classList.toggle('aqui', i === k); }); $('#dant').disabled = t.scrollLeft < 4; $('#dprox').disabled = t.scrollLeft > m - 4; }
  $('#dant').innerHTML = '<svg viewBox="0 0 24 24" class="i"><path d="M15 5l-7 7 7 7"/></svg>'; $('#dprox').innerHTML = '<svg viewBox="0 0 24 24" class="i"><path d="M9 5l7 7-7 7"/></svg>';
  function pula(d) { var t = $('#dtrilho'); t.scrollBy({ left: d * t.clientWidth, behavior: T.calmo ? 'auto' : 'smooth' }); }
  $('#dant').onclick = function () { pula(-1); }; $('#dprox').onclick = function () { pula(1); }; $('#dtrilho').addEventListener('scroll', marca, { passive: true }); addEventListener('resize', function () { if (!$('#depoimentos').hidden) pontos(); });
  $('#dtrilho').addEventListener('keydown', function (e) { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); pula(e.key === 'ArrowRight' ? 1 : -1); } });
  var papeis = []; function papel(t) { return '<div class="papel">' + T.simbolo('var(--sol)') + '<h3>' + esc(t) + '</h3><u></u><u style="width:88%"></u><u></u><u style="width:64%"></u></div>'; }
  function folhas(a, b, c) { papeis = [c || a, b || a, a]; $('#pasta').innerHTML = papeis.map(papel).join(''); }
  if ($('#docs')) $('#docs').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; $$('button', this).forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); var t = b.textContent.replace(/^Bônus: /, ''); if (papeis[2] === t) return; papeis = [papeis[1], papeis[2], t]; $('#pasta').innerHTML = papeis.map(papel).join(''); $('#pasta').lastChild.classList.add('vira'); });
  $('#lcupons').addEventListener('click', function (e) { var b = e.target.closest('[data-c]'); if (!b) return; var c = cup()[+b.dataset.c]; T.copia(c.codigo).then(function (ok) { if (!ok) return T.aviso('O código é ' + c.codigo); b.classList.add('ok'); b.innerHTML = T.ic('ok') + '<span>Copiado</span>'; setTimeout(function () { b.classList.remove('ok'); b.innerHTML = T.ic('copia') + '<span>' + esc(c.codigo) + '</span>'; }, 2200); }); });

  /* ---------- leitor ---------- */
  function abre(id) {
    var h = pub().find(function (x) { return x.id === id; }); if (!h) return; var l = $('#leitor'), f = T.url(h.foto);
    $('#lfoto').hidden = !f; if (f) $('#lfoto').src = f; $('#ltit').textContent = h.titulo; $('#ltexto').innerHTML = String(h.texto).split(/\n\s*\n/).map(function (p) { return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join('');
    $('#ltag').textContent = ''; $('#lzap').href = 'https://wa.me/?text=' + encodeURIComponent(h.titulo + '\n' + T.SITE + '#h-' + h.id); $('#lzap').textContent = 'Mandar para alguém';
    l.showModal(); $('.lcx').scrollTop = 0; $('#ltit').focus(); T.chega([$('#ltit')].concat($$('#ltexto p')), 150); if (!T.demo) history.replaceState(null, '', '#h-' + h.id);
  }
  $('#hist').addEventListener('click', function (e) { var b = e.target.closest('[data-h]'); if (b) abre(b.dataset.h); });
  $('#leitor').addEventListener('click', function (e) { if (e.target === this || e.target.closest('.fecha')) this.close(); });
  $('#leitor').addEventListener('close', function () { if (!T.demo) history.replaceState(null, '', location.pathname + location.search); });

  /* ---------- busca ---------- */
  var sem = function (t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
  function indice() {
    var a = [], vai = function (s) { return function () { $(s).scrollIntoView(); }; };
    a.push(['Agendar uma conversa', 'Nome, estado e período, e a mensagem sai pronta', vai('#agendar')], ['Quem é a Thayany', 'CRP ' + D.crp, function () { abAt.vai(1); $('#atendimento').scrollIntoView(); }, D.sobre], ['WhatsApp', D.whatsapp.replace(/^55(\d\d)(\d{4,5})(\d{4})$/, '($1) $2-$3'), function () { T.abre($('#fzap').href); }, 'telefone contato falar'], ['Instagram', '@' + D.instagram, function () { T.abre($('#fins').href); }, 'rede social']);
    pub().forEach(function (h) { a.push([h.titulo, 'História', function () { abre(h.id); }, h.resumo + ' ' + h.texto]); });
    (D.perguntas || []).forEach(function (q, i) { a.push([q.p, 'Dúvida', function () { abAt.vai(2); $$('#duvidas details')[i].open = true; $('#atendimento').scrollIntoView(); }, q.r]); });
    cup().forEach(function (c) { a.push([c.marca, 'Cupom: ' + c.beneficio, vai('#cupons'), c.codigo + ' desconto cupom']); });
    prods().forEach(function (x, i) { a.push([x.nome, 'Produto' + (x.categoria ? ': ' + x.categoria : ''), function () { abreProd(i); }, x.resumo + ' ' + x.descricao + ' ' + (x.itens || []).join(' ')]); (x.itens || []).forEach(function (t) { a.push([t, 'Em ' + x.nome, function () { abreProd(i); }]); }); });
    (D.mensagens || []).forEach(function (m, i) { a.push([m, 'Mensagem', function () { iMsg = i; mostraMsg(); abLer.vai(1); $('#ler').scrollIntoView(); }]); });
    return a;
  }
  var res = []; function procura() {
    var q = sem($('#bq').value.trim()), todos = indice();
    res = q ? todos.map(function (x) { var t = sem(x[0]); return { x: x, n: t.indexOf(q) === 0 ? 3 : t.indexOf(q) > 0 ? 2 : sem(x[1] + ' ' + (x[3] || '')).indexOf(q) >= 0 ? 1 : 0 }; }).filter(function (r) { return r.n; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 8).map(function (r) { return r.x; }) : todos.slice(0, 4);
    $('#achados').innerHTML = res.map(function (r, i) { var t = esc(r[0]), p = q ? sem(r[0]).indexOf(q) : -1; if (p >= 0) t = esc(r[0].slice(0, p)) + '<mark>' + esc(r[0].slice(p, p + q.length)) + '</mark>' + esc(r[0].slice(p + q.length)); return '<button data-r="' + i + '"><strong>' + t + '</strong><small>' + esc(r[1]) + '</small></button>'; }).join('') || '<p>Nada com "' + esc($('#bq').value) + '". Tente outra palavra ou pergunte pelo WhatsApp.</p>';
  }
  function abreBusca() { var r = $('#abrebusca').getBoundingClientRect(); $('#busca').style.setProperty('--x', Math.max(16, innerWidth - r.right) + 'px'); $('#bq').value = ''; procura(); $('#busca').showModal(); $('#bq').focus(); }
  $('#abrebusca').onclick = abreBusca; $('#bq').addEventListener('input', procura);
  $('#busca form').addEventListener('submit', function (e) { if (e.submitter && e.submitter !== $('#busca form button')) return; if (document.activeElement === $('#bq')) { e.preventDefault(); if (res[0]) { $('#busca').close(); res[0][2](); } } });
  $('#busca form button').addEventListener('click', function (e) { if (e.detail === 0 && document.activeElement === $('#bq')) return; e.preventDefault(); $('#busca').close(); });
  $('#busca').addEventListener('click', function (e) { if (e.target === this) this.close(); });
  $('#busca').addEventListener('keydown', function (e) { if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault(); var b = [$('#bq')].concat($$('#achados button')), i = b.indexOf(document.activeElement); b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length].focus(); });
  $('#achados').addEventListener('click', function (e) { var b = e.target.closest('[data-r]'); if (b) { $('#busca').close(); res[+b.dataset.r][2](); } });
  addEventListener('keydown', function (e) { if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !$('dialog[open]')) { e.preventDefault(); abreBusca(); } });

  /* ---------- coração líquido ---------- */
  var nota = 0, nivel = .2, alvo = .2, agito = 0, sobreOp = 'atendimento', enviando = false, feito = false, SOBRE = [['atendimento', 'Atendimento'], ['textos', 'Textos'], ['kit', 'Produtos'], ['site', 'Site']];
  var PAL = ['Arraste para cima', 'Não gostei', 'Pode melhorar', 'Foi bom', 'Gostei muito', 'Amei'];
  function poeNota(n) { n = Math.max(0, Math.min(5, n)); if (n !== nota) agito = 1; nota = n; alvo = n ? .12 + n / 5 * .88 : .2; $('#nota').value = n; $('#nota').setAttribute('aria-valuetext', n ? PAL[n] : 'Sem nota'); $('#cout').textContent = PAL[n]; $('#cora').style.setProperty('--n', n / 5); $('#cout').style.color = n >= 3 ? 'var(--terra)' : '#FFF6CF'; $('#cout').style.textShadow = n >= 3 ? '0 1px 0 rgba(255,255,255,.45)' : '0 2px 10px rgba(60,25,5,.7)'; botaoOp(); if (!raf && vis) raf = requestAnimationFrame(onda); }
  function botaoOp() { if (enviando) return; $('#bop').style.setProperty('--p', 0); T.rotulo($('#bop'), feito ? 'Chegou, obrigada' : nota ? 'Enviar minha opinião' : 'Encha o coração'); }
  var raf = 0, vis = false; function onda(t) {
    raf = 0; nivel += (alvo - nivel) * .07; agito *= .975; var y = 180 - nivel * 176, A = 2.8 + agito * 9, s = t / 1000;
    [['#o1', 1.9, 0], ['#o2', -1.5, 2]].forEach(function (o) { var d = 'M0 192'; for (var x = 0; x <= 200; x += 10) d += 'L' + x + ' ' + (y - (o[2] ? 4 : 0) + Math.sin(x / 28 + s * o[1] * 1.6 + o[2]) * A).toFixed(1); $(o[0]).setAttribute('d', d + 'L200 192Z'); });
    if (vis && (!T.calmo || Math.abs(alvo - nivel) > .004)) raf = requestAnimationFrame(onda);
  }
  new IntersectionObserver(function (e) { vis = e[0].isIntersecting; if (vis && !raf) raf = requestAnimationFrame(onda); }).observe($('#cora'));
  var mexe = function (e) { var r = $('#cora').getBoundingClientRect(); poeNota(Math.max(1, Math.ceil((1 - (e.clientY - r.top) / r.height * 1.04) * 5 + .12))); };
  $('#cora').addEventListener('pointerdown', function (e) { if (enviando) return; feito = false; this.classList.add('pega'); this.setPointerCapture(e.pointerId); $('#nota').focus({ preventScroll: true }); mexe(e); }); $('#cora').addEventListener('pointermove', function (e) { if (this.hasPointerCapture(e.pointerId)) mexe(e); });
  ['pointerup', 'pointercancel'].forEach(function (k) { $('#cora').addEventListener(k, function () { this.classList.remove('pega'); if (nota > 2) folhinhas(nota * 2); }); });
  function folhinhas(n) {
    if (T.calmo) return; for (var i = 0; i < n; i++) { var g = document.createElement('i'), a = i / n * 6.283 + Math.random(); g.className = 'gotinha'; g.style.cssText = '--dx:' + Math.cos(a) * (120 + Math.random() * 130) + 'px;--dy:' + (Math.sin(a) * 130 - 90) + 'px;--r:' + (Math.random() * 720 - 360) + 'deg;animation-delay:' + i * 14 + 'ms' + (i % 2 ? ';background:var(--areia)' : ''); $('#cora').appendChild(g); setTimeout(function (x) { x.remove(); }, 1900, g); }
  }
  $('#nota').addEventListener('input', function () { feito = false; poeNota(+this.value); });
  $('#abasOp .abas').innerHTML = SOBRE.map(function (s) { return '<button type="button" role="tab">' + s[1] + '</button>'; }).join(''); $('#abasOp .paineis').innerHTML = SOBRE.map(function () { return '<div style="height:1px"></div>'; }).join('');
  $('#fop').addEventListener('submit', function (e) {
    e.preventDefault(); if (enviando || feito) return; if (!nota) { $('#nota').focus(); agito = 1; return; }
    enviando = true; $('#eop').textContent = ''; var b = $('#bop'); b.style.setProperty('--p', .7); $('.enche', b).style.background = 'var(--linho)'; T.rotulo(b, 'Enviando');
    var corpo = { a: T.LOJA, nota: nota, sobre: sobreOp, texto: $('#otexto').value, nome: $('#onome').value, site: $('#osite').value };
    var vai = T.demo ? new Promise(function (r) { setTimeout(function () { var l = T.le('thayany-demo-op') || []; l.unshift({ id: String(Date.now()), em: new Date().toISOString(), nota: corpo.nota, sobre: corpo.sobre, texto: corpo.texto, nome: corpo.nome }); T.grava('thayany-demo-op', l); r(); }, 800); }) : fetch(T.API + '/opiniao/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.erro); }); });
    vai.then(function () { b.style.setProperty('--p', 1); feito = true; agito = 1.6; folhinhas(26); $('#otexto').value = ''; $('#onome').value = ''; }, function (x) { $('#eop').textContent = x && x.message && !/fetch|JSON/i.test(x.message) ? x.message : 'Não foi enviada. Confira a internet e toque de novo.'; }).then(function () { enviando = false; setTimeout(botaoOp, feito ? 350 : 0); });
  });

  /* ---------- abas, menu e botão esperto ---------- */
  var abAt = T.abas($('#abasAtende')), abLer = T.abas($('#abasLer')); T.abas($('#abasOp'), function (i) { sobreOp = SOBRE[i][0]; });
  var gn = document.createElement('span'), nav = $('.nav'); gn.className = 'gota'; gn.style.transition = 'transform .45s var(--calma),width .45s var(--calma),opacity .3s'; gn.style.opacity = 0; nav.prepend(gn);
  var passo = { '': null, atendimento: ['Agendar uma conversa', '#agendar'], agendar: null, ler: ['Agendar uma conversa', '#agendar'], cupons: ['Agendar uma conversa', '#agendar'], produtos: null, depoimentos: null, opiniao: null }, atual = null;
  function rola() {
    document.documentElement.classList.toggle('rolou', scrollY > 30); var id = ''; $$('section.s:not([hidden])').forEach(function (s) { if (s.getBoundingClientRect().top < innerHeight * .45) id = s.id; });
    if (id === atual) return; atual = id; var l = id && $('.nav a[href="#' + id + '"]:not([hidden])'); $$('.nav a').forEach(function (a) { a.classList.toggle('aqui', a === l); });
    gn.style.opacity = l ? 1 : 0; if (l) { gn.style.transform = 'translateX(' + l.offsetLeft + 'px)'; gn.style.width = l.offsetWidth + 'px'; }
    var p = passo[id], b = $('#esperto'); b.classList.toggle('vis', !!p && innerWidth < 1161); b.tabIndex = p ? 0 : -1; if (p) { T.rotulo(b, p[0]); b.href = p[1]; }
  }
  addEventListener('scroll', rola, { passive: true });
  /* a barra de cima some na medida em que a pessoa desce e volta na medida em que sobe */
  (function () {
    var b = $('.topo'), y0 = scrollY, some = 0, para = 0;
    function poe(v) { some = v; b.style.setProperty('--some', v.toFixed(3)); b.classList.toggle('sumiu', v > .6); }
    function assenta(v) { b.classList.add('assenta'); poe(v); }
    addEventListener('scroll', function () {
      var y = Math.max(0, Math.min(scrollY, document.documentElement.scrollHeight - innerHeight)), d = y - y0; y0 = y; if (!d) return;
      clearTimeout(para); b.classList.remove('assenta');
      poe(b.matches(':has(:focus-visible)') ? 0 : y < 40 ? 0 : Math.max(0, Math.min(1, some + d / (d > 0 ? 260 : 140))));
      para = setTimeout(function () { if (some > 0 && some < 1) assenta(some > .5 ? 1 : 0); }, 220);
    }, { passive: true });
    b.addEventListener('focusin', function () { if (b.matches(':has(:focus-visible)')) assenta(0); });
  })();
  function mede() { var w = innerWidth, e = w > 1100 ? Math.min(1.08, Math.max(.86, innerHeight / 880)) : w > 640 ? .86 : Math.max(.6, Math.min(.7, w / 580)); $('#palco').style.setProperty('--e', e); $('#atendimento').style.setProperty('--pe', e); atual = null; rola(); }
  addEventListener('resize', mede); mede(); desenha(); poeNota(0); document.fonts && document.fonts.ready.then(mede);

  /* ---------- a planta em 3D: abre o site e voa para o topo; depois sobram só folhas soltas na capa ---------- */
  var E = $('#entrada'), html = document.documentElement, cv = $('#planta'), vista = false; try { vista = sessionStorage.getItem('thayany-entrada'); } catch (e) {}
  var abre3d = !T.calmo && !vista && !/[?&]still/.test(location.search) && !location.hash, saiu = !abre3d, nm = $('.nome', E), P3 = null;
  if (abre3d) {
    scrollTo(0, 0); var rc = cv.getBoundingClientRect(), k = Math.min(1.25, innerWidth * 1.5 / rc.width, innerHeight * .74 / rc.height);
    cv.style.setProperty('--ex', innerWidth / 2 - rc.left - rc.width / 2 + 'px'); cv.style.setProperty('--ey', innerHeight * .4 - rc.top - rc.height / 2 + 'px'); cv.style.setProperty('--ek', k);
    E.hidden = false; html.classList.add('entrando'); nm.innerHTML = Array.from('Thayany Costa').map(function (c, i) { return '<b style="--n:' + i + '">' + (c === ' ' ? '&nbsp;' : c) + '</b>'; }).join('');
  }
  function sai() {
    if (saiu) return; saiu = true; try { sessionStorage.setItem('thayany-entrada', 1); } catch (e) {} E.classList.add('sai', 'anda'); var rp = cv.getBoundingClientRect(), t0 = $('.marca svg').getBoundingClientRect(), kb = +cv.style.getPropertyValue('--ek') || 1, cx = rp.left + rp.width / 2 - parseFloat(cv.style.getPropertyValue('--ex')), cy = rp.top + rp.height / 2 - parseFloat(cv.style.getPropertyValue('--ey')); cv.style.setProperty('--hx', t0.left + t0.width / 2 - cx + 'px'); cv.style.setProperty('--hy', t0.top + t0.height / 2 - cy + 'px'); cv.style.setProperty('--hk', t0.height / (rp.height / kb * .83)); html.classList.add('indo', 'chegou'); html.classList.remove('entrando'); $('.marca').style.opacity = 0;
    var x = nm.getBoundingClientRect(), y = $('.mn').getBoundingClientRect(), k = y.height / x.height; nm.style.transform = 'translate(' + (y.left - x.left) + 'px,' + (y.top - x.top) + 'px) scale(' + k + ')';
    setTimeout(function () { $('.marca').style.opacity = ''; E.remove(); if (P3) P3.soFolhas(); html.classList.remove('indo'); }, 800); setTimeout(function () { html.classList.remove('chegou'); html.classList.add('parou'); }, 2600);
  }
  if (abre3d) { E.addEventListener('pointerdown', sai); addEventListener('keydown', sai, { once: true }); }
  var lim = setTimeout(sai, 4500);
  import(new URL('planta3d.js', document.baseURI).href).then(function (m) {
    P3 = m.planta(cv, { longe: 9.4, folhas: innerWidth < 640 ? 9 : 16 }); clearTimeout(lim); E.classList.add('anda'); if (saiu) P3.soFolhas();
    if (T.calmo) { P3.quadro(3); P3.quadro(9); addEventListener('resize', function () { P3.quadro(9); }); } else P3.vive(function (t) { if (t > 2.7) sai(); });
  }).catch(sai);
  var abreHash = function () { var m = /^#h-([\w-]+)$/.exec(location.hash); if (m) abre(m[1]); };
  T.dados().then(function (d) { if (d && !d.produtos && window.SEED.produtos) ['produtos', 'depoimentos', 'sobreCurto', 'sobrePsicoterapia'].forEach(function (k) { d[k] = window.SEED[k]; }); if (d && d.tipo === 'psi' && JSON.stringify(d) !== JSON.stringify(D)) { D = d; desenha(); atual = null; rola(); } abreHash(); });
})();
