// Painel da Hosana: agenda, bloqueios e ajustes. Conversa com /api/agenda (com login) e /api/entrar.
(() => {
  'use strict';
  const A = 'hosanaraquel', $ = (q, e = document) => e.querySelector(q), $$ = (q, e = document) => [...e.querySelectorAll(q)];
  const h = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const hoje = () => new Date(Date.now() - 108e5).toISOString().slice(0, 10);
  const hh = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'), mm = (t) => { const [a, b] = String(t).split(':'); return t ? a * 60 + +b : null; };
  const dt = (d) => new Date(d + 'T12:00:00'), amanha = () => new Date(Date.parse(hoje() + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
  const longo = (d) => (d === hoje() ? 'Hoje, ' : d === amanha() ? 'Amanhã, ' : '') + dt(d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'], tela = $('#tela');
  const mem = { le() { try { return localStorage.getItem('hr-painel'); } catch { return null; } }, poe(t) { try { t ? localStorage.setItem('hr-painel', t) : localStorage.removeItem('hr-painel'); } catch { /* sem armazenamento: entra de novo na próxima visita */ } } };
  let ficha = mem.le(), D = null, aba = 'agenda', mexeu = false, tempo;

  async function pede(url, o = {}) {
    let r; try { r = await fetch(url, { ...o, headers: { 'Content-Type': 'application/json', ...(ficha ? { Authorization: 'Bearer ' + ficha } : {}) } }); } catch { throw new Error('Sem conexão. Confira a internet e tente de novo.'); }
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && ficha) { ficha = null; mem.poe(null); entrada('Entre de novo para continuar.'); throw Object.assign(new Error(j.erro), { saiu: true }); }
    if (!r.ok) throw new Error(j.erro || 'Não deu certo agora. Tente de novo.');
    return j;
  }
  const api = (r, corpo, method = 'POST') => pede('/api/agenda/?a=' + A + '&r=' + r, corpo ? { method, body: JSON.stringify(corpo) } : {});
  function recado(t) { const e = $('#recado'); e.textContent = t; e.hidden = false; clearTimeout(tempo); tempo = setTimeout(() => { e.hidden = true; }, 5000); }
  // Roda uma ação do formulário mostrando o erro embaixo dele
  async function roda(f, b, acao) { const e = $('.erro', f); e.hidden = true; b.disabled = true; try { await acao(); } catch (x) { if (!x.saiu) { e.textContent = x.message; e.hidden = false; } } b.disabled = false; }

  function entrada(msg) {
    $('#sair').hidden = true; $('.salva')?.remove();
    const novo = /primeiro/.test(location.hash);
    tela.innerHTML = '<h1>' + (novo ? 'Primeiro acesso' : 'Entrar no painel') + '</h1><form class="caixa" novalidate>' + (msg ? '<p>' + h(msg) + '</p>' : '') +
      (novo ? '<label class="c">Código de convite<input name="convite" autocapitalize="characters" autocomplete="off"></label>' : '') +
      '<label class="c">E-mail<input name="email" type="email" autocomplete="username"></label><label class="c">' + (novo ? 'Crie uma senha com 8 letras ou números, ou mais' : 'Senha') + '<input name="senha" type="password" autocomplete="' + (novo ? 'new' : 'current') + '-password"></label>' +
      '<p class="erro" role="alert" hidden></p><div class="acoes"><button class="bt">' + (novo ? 'Criar acesso' : 'Entrar') + '</button><a class="txt" href="' + (novo ? '#' : '#primeiro') + '">' + (novo ? 'Já tenho senha' : 'É o meu primeiro acesso') + '</a></div></form>';
    const f = $('form', tela);
    f.onsubmit = (e) => { e.preventDefault(); roda(f, $('.bt', f), async () => {
      const j = await pede('/api/' + (novo ? 'primeiro-acesso' : 'entrar') + '/', { method: 'POST', body: JSON.stringify({ a: A, ...Object.fromEntries(new FormData(f)) }) });
      ficha = j.token; mem.poe(ficha); history.replaceState(null, '', location.pathname); await abre();
    }); };
  }
  addEventListener('hashchange', () => { if (!ficha) entrada(); });

  async function abre() {
    tela.innerHTML = '<p>Abrindo a agenda…</p>';
    try { D = await api('painel'); } catch (e) { if (!e.saiu) { tela.innerHTML = '<div class="caixa"><p>' + h(e.message) + '</p><div class="acoes"><button class="bt">Tentar de novo</button></div></div>'; $('.bt', tela).onclick = abre; } return; }
    if (!D.config.semana.some((x) => x.length)) aba = 'ajustes';
    desenha();
  }
  function desenha() {
    $('#sair').hidden = false; $('.salva')?.remove(); mexeu = false;
    const c = D.config;
    tela.innerHTML = '<div class="caixa situ"><p>' + (c.aberta ? 'A agenda do site está <b>aberta</b>. ' + (c.pagaSite ? 'A cliente paga pelo site para confirmar.' : 'A cliente marca e paga no dia.') : 'A agenda do site está <b>fechada</b>. As clientes veem os serviços e chamam no WhatsApp. Para abrir, preencha os ajustes.') + '</p></div>' +
      '<nav class="partes" aria-label="Partes do painel"><button type="button" data-aba="agenda"' + (aba === 'agenda' ? ' aria-current="page"' : '') + '>Agenda</button><button type="button" data-aba="ajustes"' + (aba === 'ajustes' ? ' aria-current="page"' : '') + '>Ajustes</button></nav><div id="parte"></div>';
    $$('[data-aba]', tela).forEach((b) => { b.onclick = () => { if (mexeu && !confirm('Sair sem salvar os ajustes?')) return; aba = b.dataset.aba; desenha(); }; });
    (aba === 'agenda' ? agenda : ajustes)($('#parte'));
  }

  // ---------- Agenda ----------
  const passou = (x) => Date.parse(x.data + 'T' + x.hora + ':00-03:00') + x.duracao * 6e4 < Date.now();
  function cartao(x) {
    const m = x.whatsapp ? 'https://wa.me/55' + x.whatsapp + '?text=' + encodeURIComponent('Oi, ' + x.nome.split(' ')[0] + '! Passando para lembrar do seu horário: ' + x.servico + ', ' + dt(x.data).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }) + ', às ' + x.hora + '. Você confirma? ' + x.link) : '';
    const st = x.st === 'cancelado' ? 'Cancelado' + (x.pago ? ', e estava pago' : '') : x.semHorario ? 'Pagou, mas precisa escolher outro horário' : x.st === 'espera' ? 'Esperando o pagamento' : x.pago ? 'Pago pelo site' : '';
    return '<article class="hora' + (x.st === 'cancelado' ? ' nao' : '') + '"><b>' + x.hora + '</b><div><strong>' + h(x.nome) + '</strong><p>' + h(x.servico) + ', ' + brl(x.valor) + ', até ' + hh(mm(x.hora) + x.duracao) + '</p>' +
      (st ? '<p>' + st + '</p>' : '') + (x.vou && x.st === 'marcado' ? '<p>Avisou que vem</p>' : '') + (x.obs ? '<p>Observação: ' + h(x.obs) + '</p>' : '') + '</div><div class="pe">' + (m ? '<a class="txt" target="_blank" rel="noopener" href="' + h(m) + '">' + (passou(x) || x.st !== 'marcado' ? 'Abrir WhatsApp' : 'Lembrar no WhatsApp') + '</a>' : '') +
      (x.st !== 'cancelado' && !passou(x) ? '<button type="button" class="txt" data-cancela="' + x.id + '">Cancelar</button>' : '') + '</div></article>';
  }
  function agenda(P) {
    const bl = D.bloqueios.map((b) => ({ ...b, bloq: 1, hora: hh(b.ini) })), vem = [...D.horarios.filter((x) => !passou(x) && x.st !== 'cancelado'), ...bl].sort((x, y) => (x.data + x.hora < y.data + y.hora ? -1 : 1)), dias = [...new Set(vem.map((x) => x.data))];
    const foi = D.horarios.filter((x) => passou(x) || x.st === 'cancelado').reverse().slice(0, 60), sv = D.config.servicos.filter((s) => s.ativo);
    P.innerHTML = '<details class="caixa"><summary>Marcar uma cliente</summary><form data-f="marcar" novalidate><p>Para quem chamou no WhatsApp ou pessoalmente. O horário sai do site na hora.</p><div class="dupla"><label class="c">Nome<input name="nome" maxlength="80"></label><label class="c">WhatsApp com DDD (opcional)<input name="whatsapp" type="tel"></label></div><label class="c">Serviço<select name="servico_id">' + sv.map((s) => '<option value="' + s.id + '">' + h(s.nome) + ', ' + brl(s.preco) + '</option>').join('') + '</select></label><div class="dupla"><label class="c">Dia<input name="data" type="date" min="' + hoje() + '"></label><label class="c">Hora<input name="hora" type="time" step="300"></label></div><label class="c">E-mail, para mandar a confirmação (opcional)<input name="email" type="email"></label><label class="c">Observação (opcional)<input name="obs" maxlength="300"></label><p class="erro" role="alert" hidden></p><div class="acoes"><button class="bt">Marcar</button></div></form></details>' +
      '<details class="caixa"><summary>Bloquear um horário</summary><form data-f="bloquear" novalidate><p>Folga, feriado ou compromisso. Ninguém marca nesse período pelo site.</p><label class="c">Dia<input name="data" type="date" min="' + hoje() + '"></label><label class="liga c"><input type="checkbox" name="dia"> O dia inteiro</label><div class="dupla" id="entre"><label class="c">Das<input name="ini" type="time"></label><label class="c">Até<input name="fim" type="time"></label></div><label class="c">Motivo, só você vê (opcional)<input name="motivo" maxlength="60"></label><p class="erro" role="alert" hidden></p><div class="acoes"><button class="bt">Bloquear</button></div></form></details>' +
      (dias.length ? dias.map((d) => '<h2 class="dia">' + longo(d) + '</h2>' + vem.filter((x) => x.data === d).map((x) => (x.bloq ? '<article class="hora bloq"><b>' + (x.fim === 1440 && !x.ini ? 'Dia' : x.hora) + '</b><div><strong>Bloqueado</strong><p>' + (x.fim === 1440 && !x.ini ? 'O dia inteiro' : 'Até ' + hh(x.fim)) + (x.motivo ? ', ' + h(x.motivo) : '') + '</p></div><div class="pe"><button type="button" class="txt" data-libera="' + x.id + '">Liberar</button></div></article>' : cartao(x))).join('')).join('') : '<div class="caixa"><p>Nenhum horário marcado por enquanto.</p></div>') +
      (foi.length ? '<details class="caixa"><summary>Atendidos e cancelados</summary>' + foi.map((x) => '<h3 class="dia">' + longo(x.data) + '</h3>' + cartao(x)).join('') + '</details>' : '');
    $$('form', P).forEach((f) => { f.onsubmit = (e) => { e.preventDefault(); roda(f, $('.bt', f), async () => { const v = Object.fromEntries(new FormData(f)); if ('dia' in v) v.dia = true; D = await api('painel/' + f.dataset.f, v); desenha(); recado(f.dataset.f === 'marcar' ? 'Horário marcado.' : 'Horário bloqueado.'); }); }; });
    $('[name=dia]', P).onchange = (e) => { $('#entre').hidden = e.target.checked; };
    $$('[data-cancela]', P).forEach((b) => { b.onclick = async () => {
      const x = D.horarios.find((y) => y.id === b.dataset.cancela);
      if (!confirm('Cancelar ' + x.nome + ', ' + x.hora + '?' + (x.email ? ' Ela recebe um e-mail avisando.' : ' Ela não deixou e-mail: avise pelo WhatsApp.') + (x.pago ? ' Este horário está pago: a devolução é feita por você, na InfinitePay.' : ''))) return;
      b.disabled = true; try { D = await api('painel/cancelar', { id: x.id, avisar: true }); desenha(); recado('Horário cancelado.'); } catch (e) { b.disabled = false; if (!e.saiu) recado(e.message); }
    }; });
    $$('[data-libera]', P).forEach((b) => { b.onclick = async () => { b.disabled = true; try { D = await api('painel/liberar', { id: b.dataset.libera }); desenha(); recado('Horário liberado.'); } catch (e) { b.disabled = false; if (!e.saiu) recado(e.message); } }; });
  }

  // ---------- Ajustes ----------
  const linhaServ = (s) => '<div class="linha serv2" data-id="' + h(s.id || '') + '"><label><small>Serviço</small><input data-k="nome" maxlength="70" value="' + h(s.nome) + '"></label><label><small>Preço (R$)</small><input data-k="preco" inputmode="decimal" value="' + (s.preco === '' ? '' : String(Number(s.preco).toFixed(2)).replace('.', ',')) + '"></label><label><small>Minutos</small><input data-k="duracao" type="number" min="10" max="600" step="5" value="' + s.duracao + '"></label><label class="liga"><input data-k="ativo" type="checkbox"' + (s.ativo ? ' checked' : '') + '>No site</label></div>';
  function ajustes(P) {
    const c = D.config;
    P.innerHTML = '<form novalidate><section class="caixa"><h2>Dias e horários</h2><p>Marque os dias em que você atende. O intervalo é opcional.</p>' + DIAS.map((n, i) => {
      const s = c.semana[i], [a, b] = [s[0], s[1]], v = a ? [hh(a[0]), b ? hh(a[1]) : '', b ? hh(b[0]) : '', hh((b || a)[1] === 1440 ? 1439 : (b || a)[1])] : ['', '', '', ''];
      return '<div class="linha sem" data-dia="' + i + '"><label class="liga"><input type="checkbox"' + (a ? ' checked' : '') + '>' + n + '</label><div class="ho"' + (a ? '' : ' hidden') + '>' + ['Começa', 'Sai no intervalo', 'Volta', 'Termina'].map((t, k) => '<label><small>' + t + '</small><input type="time" value="' + v[k] + '"></label>').join('') + '</div></div>';
    }).join('') + '</section><section class="caixa"><h2>Serviços</h2><p>Confira a duração de cada um: é ela que define os horários livres. As que estão aqui são só uma sugestão.</p><div id="servs">' + c.servicos.map(linhaServ).join('') + '</div><button type="button" class="txt" id="mais">Acrescentar serviço</button></section>' +
      '<section class="caixa"><h2>Contato</h2><div class="dupla"><label class="c">E-mail que recebe os avisos<input name="email" type="email" value="' + h(c.email) + '"></label><label class="c">WhatsApp com DDD<input name="whatsapp" type="tel" value="' + h(c.whatsapp) + '"></label></div><label class="c">Endereço que aparece no site<input name="endereco" maxlength="140" value="' + h(c.endereco) + '"></label></section>' +
      '<section class="caixa"><h2>Pagamento</h2><label class="liga c"><input type="checkbox" name="pagaSite"' + (c.pagaSite ? ' checked' : '') + '>Receber pelo site para confirmar o horário</label><p>Por Pix ou cartão, direto na sua conta InfinitePay, com as taxas dela. Deixe desmarcado se a cliente paga no dia.</p><label class="c">Sua InfiniteTag<input name="tag" maxlength="40" autocapitalize="none" value="' + h(c.tag) + '" placeholder="sem o $"></label></section>' +
      '<section class="caixa"><h2>Agenda no site</h2><label class="liga c"><input type="checkbox" name="aberta"' + (c.aberta ? ' checked' : '') + '>Aberta para as clientes marcarem</label><p>Fechada, o site mostra os serviços e leva a cliente para o seu WhatsApp.</p></section><p class="erro" role="alert" hidden></p></form>';
    const f = $('form', P), barra = document.createElement('div');
    barra.className = 'salva'; barra.innerHTML = '<button type="button" class="bt">Salvar ajustes</button>'; document.body.append(barra);
    f.oninput = () => { mexeu = true; };
    $$('.sem', P).forEach((l) => { $('[type=checkbox]', l).onchange = (e) => { $('.ho', l).hidden = !e.target.checked; }; });
    $('#mais').onclick = () => { $('#servs').insertAdjacentHTML('beforeend', linhaServ({ nome: '', preco: '', duracao: 60, ativo: true })); mexeu = true; $('#servs').lastElementChild.querySelector('input').focus(); };
    f.onsubmit = (e) => e.preventDefault();
    $('.bt', barra).onclick = () => roda(f, $('.bt', barra), async () => {
      try {
        const semana = $$('.sem', P).map((l, i) => {
          if (!$('[type=checkbox]', l).checked) return [];
          const [a, b, d, z] = $$('[type=time]', l).map((x) => mm(x.value));
          if (a == null || z == null || z <= a || (b == null) !== (d == null) || (b != null && !(b > a && d > b && z > d))) throw new Error('Confira os horários de ' + DIAS[i].toLowerCase() + '.');
          return b == null ? [[a, z]] : [[a, b], [d, z]];
        });
        const servicos = $$('.serv2', P).map((l) => { const v = (k) => $('[data-k=' + k + ']', l); return { id: l.dataset.id, nome: v('nome').value.trim(), preco: v('preco').value.trim() === '' ? NaN : Number(v('preco').value.replace(/[^\d,.]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')), duracao: Number(v('duracao').value), ativo: v('ativo').checked }; }).filter((s) => s.nome || s.id);
        const ruim = servicos.find((s) => !s.nome || !(s.preco >= 0) || !(s.duracao >= 10 && s.duracao <= 600)); if (ruim) throw new Error('Confira o nome, o preço e os minutos de ' + (ruim.nome || 'um serviço') + '.');
        D = await api('painel', { semana, servicos, email: f.email.value, whatsapp: f.whatsapp.value, endereco: f.endereco.value, tag: f.tag.value, pagaSite: f.pagaSite.checked, aberta: f.aberta.checked }, 'PUT');
        const y = scrollY; desenha(); scrollTo(0, y); recado('Ajustes salvos.');
      } catch (e) { setTimeout(() => $('.erro', f).scrollIntoView({ block: 'center' })); throw e; }
    });
  }

  addEventListener('beforeunload', (e) => { if (mexeu) e.preventDefault(); });
  $('#sair').onclick = () => { if (mexeu && !confirm('Sair sem salvar os ajustes?')) return; mexeu = false; ficha = null; mem.poe(null); entrada(); };
  ficha ? abre() : entrada();
})();
