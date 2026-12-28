(function () {
  var T = TH, $ = T.$, $$ = T.$$, esc = T.esc, D = T.ultima() || window.SEED, W = innerWidth, H = innerHeight, html = document.documentElement;
  $$('[data-simbolo]').forEach(function (x) { x.innerHTML = T.simbolo(x.dataset.simbolo); });
  $('#abrebusca').innerHTML = T.ic('lupa'); $('#bx').innerHTML = $('.fecha').innerHTML = T.ic('x'); $('#cred').innerHTML = T.credito();
  var wa = function (t) { return T.wa(D, t); }, prende = function (x) { return Math.max(0, Math.min(1, x)); }, sua = function (x) { x = prende(x); return x * x * (3 - 2 * x); };

  /* ---------- fuso de cada estado ---------- */
  var UF = { AC: ['do Acre', 'Rio_Branco'], AL: ['de Alagoas', 'Maceio'], AP: ['do Amapá', 'Belem'], AM: ['do Amazonas', 'Manaus'], BA: ['da Bahia', 'Bahia'], CE: ['do Ceará', 'Fortaleza'], DF: ['do Distrito Federal', 'Sao_Paulo'], ES: ['do Espírito Santo', 'Sao_Paulo'], GO: ['de Goiás', 'Sao_Paulo'], MA: ['do Maranhão', 'Fortaleza'], MT: ['de Mato Grosso', 'Cuiaba'], MS: ['de Mato Grosso do Sul', 'Campo_Grande'], MG: ['de Minas Gerais', 'Sao_Paulo'], PA: ['do Pará', 'Belem'], PB: ['da Paraíba', 'Fortaleza'], PR: ['do Paraná', 'Sao_Paulo'], PE: ['de Pernambuco', 'Recife'], PI: ['do Piauí', 'Fortaleza'], RJ: ['do Rio de Janeiro', 'Sao_Paulo'], RN: ['do Rio Grande do Norte', 'Fortaleza'], RS: ['do Rio Grande do Sul', 'Sao_Paulo'], RO: ['de Rondônia', 'Porto_Velho'], RR: ['de Roraima', 'Boa_Vista'], SC: ['de Santa Catarina', 'Sao_Paulo'], SP: ['de São Paulo', 'Sao_Paulo'], SE: ['de Sergipe', 'Maceio'], TO: ['do Tocantins', 'Araguaina'] };
  function hora(z) { var p = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/' + z, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()).split(':'); return [+p[0], +p[1]]; }
  function dif(uf) { var a = hora(UF[uf][1]), b = hora('Sao_Paulo'), d = a[0] - b[0]; return d > 12 ? d - 24 : d < -12 ? d + 24 : d; }
  function ponteiros(s, h) { $('.hh', s).style.transform = 'rotate(' + (h[0] % 12 * 30 + h[1] / 2) + 'deg)'; $('.mm', s).style.transform = 'rotate(' + h[1] * 6 + 'deg)'; }
  var dois = function (n) { return (n < 10 ? '0' : '') + n; }, fala = function (h) { return dois(h[0]) + 'h' + dois(h[1]); };
  $('#auf').innerHTML = '<option value="" disabled selected>de qual estado?</option>' + Object.keys(UF).map(function (k) { return '<option value="' + k + '">' + UF[k][0] + '</option>'; }).join('');
  function fuso() {
    var uf = $('#auf').value, pres = $('#amod').value === 'presencial', d = uf && !pres ? dif(uf) : 0, n = Math.abs(d), t = pres ? 'O consultório fica na Madalena, em Recife. O endereço completo vai pelo WhatsApp.' : (D.agendar && D.agendar.video || window.SEED.agendar.video);
    if (d) t = 'Seu relógio está ' + n + (n > 1 ? ' horas ' : ' hora ') + (d < 0 ? 'atrás' : 'à frente') + ' de Brasília. Já vai escrito na mensagem, para a gente marcar no seu horário.';
    if ($('#fuso').textContent !== t) $('#fuso').textContent = t;
  }
  function agenda(tocou) {
    var n = $('#anome').value.trim(), u = $('#auf').value, p = $('#aper').value, f = (n ? 1 : 0) + (u ? 1 : 0) + (p ? 1 : 0), b = $('#bagenda');
    b.style.setProperty('--p', f / 3); T.rotulo(b, !n ? 'Escreva seu nome' : !u ? 'Escolha seu estado' : !p ? 'Escolha o período' : T.ic('zap') + 'Abrir no WhatsApp');
    return !n ? $('#anome') : !u ? $('#auf') : !p ? $('#aper') : null;
  }
  $('#fagenda').addEventListener('input', function () { agenda(); fuso(); marcaPer(); });
  $('#fagenda').addEventListener('submit', function (e) {
    e.preventDefault(); var falta = agenda(); if (falta) { falta.focus(); return; }
    var u = $('#auf').value, pres = $('#amod').value === 'presencial', d = pres ? 0 : dif(u), n = Math.abs(d);
    T.abre(wa('Oi, Thayany! Meu nome é ' + $('#anome').value.trim() + ', falo ' + UF[u][0] + ' e quero marcar uma conversa ' + (pres ? 'presencial, no consultório da Madalena' : 'por vídeo') + '. Prefiro ' + $('#adia').value + ', ' + $('#aper').value + (d ? ' no meu horário (aqui são ' + n + (n > 1 ? ' horas' : ' hora') + (d < 0 ? ' a menos' : ' a mais') + ' que em Brasília)' : '') + '. Quais horários você tem?'));
  });
  setInterval(fuso, 60000);
  var hs = hora('Sao_Paulo')[0]; $('#sauda').textContent = hs < 5 || hs >= 18 ? 'Boa noite' : hs < 12 ? 'Bom dia' : 'Boa tarde';
  $('#fagenda').addEventListener('change', function (e) { var c = e.target; c.classList.remove('pulou'); void c.offsetWidth; c.classList.add('pulou'); });
  /* o nome escrito na capa e o período tocado no dia já entram na frase */
  $('#fcapa').addEventListener('submit', function (e) { e.preventDefault(); $('#anome').value = $('#cnome').value.trim(); agenda(); vai('#agendar'); });
  $('#mpt').addEventListener('click', function (e) { var i = $$('#mpt button').indexOf(e.target); if (i >= 0) scrollTo({ top: P.mente.t + (i + .35) / 4 * (P.mente.h - H) + 2, behavior: 'smooth' }); });
  function marcaPer() { var v = $('#aper').value; $$('#per button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.per === v); }); }
  $('#per').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; $('#aper').value = b.dataset.per; marcaPer(); agenda(); T.aviso('Anotado: ' + b.dataset.per); vai('#agendar'); });
  function vai(s) { var e = $(s); e && scrollTo({ top: s === '#inicio' ? 0 : e.getBoundingClientRect().top + scrollY - (s === '#servicos' || s === '#mente' || s === '#dia' ? 0 : W > 900 ? 10 : -10), behavior: T.calmo ? 'auto' : 'smooth' }); }
  document.addEventListener('click', function (e) { var a = e.target.closest('a[href^="#"]'); if (!a) return; e.preventDefault(); vai(a.getAttribute('href')); });

  /* cupom da Vitrinezap: o botão copia o código e abre os preços já com o desconto */
  function rotCupom(c) { return T.ic(vz(c) ? 'ticket' : 'copia') + '<span>' + esc(c.codigo) + '</span>' + (vz(c) ? '<small>Ver preços com desconto</small>' : ''); }
  function vz(c) { return !T.link(c.link) && /vitrine\s*zap/i.test(c.marca) ? 'https://vitrinezaphub.com.br/?cupom=' + (/^PSITHAY(ANY)?10$/i.test(c.codigo) ? c.codigo.toUpperCase() : 'PSITHAY10') + '#planos' : ''; }
  function benef(c) { return /^\d{1,2}%?$/.test(c.beneficio) ? parseInt(c.beneficio, 10) + '% ' + (vz(c) ? 'na mensalidade do seu site' : 'de desconto') : c.beneficio; }
  function servs() { return (D.servicos || []).filter(function (x) { return x.ativo !== false && x.nome; }); }
  function prods() { return (D.produtos || []).filter(function (x) { return x.ativo !== false && x.nome; }); }
  function preco(x) { return x.preco ? '<p class="preco">' + (x.precoAntes ? '<s>' + esc(T.reais(x.precoAntes)) + '</s> ' : '') + '<b>' + esc(T.reais(x.preco)) + '</b></p>' : ''; }

  /* ---------- conteúdo ---------- */
  var iMsg = 0, pub = function () { return (D.historias || []).filter(function (h) { return h.publicada !== false && h.titulo; }); }, cup = function () { return (D.cupons || []).filter(T.valeCupom); };
  function mostraMsg() { var m = D.mensagens || [], b = $('#msg'); $('.msg').hidden = !m.length; if (!m.length) return; iMsg = (iMsg + m.length) % m.length; b.innerHTML = '<span>' + esc(m[iMsg]) + '</span>'; T.chega([b], 0); $('#mandar').href = 'https://wa.me/?text=' + encodeURIComponent(m[iMsg] + '\n\nMensagem da psicóloga Thayany Costa: ' + T.SITE); }
  $('#outra').onclick = function () { iMsg++; mostraMsg(); };
  /* cada produto ganha um objeto em arame, pelo nome */
  function objeto(x, i) { var n = sem(x.nome + ' ' + x.categoria); return /retro|revis|ciclo/.test(n) ? 'volta' : /alta|encerr/.test(n) ? 'porta' : /planner|agenda|calend/.test(n) ? 'planner' : /document|contrato|psis/.test(n) ? 'folhas' : /livro|guia|texto/.test(n) ? 'livro' : ['folha', 'sol', 'balao', 'livro'][i % 4]; }
  /* a frase leva as quatro primeiras fotos da aba Fotos do painel */
  var FOCO = { sol: '46% 14%', lendo: '70% 30%', estante: '20% 45%', quadros: '26% 60%' };
  function frasona() { var r = (D.roda || []).filter(function (x) { return T.url(x.foto); }), pf = ['sol', 'lendo', 'estante', 'quadros'].map(function (n) { return r.find(function (x) { return x.foto === 'fotos/' + n + '.webp'; }); }), l = pf.every(Boolean) ? pf : r, i = 0; $('#frasona').innerHTML = ['Um espaço', 'de escuta, de acolhimento', 'e de respeito', 'à singularidade', 'de cada pessoa.'].map(function (f) { var x = f === 'de cada pessoa.' ? null : l[i++], n = x && (/fotos\/(\w+)\./.exec(x.foto) || [])[1]; return f.split(' ').map(function (p) { return '<span>' + p + '</span>'; }).join(' ') + (x ? ' <img src="' + esc(T.url(x.foto)) + '" alt="" style="object-position:' + (FOCO[n] || '50% 30%') + '">' : ''); }).join(' '); }
  $('#nums').innerHTML = [[5, '+', 'estados com pacientes atendidos'], [2, '', 'jeitos de atender: por vídeo e no consultório'], [3, '', 'públicos: crianças, adolescentes e jovens adultos']].map(function (x) { var c = ''; for (var i = 0; i <= x[0]; i++) c += '<i>' + i + '</i>'; return '<div><dt aria-label="' + x[0] + x[1] + '"><span aria-hidden="true" data-n="' + x[0] + '">' + c + '</span>' + (x[1] ? '<i aria-hidden="true">+</i>' : '') + '</dt><dd>' + x[2] + '</dd></div>'; }).join('');
  $$('.sb').forEach(function (h) { h.innerHTML = h.innerHTML.split(/<br>/).map(function (l, i) { return '<span class="ln" style="--i:' + i + '"><span>' + l + '</span></span>'; }).join(' '); new IntersectionObserver(function (es, o) { if (es[0].isIntersecting) { h.classList.add('la'); o.disconnect(); } }, { rootMargin: '0px 0px -12% 0px' }).observe(h); });
  var minis = [];
  function desenha() {
    var ag = D.agendar || window.SEED.agendar; $$('[data-ag]').forEach(function (e) { var k = e.dataset.ag, v = ag[k] || (k === 'nota' ? '' : window.SEED.agendar[k]); e.textContent = v; e.hidden = !v; });
    ['titulo1', 'titulo2', 'sub', 'crp'].forEach(function (k) { $$('[data-t=' + k + ']').forEach(function (e) { e.textContent = D[k] || window.SEED[k] || ''; }); });
    frasona(); $('#agendar').dataset.tam = ag.tamanho || 'p';
    var f = T.url(D.foto); if (f && $('#pessoa').getAttribute('src') !== f) $('#pessoa').src = f;
    [['#farco', D.fotoArco, 'fotos/trabalho.webp'], ['#fsobre', D.fotoSobre, 'fotos/sol.webp']].forEach(function (x) { var u = T.url(x[1]) || x[2], e = $(x[0]); if (e.getAttribute('src') !== u) e.src = u; });
    $('#tsobre').innerHTML = String(D.sobre || '').split(/\n+/).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('');
    $('#fatos').innerHTML = [['Formação', D.formacao], ['Abordagem', D.abordagem], ['Quem eu atendo', D.publico], ['Duração da sessão', D.duracao], ['Horários', D.horarios], ['Consultório', D.endereco]].filter(function (x) { return x[1]; }).map(function (x) { return '<div><dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd></div>'; }).join('');
    $('#perg').innerHTML = (D.perguntas || []).map(function (q) { return '<details name="d"><summary>' + esc(q.p) + T.ic('mais') + '</summary><p>' + esc(q.r) + '</p></details>'; }).join('');
    $('#hist').innerHTML = pub().map(function (h) { return '<button type="button" data-tomba data-h="' + esc(h.id) + '">' + (T.url(h.foto) ? '<img src="' + esc(T.url(h.foto)) + '" alt="" loading="lazy">' : '') + '<h3>' + esc(h.titulo) + '</h3><p>' + esc(h.resumo) + '</p></button>'; }).join('') || '<p>Os primeiros textos chegam em breve.</p>';
    var sv = servs(), pr = prods();
    $('#trilho').innerHTML = sv.map(function (x) { var f = T.url(x.foto); return '<article class="jt"><span class="im">' + (f ? '<img src="' + esc(f) + '" alt="" style="object-position:50% 22%">' : '<canvas class="mini" data-o="balao"></canvas>') + '</span><small>' + esc(x.etiqueta || 'Atendimento') + '</small><h3>' + esc(x.nome) + '</h3><p>' + esc(x.texto) + '</p><a class="lk" href="' + esc(wa('Oi, Thayany! Vim pelo site e quero saber sobre: ' + x.nome + '.')) + '" target="_blank" rel="noopener">Quero ser paciente</a></article>'; }).join('') +
      pr.map(function (x, i) { var f = T.url(x.foto); return '<article class="jt"><button type="button" class="im" data-p="' + i + '" aria-label="Ver detalhes de ' + esc(x.nome) + '">' + (f ? '<img src="' + esc(f) + '" alt="">' : '<canvas class="mini" data-o="' + objeto(x, i) + '"></canvas>') + '</button><small>' + esc(x.categoria || 'Material') + '</small><h3>' + esc(x.nome) + '</h3><p>' + esc(x.resumo) + '</p><button type="button" class="lk" data-p="' + i + '">' + esc(x.preco ? T.reais(x.preco) + ', ver detalhes' : 'Ver detalhes') + '</button></article>'; }).join('');
    minis = $$('#trilho .mini'); $('#servicos').hidden = !sv.length && !pr.length;
    var c = cup(); $('#cupons').hidden = !c.length; $('#lcupons').innerHTML = c.map(function (x, i) { return '<div><h3>' + esc(x.marca) + '</h3><p>' + esc(benef(x)) + '</p>' + (x.codigo ? '<button class="bt" data-c="' + i + '">' + esc(x.codigo) + '</button>' : '') + (T.link(x.link) ? ' <a class="lk" href="' + esc(x.link) + '" target="_blank" rel="noopener sponsored">Abrir a loja</a>' : '') + '</div>'; }).join('');
    var o = D.depoimentos || {}, l = (o.lista || []).filter(function (x) { return x.ativo !== false && x.nome && x.texto; }); $('#depoimentos').hidden = o.ativo === false || !l.length; $('#dtit').textContent = o.titulo || ''; $('#dsub').textContent = o.sub || ''; $('#deps').innerHTML = l.map(function (x) { return '<figure><blockquote>' + esc(x.texto) + '</blockquote><figcaption><b>' + esc(x.nome) + '</b>' + (x.produto ? ', sobre ' + esc(x.produto) : '') + '</figcaption></figure>'; }).join('');
    $('#fzap').href = wa('Oi, Thayany! Vim pelo seu site.'); $('#fzap').innerHTML = T.ic('zap') + 'WhatsApp'; $('#fins').href = 'https://www.instagram.com/' + encodeURIComponent(D.instagram) + '/'; $('#fins').innerHTML = T.ic('insta') + '@' + esc(D.instagram);
    mostraMsg(); agenda(); fuso(); mede();
  }
  $('#lcupons').addEventListener('click', function (e) { var b = e.target.closest('[data-c]'); if (!b) return; var c = cup()[+b.dataset.c], ir = vz(c); if (ir) T.abre(ir); T.copia(c.codigo).then(function (ok) { T.aviso(ok ? 'Código copiado' : 'O código é ' + c.codigo); }); });
  var venda = null; // material que vende pelo checkout (hoje, o Planner); sem ele ligado, vale o link de venda ou o WhatsApp
  function abreProd(i) {
    var x = prods()[i]; if (!x) return; var l = $('#leitor'), f = T.url(x.foto), lk = T.link(x.link), lista = function (t, a) { return (a || []).length ? '<h3>' + t + '</h3><ul>' + a.map(function (y) { return '<li>' + esc(y) + '</li>'; }).join('') + '</ul>' : ''; };
    $('#lfoto').hidden = !f; if (f) $('#lfoto').src = f; $('#ltag').textContent = x.categoria || ''; $('#ltit').textContent = x.nome;
    $('#ltexto').innerHTML = String(x.descricao || x.resumo || '').split(/\n\s*\n/).map(function (p) { return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join('') + lista('O que vem', x.itens) + lista('Bônus', x.bonus) + preco(x);
    $('#lzap').href = lk || wa('Oi, Thayany! Vi no site "' + x.nome + '" e quero saber mais.'); $('#lzap').innerHTML = (lk ? '' : T.ic('zap')) + esc(x.botao || 'Quero este'); var pg = !!(venda && venda.ligado && venda.produto === x.id); $('#fcompra').hidden = !pg; $('#lzap').hidden = pg; $('#perro').textContent = ''; l.showModal(); l.scrollTop = 0; $('#ltit').focus();
  }
  $('#fcompra').addEventListener('submit', function (e) {
    e.preventDefault(); var b = $('#fcompra button'), n = $('#pnome').value.trim(), m = $('#pemail').value.trim(), er = $('#perro'), ruim = !n ? ['#pnome', 'Escreva o seu nome.'] : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m) ? ['#pemail', 'Confira o e-mail. É nele que o material chega.'] : null;
    er.textContent = ''; if (ruim) { er.textContent = ruim[1]; $(ruim[0]).focus(); return; }
    b.disabled = true; b.textContent = 'Abrindo o pagamento';
    fetch(T.API + '/assinar/?rota=compra', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ a: T.LOJA, id: venda.produto, nome: n, email: m }) }).then(function (r) { return r.json(); }).then(function (j) { if (!/^https:\/\//.test(j.url || '')) throw new Error(j.erro || ''); location.href = j.url; }).catch(function (x) { er.textContent = x.name === 'Error' && x.message || 'O pagamento não abriu agora. Tente de novo.'; b.disabled = false; b.textContent = 'Ir para o pagamento'; });
  });
  addEventListener('pageshow', function () { var b = $('#fcompra button'); b.disabled = false; b.textContent = 'Ir para o pagamento'; });
  $('#trilho').addEventListener('click', function (e) { var b = e.target.closest('[data-p]'); if (b) abreProd(+b.dataset.p); });
  function abreId(id) { var i = prods().findIndex(function (x) { return x.id === id; }); if (i >= 0) abreProd(i); }
  function abre(id) {
    var h = pub().find(function (x) { return x.id === id; }); if (!h) return; var l = $('#leitor'), f = T.url(h.foto);
    $('#fcompra').hidden = true; $('#lzap').hidden = false; $('#lfoto').hidden = !f; if (f) $('#lfoto').src = f; $('#ltag').textContent = ''; $('#ltit').textContent = h.titulo; $('#ltexto').innerHTML = String(h.texto).split(/\n\s*\n/).map(function (p) { return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join('');
    $('#lzap').href = 'https://wa.me/?text=' + encodeURIComponent(h.titulo + '\n' + T.SITE + '#h-' + h.id); $('#lzap').textContent = 'Mandar para alguém'; l.showModal(); l.scrollTop = 0; $('#ltit').focus(); if (!T.demo) history.replaceState(null, '', '#h-' + h.id);
  }
  $('#hist').addEventListener('click', function (e) { var b = e.target.closest('[data-h]'); if (b) abre(b.dataset.h); });
  $('#leitor').addEventListener('click', function (e) { if (e.target === this || e.target.closest('.fecha')) this.close(); });
  $('#leitor').addEventListener('close', function () { if (!T.demo) history.replaceState(null, '', location.pathname + location.search); });

  /* ---------- busca ---------- */
  var sem = function (t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
  function indice() {
    var a = [], v = function (s) { return function () { vai(s); }; };
    a.push(['Agendar uma conversa', 'Nome, estado e período, e a mensagem sai pronta', v('#agendar')], ['Quem é a Thayany', 'CRP ' + D.crp, v('#sobre'), D.sobre], ['WhatsApp', D.whatsapp.replace(/^55(\d\d)(\d{4,5})(\d{4})$/, '($1) $2-$3'), function () { T.abre($('#fzap').href); }, 'telefone contato falar'], ['Instagram', '@' + D.instagram, function () { T.abre($('#fins').href); }, 'rede social']);
    pub().forEach(function (h) { a.push([h.titulo, 'História', function () { abre(h.id); }, h.resumo + ' ' + h.texto]); });
    (D.perguntas || []).forEach(function (q, i) { a.push([q.p, 'Dúvida', function () { $$('#perg details')[i].open = true; vai('#duvidas'); }, q.r]); });
    cup().forEach(function (c) { a.push([c.marca, 'Cupom: ' + benef(c), v('#cupons'), c.codigo + ' desconto cupom']); });
    servs().forEach(function (x) { a.push([x.nome, 'Atendimento', v('#servicos'), x.texto + ' ' + x.etiqueta + ' tcc terapia']); });
    prods().forEach(function (x, i) { a.push([x.nome, 'Material' + (x.categoria ? ': ' + x.categoria : ''), function () { abreProd(i); }, x.resumo + ' ' + x.descricao + ' ' + (x.itens || []).join(' ')]); (x.itens || []).forEach(function (t) { a.push([t, 'Em ' + x.nome, function () { abreProd(i); }]); }); });
    return a;
  }
  var res = []; function procura() {
    var q = sem($('#bq').value.trim()), todos = indice();
    res = q ? todos.map(function (x) { var t = sem(x[0]); return { x: x, n: t.indexOf(q) === 0 ? 3 : t.indexOf(q) > 0 ? 2 : sem(x[1] + ' ' + (x[3] || '')).indexOf(q) >= 0 ? 1 : 0 }; }).filter(function (r) { return r.n; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 8).map(function (r) { return r.x; }) : todos.slice(0, 4);
    $('#achados').innerHTML = res.map(function (r, i) { var t = esc(r[0]), p = q ? sem(r[0]).indexOf(q) : -1; if (p >= 0) t = esc(r[0].slice(0, p)) + '<mark>' + esc(r[0].slice(p, p + q.length)) + '</mark>' + esc(r[0].slice(p + q.length)); return '<button data-r="' + i + '"><strong>' + t + '</strong><small>' + esc(r[1]) + '</small></button>'; }).join('') || '<p>Nada com "' + esc($('#bq').value) + '". Tente outra palavra ou pergunte pelo WhatsApp.</p>';
  }
  function abreBusca() { $('#bq').value = ''; procura(); $('#busca').showModal(); $('#bq').focus(); }
  $('#abrebusca').onclick = abreBusca; $('#bq').addEventListener('input', procura); $('#bx').onclick = function () { $('#busca').close(); };
  $('#busca form').addEventListener('submit', function (e) { e.preventDefault(); if (res[0]) { $('#busca').close(); res[0][2](); } });
  $('#busca').addEventListener('click', function (e) { if (e.target === this) this.close(); });
  $('#achados').addEventListener('click', function (e) { var b = e.target.closest('[data-r]'); if (b) { $('#busca').close(); res[+b.dataset.r][2](); } });

  /* ---------- barra ---------- */
  var marcaB = T.barra($('#barra'), [['inicio', 'Início', 'casa', '#inicio'], ['sobre', 'Sobre', 'gente', '#sobre'], ['mente', 'Terapia', 'cora', '#mente'], ['ler', 'Ler', 'livro', '#ler'], ['agendar', 'Agendar', '', '#agendar', 1]]), atual = '';
  function ondeEsta(y) { var id = 'inicio', m = y + H * .45; ['sobre', 'mente', 'servicos', 'dia', 'agendar', 'ler', 'duvidas'].forEach(function (k) { if (P[k] && m >= P[k].t) id = k; }); if (id === 'dia') id = 'agendar'; if (id === atual) return; atual = id; marcaB(id === 'duvidas' ? 'ler' : id === 'servicos' ? 'mente' : id); $$('.topo nav a').forEach(function (a) { if (a.getAttribute('href') === '#' + id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }); }

  /* ---------- medidas e caminho dos objetos ---------- */
  var P = {}, K = [], cards = [], tombam = [], frs = [], fMax = 0, mob = false, corre = 0;
  function mede() {
    W = innerWidth; H = innerHeight; mob = W < 700 || W / H < .9; html.classList.toggle('parado', T.calmo);
    var tr = $('#trilho'), y = scrollY, cx = $('.ctx'); /* no celular a foto ocupa o que sobra abaixo do formulário */
    pe.style.height = mob ? Math.max(230, $('.cw-p .cartao').clientHeight - cx.offsetTop - cx.offsetHeight - 14) + 'px' : ''; corre = Math.max(0, tr.scrollWidth - W); if (!T.calmo) $('#servicos').style.height = Math.round(corre * (mob ? 1.25 : 1) + H * 1.2) + 'px';
    ['inicio', 'dito', 'arco', 'sobre', 'mente', 'servicos', 'dia', 'agendar', 'ler', 'duvidas', 'fim'].forEach(function (k) { var r = $('#' + k).getBoundingClientRect(); P[k] = { t: r.top + y, h: r.height }; });
    cards = $$('.jt').map(function (c) { return { e: c, x: c.offsetLeft + c.offsetWidth / 2, w: c.offsetWidth, m: $('.mini', c) }; });
    tombam = $$('[data-tomba]').map(function (e) { e.style.transform = ''; var r = e.getBoundingClientRect(); return { e: e, t: r.top + y, h: r.height, x: (r.left + r.width / 2) / W - .5 }; });
    frs = $$('#frasona>*').map(function (e) { return { e: e, t: e.getBoundingClientRect().top + y, l: e.getBoundingClientRect().left }; }); fMax = $('#nums').getBoundingClientRect().top + y;
    var pv = function (el) { var r = $(el).getBoundingClientRect(); return r.top + y + r.height / 2; }, u = Math.min(W, H), d = P.dito.t, a = P.arco, ag = P.agendar.t, le = P.ler, fi = P.fim, hs = pv('#ler h2'), ms = pv('.msg blockquote'), so = pv('#sobre h2');
    /* cada objeto: lista de pontos [rolagem, x, y na tela, tamanho, rx, ry, rz, p] */
    K = mob ? [
      ['folha', [0, W * .12, H * .70, u * .24, .3, -.5, -.5], [H * .9, W * .02, -H * .05, u * .24, 1.2, 1.4, .8]],
      ['folha', [0, W * .89, H * .66, u * .20, -.2, .6, .6], [H * .9, W * 1.0, H * .02, u * .2, 1.4, -1.6, -.5]],
      ['folha', [H * .35, W * .9, -H * .12, u * .22, .4, 0, .4], [H * 1.15, W * .86, H * .13, u * .22, 1.1, 2.4, 1.3], [H * 1.7, W * 1.15, H * .2, u * .2, 1.8, 4, 2]],
      ['logo', [a.t - H * 1.25, W / 2, H * 1.25 - H * .19, H * .34, .3, -1.3, 0, 0], [a.t - H * .62, W / 2, H * .62 - H * .19, H * .34, .05, .1, 0, 1], [a.t, W / 2, -H * .19, H * .34, -.1, 1.1, 0, 1]],
      ['folha', [a.t + H * .4, -W * .2, H * .88, u * .34, .4, -1, -1], [a.t + H * 1.3, W * .2, H * .74, u * .34, 1.2, 1, .4], [a.t + H * 1.75, -W * .3, H * .6, u * .3, 2, 2, 1]],
      ['balao', [so - H, W * .84, H - 95, u * .24, .2, -1.4, 0, 0], [so - H * .55, W * .84, H * .55 - 95, u * .24, .05, -.4, .05, 1], [so + H * .1, W * .84, -H * .1 - 95, u * .24, -.2, .5, 0, 1]],
      ['balao', [ag - H * .9, W * .5, H * .9 + 52, u * .23, .3, -1.2, 0, 0], [ag - H * .4, W * .5, H * .4 + 52, u * .23, .05, 0, 0, 1], [ag + H * .2, W * .5, -H * .2 + 52, u * .23, -.3, 1, 0, 1]],
      ['folha', [ms - H * .9, W * .14, H * .62, u * .26, .4, -1, -.6], [ms + H * .3, W * .1, -H * .2, u * .26, 1.4, 1.4, .8]],
      ['folha', [ms - H * .9, W * .9, H * .95, u * .22, .1, 1, .7], [ms + H * .3, W * .88, H * .0, u * .22, 1.2, -1.2, -.6]],
      ['logo', [fi.t - H * .85, W / 2, H * .85 + 210, 290, .3, -1.4, 0, 0], [fi.t - H * .2, W / 2, H * .2 + 210, 290, .05, .15, 0, 1], [fi.t + H, W / 2, -H + 210, 290, -.1, .9, 0, 1]]
    ] : [
      ['folha', [0, W * .505, H * .24, H * .21, .3, -.6, -.5], [H, W * .44, -H * .3, H * .22, 1.6, 1.3, .9]],
      ['folha', [0, W * .945, H * .20, H * .25, -.2, .7, .5], [H, W * 1.02, -H * .22, H * .25, 1.2, -1.4, -.4]],
      ['folha', [0, W * .58, H * .84, H * .15, .5, .5, .9], [H, W * .53, H * .1, H * .17, 1.9, 2.2, 2]],
      ['folha', [H * .3, W * .72, -H * .16, H * .18, .4, 0, .4], [H * 1.05, W * .66, H * .30, H * .19, 1.1, 2.4, 1.3], [H * 1.75, W * .60, H * 1.2, H * .2, 1.9, 4.6, 2.6]],
      ['logo', [d - H * .62, W * .84, H * .92, H * .62, .3, -1.35, 0, 0], [d + H * .12, W * .84, H * .50, H * .62, .05, -.05, 0, 1], [a.t - H * .15, W * .86, H * .34, H * .56, 0, .8, 0, 1], [a.t + H * .45, W * .93, -H * .4, H * .5, -.2, 1.7, 0, 1]],
      ['folha', [a.t + H * .5, -W * .06, H * .92, H * .30, .4, -1, -1], [a.t + H * 1.4, W * .13, H * .36, H * .26, 1.2, 1.4, .5], [a.t + H * 2.1, W * .22, -H * .2, H * .24, 2.2, 3.2, 1.4]],
      ['folha', [a.t + H * .7, W * 1.08, H * .1, H * .2, 0, 1, .6], [a.t + H * 1.5, W * .94, H * .24, H * .22, .8, -1, -.4], [a.t + H * 2.2, W * 1.04, -H * .3, H * .2, 1.6, -2.6, -1]],
      ['balao', [so - H * .95, W * .9, H * .95, H * .2, .2, -1.5, 0, 0], [so - H * .5, W * .88, H * .5, H * .2, .06, -.4, .04, 1], [so + H * .3, W * .88, -H * .3, H * .2, -.2, .6, 0, 1]],
      ['balao', [ag - H * .5, W * .1, H * .8, H * .22, .3, -1.4, -.1, 0], [ag + H * .15, W * .11, H * .36, H * .24, .05, .5, -.06, 1], [ag + H * .9, W * .09, -H * .3, H * .22, -.3, 1.3, 0, 1]],
      ['folha', [ag - H * .4, W * .93, H * 1.1, H * .28, .2, .8, .5], [ag + H * .3, W * .9, H * .52, H * .28, .8, -.6, .1], [ag + H * 1.1, W * .94, -H * .25, H * .26, 1.6, -2, -.6]],
      ['livro', [hs - H * .9, W * .85, H * .9, H * .24, .9, -1, 0, 0], [hs - H * .5, W * .85, H * .5, H * .24, .35, -.35, 0, 1], [hs + H * .3, W * .85, -H * .3, H * .24, -.1, .5, 0, 1]],
      ['folha', [ms - H, W * .1, H * .9, H * .26, .4, -1, -.6], [ms + H * .4, W * .14, -H * .2, H * .26, 1.4, 1.6, .8]], ['folha', [ms - H, W * .9, H * 1.2, H * .2, .1, 1, .7], [ms + H * .4, W * .86, -H * .1, H * .22, 1.4, -1.6, -.6]],
      ['logo', [fi.t - H * .75, W / 2, H * .75 + Math.min(H * .34, 280), Math.min(H * .52, 430), .3, -1.4, 0, 0], [fi.t - H * .05, W / 2, H * .05 + Math.min(H * .34, 280), Math.min(H * .52, 430), .05, .2, 0, 1], [fi.t + H, W / 2, -H + Math.min(H * .34, 280), Math.min(H * .52, 430), -.1, 1, 0, 1]]
    ];
    var c = $('#ceu'), x0 = -W * .04, x1 = W * 1.04, yb = H * (mob ? .80 : .86), yt = H * (mob ? .535 : .47); c._f = function (p) { return [x0 + (x1 - x0) * p, yb - (yb - yt) * Math.sin(Math.PI * p)]; }; var s = ''; for (var i = 0; i <= 60; i++) { var q = c._f(i / 60); s += (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1); } $('#arcoceu').setAttribute('d', s); $('#arcofeito').setAttribute('d', s); $('#arcofeito').setAttribute('pathLength', 1);
    pinta(scrollY); ondeEsta(scrollY);
  }
  function lugar(k, y, t, i) {
    var n = k.length; if (y < k[1][0] || y > k[n - 1][0]) return null; var j = 1; while (j < n - 2 && y > k[j + 1][0]) j++; var a = k[j], b = k[j + 1], f = (y - a[0]) / (b[0] - a[0] || 1), v = function (q) { return a[q] + (b[q] - a[q]) * f; }, fp = a[7] === undefined ? 1 : a[7] + (b[7] - a[7]) * Math.min(1, f * 1.08);
    return { o: k[0], x: v(1), y: v(2) + Math.sin(t * .9 + i) * v(3) * .03, t: v(3), rx: v(4) + Math.sin(t * .6 + i * 2) * .07, ry: v(5) + Math.sin(t * .75 + i) * .13, rz: v(6) + Math.sin(t * .5 + i) * .03, p: fp, m: k[0] === 'logo' ? .7 : 1 };
  }

  /* ---------- o que muda com a rolagem ---------- */
  var mnt = { f: 0 }, cf = $('.cw-f .cartao'), cp = $('.cw-p .cartao'), cwf = $('.cw-f'), pe = $('#pessoa'), pa = $('#parede'), arcf = $('.arco-f'), arci = $('.arco-f img'), arct = $('.arco-t'), dia = { p: 0 }, vp = $('.dp'), nums = $$('#nums [data-n]'), mx = 0, my = 0, sx = 0, sy = 0;
  var CORES = [[0, [240, 222, 204]], [.45, [237, 219, 199]], [.68, [222, 184, 154]], [.84, [150, 104, 84]], [1, [90, 58, 48]]];
  function cor(p) { for (var i = 0; i < CORES.length - 2 && p > CORES[i + 1][0]; i++); var a = CORES[i], b = CORES[i + 1], f = prende((p - a[0]) / (b[0] - a[0])); return 'rgb(' + a[1].map(function (v, j) { return Math.round(v + (b[1][j] - v) * f); }) + ')'; }
  function pinta(y) {
    html.classList.toggle('rolou', y > 40); if (T.calmo) { calmo(); return; }
    /* capa: o cartão deita para trás e escurece enquanto a próxima parte sobe por cima */
    var c = prende(y / P.inicio.h); if (c < 1) { var tf = 'translateY(' + (y * .55).toFixed(1) + 'px) perspective(1300px) rotateX(' + (c * 17).toFixed(2) + 'deg) scale(' + (1 - c * .10).toFixed(4) + ')'; cf.style.transform = cp.style.transform = tf; cwf.style.setProperty('--esc', (c * .5).toFixed(3)); cp.style.opacity = (1 - c * .55).toFixed(3); }
    /* frase */
    if (y > P.dito.t - H * 1.1 && y < P.arco.t) { frs.forEach(function (f) { var o = prende((y + H * .86 - f.t - f.l / W * H * .11) / (H * .16)); f.e.style.setProperty('--o', (.14 + .86 * o).toFixed(3)); if (f.e.tagName === 'IMG') f.e.style.setProperty('--k', (.3 + .7 * sua(o)).toFixed(3)); }); var n = sua((y + H * .98 - fMax) / (H * .55)); nums.forEach(function (e) { e.style.setProperty('--n', (n * e.dataset.n).toFixed(3)); }); }
    /* arco: nasce pequeno e abre até virar a tela inteira; depois deita */
    var a = P.arco, q = (y - a.t) / H; if (q > -1.1 && q < a.h / H) {
      var g = sua((q - .12) / .85), aw = mob ? W * .33 : Math.min(W * .19, H * .36), ah = aw * 1.45, l = (W - aw) / 2 * (1 - g) + 10 * g, t = (H - ah) / 2 * (1 - g) + 10 * g, r = aw / 2 * (1 - g) + 28 * g, rb = 12 + 16 * g, cl = 'inset(' + t.toFixed(1) + 'px ' + l.toFixed(1) + 'px round ' + r.toFixed(1) + 'px ' + r.toFixed(1) + 'px ' + rb.toFixed(1) + 'px ' + rb.toFixed(1) + 'px)', fim = prende((q - (a.h / H - 1)) / 1), v = sua((q - .95) / .3);
      arcf.style.setProperty('--cp', cl); arcf.style.setProperty('--v', v); arct.style.setProperty('--v', (v * (1 - fim * 1.5)).toFixed(3)); arct.style.setProperty('--aw', aw + 'px'); arct.style.setProperty('--l', (((W - aw) / 2 - l) * 1.04).toFixed(1) + 'px'); arct.style.setProperty('--lo', prende(1 - g * 2.4).toFixed(3));
      var w1 = Math.max(W, H * .75) * 1.02, w0 = Math.min(w1, aw * 2.3), wi = w0 + (w1 - w0) * g, hi = wi / .75, foc = .66, fy = .40, x1 = Math.min(0, Math.max(W - w1, W * .62 - w1 * foc)), y1 = Math.min(0, Math.max(H - w1 / .75, H * .34 - w1 / .75 * fy)), ix = (W / 2 - w0 * foc) * (1 - g) + x1 * g, iy = (H / 2 - w0 / .75 * fy + ah * .02) * (1 - g) + y1 * g;
      arci.style.width = w1 + 'px'; arci.style.transform = 'translate(' + ix.toFixed(1) + 'px,' + iy.toFixed(1) + 'px) scale(' + (wi / w1).toFixed(4) + ')';
    }
    /* cartões na horizontal */
    var s = P.servicos, k = prende((y - s.t - H * .05) / (s.h - H * 1.1)); if (y > s.t - H && y < s.t + s.h) { var dx = -corre * k; $('#trilho').style.transform = 'translateX(' + dx.toFixed(1) + 'px)'; $('#prog').style.setProperty('--p', k.toFixed(3)); var ent = 1 - sua((y - s.t + H) / H); cards.forEach(function (cd) { var z = (cd.x + dx - W / 2) / (W * (mob ? .9 : .5)); z = Math.max(-1.6, Math.min(1.6, z)); cd.z = z; cd.vis = Math.abs(cd.x + dx - W / 2) < W / 2 + cd.w; cd.e.style.transform = 'perspective(1100px) translateY(' + (Math.abs(z) * 16 + ent * 120).toFixed(1) + 'px) translateZ(' + (-Math.abs(z) * 90).toFixed(1) + 'px) rotateY(' + (-z * 24).toFixed(2) + 'deg) rotateZ(' + (z * 1.4).toFixed(2) + 'deg)'; }); }
    /* pensamentos, emoções, mudanças e os três juntos */
    var mt = P.mente, me = (y - mt.t) / (mt.h - H); mnt.v = y > mt.t - H && y < mt.t + mt.h; if (mnt.v) { mnt.f = Math.max(-.6, Math.min(3.3, me * 4 - .35)); if (me > 1) mnt.f = 3.3; mnt.y = Math.max(0, mt.t - y) + Math.min(0, mt.t + mt.h - H - y); var at = Math.max(0, Math.min(3, Math.round(mnt.f))); $$('#mts>div').forEach(function (e, i) { var d2 = mnt.f - i; if (i === 0) d2 = Math.max(0, d2); if (i === 3) d2 = Math.min(0, d2); e.style.setProperty('--o', prende(1.9 - Math.abs(d2) * 3.8).toFixed(3)); e.style.setProperty('--y', (-d2 * 90).toFixed(1)); }); $$('#mpt button').forEach(function (b, i) { b.classList.toggle('on', i === at || at === 3); }); }
    /* o dia */
    var di = P.dia, e = (y - di.t) / H; if (e > -1.1 && e < di.h / H) { var ab = sua(e + 1); $('#diaf').style.setProperty('--dh', ((1 - ab) * Math.min(H * .5, W * .42)).toFixed(1) + 'px'); $('#diaf').style.setProperty('--dr', ((1 - ab) * 50).toFixed(2) + '%'); var p = prende((y - di.t) / (di.h - H * 1.12)); dia.p = p; dia.v = e > -.75; var h = 6 + p * 15, m = Math.floor(h * 60 / 10) * 10, f = h < 12 ? 0 : h < 18 ? 1 : 2, tx = ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2); if ($('#hora').textContent !== tx) $('#hora').textContent = tx; if (dia.f !== f) { dia.f = f; $('#fase').textContent = ['Manhã', 'Tarde', 'Noite'][f]; $$('#per button').forEach(function (b, i) { b.classList.toggle('on', i === f); }); } $('#diaf').style.backgroundColor = cor(p); var no = p > .78; vp.style.setProperty('--dt', no ? '#FBF3EA' : '#38241C'); vp.classList.toggle('noite', no); $('#arcofeito').style.strokeDasharray = p.toFixed(3) + ' 2'; dia.y = Math.max(0, di.t - y) + Math.min(0, di.t + di.h - H - y); } else dia.v = false;
    tombam.forEach(function (b) { var z = (b.t + b.h / 2 - y - H / 2) / H; if (z < -1 || z > 1) return; b.e.style.transform = 'perspective(1200px) rotateX(' + (-z * 20).toFixed(2) + 'deg) rotateY(' + (b.x * -14 * z).toFixed(2) + 'deg) translateY(' + (z * 40).toFixed(1) + 'px)'; });
  }
  function calmo() { arcf.style.setProperty('--cp', 'inset(10px round 28px)'); arcf.style.setProperty('--v', 1); arct.style.setProperty('--v', 1); arct.style.setProperty('--lo', 0); $('#diaf').style.setProperty('--dh', '0px'); nums.forEach(function (e) { e.style.setProperty('--n', e.dataset.n); }); }

  /* ---------- 3D ---------- */
  var F = null, ult = -1, solto = false; try { F = FIO($('#palco'), { dpr: Math.min(devicePixelRatio || 1, innerWidth < 700 ? 2 : 1.5) }); } catch (e) { $('#palco').remove(); }
  function quadro(t) {
    var y = scrollY; if (y !== ult) { ult = y; pinta(y); ondeEsta(y); }
    sx += (mx - sx) * .06; sy += (my - sy) * .06; if (y < H) { pa.style.transform = 'translate(' + (-sx * 12).toFixed(1) + 'px,' + (-sy * 8).toFixed(1) + 'px)'; pe.style.transform = 'translate(' + (sx * 12).toFixed(1) + 'px,' + (sy * 6).toFixed(1) + 'px)'; }
    if (!F || !solto) return; var l = []; K.forEach(function (k, i) { var o = lugar(k, y, t, i * 1.7); if (!o) return; var pr = o.t / H; o.x += sx * 60 * pr; o.y += sy * 40 * pr; if (y < H * .02 + 1 && nasce < 1) o.p = nasce; l.push(o); });
    if (mnt.v) ['cerebro', 'coracao', 'caminho'].forEach(function (n, i) {
      /* cada um sobe se desenhando, fica no centro girando e sai por cima; no fim os três voltam lado a lado */
      var f = mnt.f, d = f - i, jt = sua((f - 2.45) / .5), T1 = mob ? Math.min(W * .74, H * .345) : Math.min(H * .56, W * .38), X = mob ? W / 2 : W * .68, Y = H * (mob ? .425 : .43), p = i ? sua((d + .72) / .85) : sua((y - P.mente.t + H * .75) / (H * .8)), ob = { o: n, x: X, y: Y, t: T1, p: p, rx: .12 + Math.sin(t * .5) * .07, ry: -.55 + Math.sin(t * .45) * .35 + d * 1.5, rz: 0 };
      ob.y += i && d < 0 ? -d * H * .45 : 0; if (d > 0) { ob.y -= Math.pow(d, 1.6) * H * 1.5 * (1 - jt); ob.alfa = 1; } ob.p = Math.min(1, ob.p);
      if (jt > 0) { var tx = [-1, 0, 1][i], T2 = T1 * (mob ? .44 : .50), px = mob ? W / 2 + tx * W * .31 : X + tx * W * .155, py = Y + (i === 1 ? -1 : 1) * T1 * .20; if (i < 2) { ob.x = px; ob.y = py - (1 - jt) * H * .9; ob.t = T2; } else { ob.x += (px - ob.x) * jt; ob.y += (py - ob.y) * jt; ob.t += (T2 - T1) * jt; } ob.p = 1; ob.ry = Math.sin(t * .6 + i * 2) * .5; }
      if (n === 'coracao') { var ba = t * 1.15 % 1; ob.t *= 1 + .055 * Math.exp(-Math.pow((ba - .12) / .07, 2)) + .035 * Math.exp(-Math.pow((ba - .34) / .08, 2)); } if (n === 'caminho') { ob.rx += .22; if (mob) { ob.t *= .88; ob.y += H * .012; } }
      ob.y += mnt.y; l.push(ob);
    });
    if (dia.v) { var q = $('#ceu')._f(.06 + dia.p * .88), ts = Math.min(H, W) * (mob ? .30 : .27); l.push({ o: 'sol', x: q[0], y: q[1] + dia.y, t: ts, rx: .1 + Math.sin(t * .5) * .12, ry: -.5 + dia.p * 1 + Math.sin(t * .7) * .15, rz: -dia.p * 3.2, cor: dia.p > .78 ? [.80, .62, .50] : undefined }); }
    if (nasce < 1) nasce = Math.min(1, nasce + .012);
    F.pinta(l);
    cards.forEach(function (c, i) { if (c.m && c.vis && y > P.servicos.t - H && y < P.servicos.t + P.servicos.h) FIO.mini(c.m, { o: c.m.dataset.o, ry: c.z * .9 + Math.sin(t * .8 + i) * .22, rx: .14 + Math.sin(t * .6 + i) * .08 }); });
  }
  var nasce = 0;
  addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse') { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; } }, { passive: true });
  /* quem navega com o teclado chega a cada cartão */
  $('#trilho').addEventListener('focusin', function (e) { if (T.calmo) return; var a = e.target.closest('.jt'); if (!a || !e.target.matches(':focus-visible')) return; $('#trilho').parentNode.scrollLeft = 0; var c = cards.find(function (x) { return x.e === a; }), k = prende((c.x - W / 2) / (corre || 1)); scrollTo({ top: P.servicos.t + H * .05 + k * (P.servicos.h - H * 1.1) }); });
  var lw = 0, lh = 0; addEventListener('resize', function () { if (innerWidth === lw && Math.abs(innerHeight - lh) < 130) return; lw = innerWidth; lh = innerHeight; mede(); });
  desenha(); lw = W; lh = H; document.fonts && document.fonts.ready.then(mede); addEventListener('load', mede); new ResizeObserver(function () { setTimeout(function () { var r = $('#fim').getBoundingClientRect().top + scrollY; if (Math.abs(r - P.fim.t) > 4) mede(); }, 60); }).observe($('main'));
  function comeca() { solto = true; if (/^#(?!h-)[a-z]+$/.test(location.hash)) setTimeout(function () { var e = $(location.hash); if (e) scrollTo({ top: e.getBoundingClientRect().top + scrollY - 20, behavior: 'instant' }); }, 250); if (T.calmo) { cards.forEach(function (c) { if (c.m) FIO.mini(c.m, { o: c.m.dataset.o, ry: .4, rx: .14 }); }); return; } T.laco(quadro); }
  if (html.classList.contains('entrando')) { if (F) { scrollTo(0, 0); T.entrada(F, { alvo: function () { var r = $('.marca svg').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * .5, t: r.height * .95 }; }, fim: comeca }); } else { html.classList.remove('entrando'); $('#entrada').remove(); comeca(); } }
  else { $('#entrada').remove(); nasce = 1; comeca(); }
  var abreHash = function () { var m = /^#h-([\w-]+)$/.exec(location.hash); if (m) abre(m[1]); m = /^#p-([\w-]+)$/.exec(location.hash); if (m) abreId(m[1]); };
  var pv = T.venda().then(function (v) { venda = v; });
  T.dados().then(function (d) { if (d && !d.produtos && window.SEED.produtos) ['produtos', 'depoimentos', 'sobreCurto', 'sobrePsicoterapia', 'servicos'].forEach(function (k) { d[k] = window.SEED[k]; }); if (d && d.tipo === 'psi' && JSON.stringify(d) !== JSON.stringify(D)) { D = d; desenha(); } return pv; }).then(function () { abreHash(); });
})();
