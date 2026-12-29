// Agendamento da Hosana Raquel. Conversa com a agenda pública do painel da Vitrinezap (backend/agenda_publica.py).
(() => {
  'use strict';
  const C = window.HR || {}, DEMO = !C.api;
  const HORARIO = document.body.dataset.pagina === 'horario';
  const RAIZ = HORARIO ? '../' : '';
  const $ = (q, e = document) => e.querySelector(q), $$ = (q, e = document) => [...e.querySelectorAll(q)];
  const h = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const dt = (iso) => new Date(iso + 'T12:00:00');
  const iso = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  const soma = (i, n) => { const d = dt(i); d.setDate(d.getDate() + n); return iso(d); };
  const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife' }).format(new Date());
  const diaLongo = (i) => dt(i).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const diaCurto = (i) => (i === hoje() ? 'hoje' : i === soma(hoje(), 1) ? 'amanhã' : dt(i).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric' }).replace('.', ''));
  const tempo = (m) => (m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) : ''));
  const guarda = {
    le() { try { return localStorage.getItem('hr-horario'); } catch { return null; } },
    poe(t) { try { localStorage.setItem('hr-horario', t); } catch { /* sem armazenamento: o link do e-mail resolve */ } },
  };
  const SETA = (d) => '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="' + (d < 0 ? 'M12 4l-6 6 6 6' : 'M8 4l6 6-6 6') + '"/></svg>';
  let info = null; // catálogo

  // ---------- Dados: painel de verdade ou demonstração ----------
  async function chama(caminho, corpo) {
    if (DEMO) return demo(caminho, corpo);
    let r;
    try {
      r = await fetch(C.api.replace(/\/$/, '') + '/publico/agenda' + caminho, corpo === undefined ? {} : {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo),
      });
    } catch { throw new Error('Sem conexão com a agenda. Confira a internet e tente de novo.'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(typeof j.detail === 'string' ? j.detail : 'Confira os dados e tente de novo.'), { status: r.status });
    return j;
  }

  const ficticio = { horarios: {}, seq: 0 };
  async function demo(caminho, corpo) {
    await new Promise((r) => setTimeout(r, 220));
    const [rota, qs] = caminho.split('?'), q = new URLSearchParams(qs), m = rota.match(/^\/h\/([^/]+)(?:\/(\w+))?$/);
    // Nomes e preços das tabelas da Hosana. As durações (3º campo) ainda são de exemplo.
    const S = [['Tufinho Volume Clássico', 40, 60], ['Tufinho Volume Gatinho', 45, 60], ['Tufinho Mega Volume', 60, 60], ['Volume Brasileiro', 75, 120], ['Volume Egípcio', 90, 120], ['Volume Gatinho', 80, 120],
      ['Aplicação Molde F1', 90, 120], ['Aplicação de Gel na Tip', 80, 120], ['Banho de Gel', 55, 90], ['Manutenção Molde F1', 65, 90], ['Manutenção de Gel na Tip', 60, 90], ['Manutenção Banho de Gel', 50, 60],
      ['Esmaltação Tradicional nas Mãos', 35, 45], ['Esmaltação Tradicional nos Pés', 35, 45], ['Esmaltação em Gel nas Mãos', 40, 60], ['Esmaltação em Gel nos Pés', 40, 60]]
      .map(([name, price, duration_min], i) => ({ id: 's' + i, name, description: '', duration_min, price, category: 'principal' }));
    const agora = new Date(), minAgora = agora.getHours() * 60 + agora.getMinutes() + 60;
    const livres = (dia, dur) => {
      const s = dt(dia).getDay(); if (s === 0) return [];
      const fim = s === 6 ? 780 : 1080, l = [];
      for (let t = 540; t + dur <= fim; t += 30) {
        if (t < 780 && t + dur > 720) continue;
        const hh = String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
        if ((dt(dia).getDate() * 7 + t / 30) % 5 < 2 || (dia === hoje() && t < minAgora)) continue;
        if (Object.values(ficticio.horarios).some((a) => a.data === dia && a.hora === hh && a.estado !== 'expirado')) continue;
        l.push(hh);
      }
      return l;
    };
    if (rota === '') return { nome: 'Hosana Raquel', whatsapp: C.whatsapp, horario: '', unidades: [{ id: 'u', nome: 'Hosana Raquel', endereco: '' }],
      profissionais: [{ id: 'p', nome: 'Hosana Raquel', unidade_id: 'u' }], servicos: S, pagamento: true, reserva_min: 15, remarca_ate_h: 24, dias: 60 };
    if (rota === '/horarios') {
      const s = S.find((x) => x.id === q.get('servico')) || S[0];
      return { dias: Array.from({ length: Number(q.get('n')) || 7 }, (_, i) => soma(q.get('de'), i)).map((d) => ({ data: d, horas: livres(d, s.duration_min) })) };
    }
    if (rota === '/reservar') {
      const s = S.find((x) => x.id === corpo.servico_id), token = 'demo' + ++ficticio.seq;
      const a = { estado: 'aguardando_pagamento', nome: corpo.nome.trim().split(' ')[0], servico: s.name, servico_id: s.id, extras: [], profissional: 'Hosana Raquel', profissional_id: 'p', unidade_id: 'u', duracao: s.duration_min,
        valor: s.price, pago: false, data: corpo.data, hora: corpo.hora, endereco: '', reserva_ate: new Date(Date.now() + 9e5).toISOString(), pagar_url: '#', pode_remarcar: false, vou: false, token };
      return { ...(ficticio.horarios[token] = a) };
    }
    const a = m && ficticio.horarios[m[1]];
    if (!a) throw Object.assign(new Error('Não encontramos esse horário. Confira o link.'), { status: 404 });
    if (m[2] === 'pagar') Object.assign(a, { estado: 'confirmado', pago: true, pode_remarcar: true, pagar_url: null });
    if (m[2] === 'vou') a.vou = true;
    if (m[2] === 'remarcar') Object.assign(a, { data: corpo.data, hora: corpo.hora, vou: false });
    return { ...a };
  }

  // ---------- Escolha de dia e hora (usada para marcar e para remarcar) ----------
  function calendario(caixa, id, consulta, aoEscolher) {
    const N = 7, est = { de: hoje(), dias: [], dia: null, hora: null, vez: 0 };
    async function busca(pulou = 0) {
      const vez = ++est.vez;
      if (!pulou) caixa.innerHTML = '<p class="vazio">Procurando horários livres…</p>';
      try {
        const r = await chama('/horarios?' + new URLSearchParams({ ...consulta(), de: est.de, n: N }));
        if (vez !== est.vez) return;
        est.dias = r.dias;
      } catch (e) {
        if (vez !== est.vez) return;
        caixa.innerHTML = '<p class="vazio" role="alert">' + h(e.message) + '</p><p class="acoes"><button type="button" class="bt leve">Tentar de novo</button></p>';
        $('button', caixa).onclick = () => busca(); return;
      }
      const cheio = est.dias.find((d) => d.horas.length);
      // semana lotada: anda sozinho até a primeira com vaga
      if (!cheio && pulou < 8 && est.dias.length === N && est.auto !== false) { est.de = soma(est.de, N); return busca(pulou + 1); }
      est.auto = false; est.dia = cheio ? cheio.data : null; est.hora = null; aoEscolher(null); desenha();
    }
    function desenha() {
      const l = est.dias, d = l.find((x) => x.data === est.dia), limite = soma(hoje(), (info && info.dias) || 60);
      const mes = l.length ? [...new Set([l[0], l[l.length - 1]].map((x) => dt(x.data).toLocaleDateString('pt-BR', { month: 'long' })))].join(' e ') : '';
      const turnos = [['Manhã', 0, 12], ['Tarde', 12, 18], ['Noite', 18, 24]].map(([n, a, b]) => [n, d ? d.horas.filter((x) => +x.slice(0, 2) >= a && +x.slice(0, 2) < b) : []]).filter((t) => t[1].length);
      caixa.innerHTML = '<div class="mes"><button type="button" class="seta" aria-label="Semana anterior"' + (est.de <= hoje() ? ' disabled' : '') + '>' + SETA(-1) + '</button><span>' + h(mes) + '</span><button type="button" class="seta" aria-label="Próxima semana"' + (soma(est.de, N) > limite ? ' disabled' : '') + '>' + SETA(1) + '</button></div>' +
        '<div class="dias" role="radiogroup" aria-label="Dia">' + l.map((x) => '<label><input type="radio" name="dia-' + id + '" value="' + x.data + '" aria-label="' + h(diaLongo(x.data)) + (x.horas.length ? '' : ', sem horário') + '"' + (x.horas.length ? '' : ' disabled') + (x.data === est.dia ? ' checked' : '') + '>' +
          dt(x.data).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '') + '<b>' + dt(x.data).getDate() + '</b></label>').join('') + '</div>' +
        (turnos.length ? turnos.map(([n, hs]) => '<div class="turno"><p>' + n + '</p><div class="horas" role="radiogroup" aria-label="' + n + '">' + hs.map((x) => '<label><input type="radio" name="hora-' + id + '" value="' + x + '"' + (x === est.hora ? ' checked' : '') + '>' + x + '</label>').join('') + '</div></div>').join('')
          : '<p class="vazio">Nenhum horário livre nesta semana. Veja a próxima.</p>');
      const [volta, vai] = $$('.seta', caixa);
      volta.onclick = () => { est.de = soma(est.de, -N) < hoje() ? hoje() : soma(est.de, -N); busca(); };
      vai.onclick = () => { est.de = soma(est.de, N); busca(); };
      $$('.dias input', caixa).forEach((i) => { i.onchange = () => { est.dia = i.value; est.hora = null; aoEscolher(null); desenha(); $('.dias :checked', caixa).focus({ preventScroll: true }); }; });
      $$('.horas input', caixa).forEach((i) => { i.onchange = () => { est.hora = i.value; aoEscolher({ data: est.dia, hora: est.hora }); }; });
    }
    return { recomeca() { est.de = hoje(); est.auto = true; return busca(); }, atualiza: () => busca() };
  }

  // ---------- Marcar ----------
  const pedido = { serv: null, extras: [], prof: '', quando: null };
  const total = () => [pedido.serv, ...pedido.extras].filter(Boolean).reduce((t, x) => t + Number(x.price), 0);
  const consulta = () => ({ servico: pedido.serv.id, ...(pedido.extras.length ? { extras: pedido.extras.map((x) => x.id).join(',') } : {}), ...(pedido.prof ? { profissional: pedido.prof } : {}) });
  let cal;

  function resumo() {
    const { serv, extras, quando } = pedido, l = [];
    if (serv) l.push(['Serviço', [serv, ...extras].map((x) => x.name).join(' + ')], ['Duração', tempo([serv, ...extras].reduce((t, x) => t + x.duration_min, 0))]);
    if (quando) l.push(['Dia', diaLongo(quando.data)], ['Horário', quando.hora]);
    $('#resumo').innerHTML = l.length ? '<dl>' + l.map(([a, b]) => '<div><dt>' + a + '</dt><dd>' + h(b) + '</dd></div>').join('') + '</dl>' : '<p class="nota">Comece escolhendo o serviço.</p>';
    $('#total').textContent = brl(total());
    $('#pagar').textContent = serv ? 'Pagar ' + brl(total()) + ' e confirmar' : 'Pagar e confirmar';
    $('#pagar').disabled = !(serv && quando);
    $('#p-hora').classList.toggle('espera', !serv);
    $('#p-voce').classList.toggle('espera', !quando);
  }

  function erroCampo(id, msg) {
    const i = $('#' + id), e = i.parentElement.querySelector('em');
    e.textContent = msg || ''; e.hidden = !msg; e.id = 'erro-' + id;
    if (msg) { i.setAttribute('aria-invalid', 'true'); i.setAttribute('aria-describedby', e.id); } else { i.removeAttribute('aria-invalid'); i.removeAttribute('aria-describedby'); }
    return !msg;
  }
  function confere() {
    const n = $('#nome').value.trim(), f = $('#whatsapp').value.replace(/\D/g, ''), m = $('#email').value.trim();
    const ok = [erroCampo('nome', n.split(/\s+/).length < 2 ? 'Escreva nome e sobrenome.' : ''),
      erroCampo('whatsapp', f.length === 11 && f[2] === '9' ? '' : 'Use DDD e 9 números, como 81 99999-0000.'),
      erroCampo('email', /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m) ? '' : 'Confira o e-mail. A confirmação vai para ele.')];
    const ruim = ['nome', 'whatsapp', 'email'][ok.indexOf(false)];
    if (ruim) $('#' + ruim).focus();
    return !ruim;
  }

  async function envia(ev) {
    ev.preventDefault();
    const b = $('#pagar'), av = $('#aviso'); av.hidden = true;
    if (b.disabled || !confere()) return;
    b.disabled = true; b.textContent = 'Guardando seu horário…';
    try {
      const a = await chama('/reservar', { servico_id: pedido.serv.id, extras: pedido.extras.map((x) => x.id), profissional_id: pedido.prof || null, data: pedido.quando.data, hora: pedido.quando.hora,
        nome: $('#nome').value, whatsapp: $('#whatsapp').value, email: $('#email').value.trim(), obs: $('#obs').value });
      if (DEMO) { abreHorario(a); return; }
      guarda.poe(a.token);
      location.href = a.pagar_url;
    } catch (e) {
      av.textContent = e.message; av.hidden = false;
      if (e.status === 409) { pedido.quando = null; await cal.atualiza(); $('#p-hora h3').focus(); }
      resumo();
    }
  }

  function montaServicos() {
    const linha = (x, tipo) => '<label class="serv"><input type="' + tipo + '" name="' + tipo + '" value="' + h(x.id) + '">' + HRI.icone(HRI.qual(x.name)[2]) + '<span><strong>' + h(x.name) + '</strong>' + (x.description ? '<small>' + h(x.description) + '</small>' : '') + '</span><span class="preco">' + brl(x.price) + '<small>' + tempo(x.duration_min) + '</small></span></label>';
    const pr = info.servicos.filter((x) => x.category !== 'extra'), ex = info.servicos.filter((x) => x.category === 'extra');
    // Cílios e unhas em abas; dentro de cada uma, os grupos da tabela de preços
    const abas = new Map(), ordem = ['Tufinhos', 'Extensões fio a fio', 'Aplicação e banho', 'Manutenção', 'Esmaltação', 'Outros'];
    pr.forEach((x) => { const [aba, grupo] = HRI.qual(x.name); if (!abas.has(aba)) abas.set(aba, new Map()); const g = abas.get(aba); if (!g.has(grupo)) g.set(grupo, []); g.get(grupo).push(x); });
    const nomes = ['Cílios', 'Unhas', 'Outros'].filter((n) => abas.has(n));
    $('#servicos').innerHTML = (nomes.length > 1 ? '<div class="abas" role="group" aria-label="Tipo de serviço">' + nomes.map((n, i) => '<button type="button" aria-pressed="' + !i + '">' + n + '</button>').join('') + '</div>' : '') +
      nomes.map((n, i) => '<div class="painel"' + (i ? ' hidden' : '') + '>' + [...abas.get(n)].sort((a, b) => ordem.indexOf(a[0]) - ordem.indexOf(b[0])).map(([g, l]) => '<h4>' + g + '</h4>' + l.sort((a, b) => a.price - b.price).map((x) => linha(x, 'radio')).join('')).join('') + '</div>').join('') +
      (ex.length ? '<p class="sub">Quer acrescentar algo?</p>' + ex.map((x) => linha(x, 'checkbox')).join('') : '');
    const bs = $$('.abas button');
    bs.forEach((b, i) => { b.onclick = () => { bs.forEach((y, k) => y.setAttribute('aria-pressed', k === i)); $('.abas').style.setProperty('--a', i); $$('.painel').forEach((y, k) => { y.hidden = k !== i; }); }; });
    $('#servicos').onchange = () => {
      const ids = $$('#servicos :checked').map((i) => i.value);
      const primeiro = !pedido.serv;
      pedido.serv = pr.find((x) => ids.includes(x.id)) || null; pedido.extras = ex.filter((x) => ids.includes(x.id)); pedido.quando = null;
      resumo();
      if (pedido.serv) { cal.recomeca(); if (primeiro) $('#p-hora').scrollIntoView({ block: 'nearest' }); }
    };
    if (info.profissionais.length > 1) {
      const q = $('#quem'); q.hidden = false;
      q.innerHTML = [{ id: '', nome: 'Quem estiver livre' }, ...info.profissionais].map((p, i) => '<label><input type="radio" name="quem" value="' + h(p.id) + '"' + (i ? '' : ' checked') + '>' + h(p.nome) + '</label>').join('');
      q.onchange = () => { pedido.prof = $(':checked', q).value; pedido.quando = null; resumo(); cal.recomeca(); };
    }
  }

  async function proximoLivre() {
    const s = info.servicos.find((x) => x.category !== 'extra'); if (!s) return;
    const r = await chama('/horarios?' + new URLSearchParams({ servico: s.id, de: hoje(), n: 14 })), d = r.dias.find((x) => x.horas.length);
    if (d) $('#perola').innerHTML = '<span>Próximo horário</span><b>' + d.horas[0] + '</b><span>' + h(diaCurto(d.data)) + '</span>';
  }

  // ---------- Meu horário ----------
  const zap = (t) => { const n = String((info && info.whatsapp) || C.whatsapp || '').replace(/\D/g, ''); return n ? 'https://wa.me/' + (n.length <= 11 ? '55' + n : n) + (t ? '?text=' + encodeURIComponent(t) : '') : ''; };
  function ics(a) {
    const f = (x) => x.toISOString().replace(/[-:]|\.\d{3}/g, ''), ini = new Date(a.data + 'T' + a.hora + ':00-03:00'), e = (t) => String(t || '').replace(/([,;\\])/g, '\\$1');
    const t = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//vitrinezap//hosanaraquel//PT', 'BEGIN:VEVENT', 'UID:' + a.token.slice(0, 12) + '@vitrinezaphub.com.br', 'DTSTAMP:' + f(new Date()), 'DTSTART:' + f(ini), 'DTEND:' + f(new Date(+ini + a.duracao * 6e4)),
      'SUMMARY:' + e(a.servico + ' com ' + a.profissional), 'LOCATION:' + e(a.endereco), 'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', 'DESCRIPTION:' + e(a.servico), 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([t], { type: 'text/calendar' })); l.download = 'horario-hosana-raquel.ics'; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 5e3);
  }
  const TEXTO = {
    aguardando_pagamento: () => ['Falta só o pagamento', ''],
    confirmado: (a) => [a.vou ? 'Combinado, ' + a.nome + '!' : 'Horário confirmado', a.vou ? 'A Hosana já sabe que você vem.' : 'Está tudo certo, ' + a.nome + '. A confirmação também vai para o seu e-mail' + (C.avisoWhats ? ' e WhatsApp' : '') + '.'],
    pago_sem_horario: (a) => ['Escolha um novo horário', a.nome + ', seu pagamento entrou depois do prazo e o horário já tinha sido ocupado. O valor está guardado para o próximo que você escolher.'],
    expirado: () => ['A reserva venceu', 'O pagamento não entrou a tempo e o horário voltou para a agenda. Se você já pagou, espere um minuto: esta página se atualiza sozinha.'],
    cancelado: () => ['Horário cancelado', 'Este horário não está mais marcado.'],
    concluido: (a) => ['Obrigada pela visita, ' + a.nome, 'Quando quiser voltar, a agenda está aberta.'],
  };
  let tique, espia;
  function limpaRelogios() { clearInterval(tique); clearTimeout(espia); }

  function abreHorario(a, msg) {
    limpaRelogios();
    const L = $('#lugar'), [tit, txt] = TEXTO[a.estado](a), B = [];
    if (!HORARIO) { $('#inicio').hidden = true; L.hidden = false; }
    if (a.estado === 'aguardando_pagamento') B.push('<button type="button" class="bt" data-a="pagar">Pagar ' + brl(a.valor) + '</button>');
    if (a.estado === 'confirmado') { if (!a.vou) B.push('<button type="button" class="bt" data-a="vou">Avisar que eu vou</button>'); B.push('<button type="button" class="bt leve" data-a="ics">Pôr na minha agenda</button>'); if (a.pode_remarcar) B.push('<button type="button" class="bt leve" data-a="troca">Remarcar</button>'); }
    if (['expirado', 'cancelado', 'concluido'].includes(a.estado)) B.push('<button type="button" class="bt" data-a="novo">Marcar outro horário</button>');
    const z = zap('Oi, Hosana! Sou ' + a.nome + ', sobre o meu horário de ' + a.servico + ' em ' + a.data.split('-').reverse().join('/') + ', às ' + a.hora + '.');
    if (z) B.push('<a class="bt leve" href="' + h(z) + '" target="_blank" rel="noopener">Falar no WhatsApp</a>');
    if (DEMO && a.estado === 'confirmado') B.push('<button type="button" class="bt leve" data-a="novo">Voltar ao site</button>');
    const l = [['Serviço', a.servico], ['Com', a.profissional], ...(a.estado === 'pago_sem_horario' ? [] : [['Dia', diaLongo(a.data)], ['Horário', a.hora + ', ' + tempo(a.duracao)]]), ['Valor', brl(a.valor) + (a.pago ? ', pago' : '')], ...(a.endereco ? [['Endereço', a.endereco]] : [])];
    L.innerHTML = '<div class="col"><article class="bilhete"><img src="' + RAIZ + 'fotos/simbolo.svg" alt="" width="64" height="64"><h1 tabindex="-1">' + h(tit) + '</h1><p class="txt">' + (a.estado === 'aguardando_pagamento' ? h(a.nome) + ', seu horário está guardado por mais <span id="relogio"></span>.' : h(txt).replace('e-mail', '<span class="nq">e-mail</span>')) + '</p><dl>' +
      l.map(([x, y]) => '<div><dt>' + x + '</dt><dd>' + h(y) + '</dd></div>').join('') + '</dl><div class="acoes">' + B.join('') + '</div><p class="aviso" role="alert"' + (msg ? '' : ' hidden') + '>' + h(msg) + '</p><div class="troca" hidden></div></article></div>';
    window.scrollTo(0, 0); $('h1', L).focus({ preventScroll: true });
    const av = $('.aviso', L);
    const faz = async (b, f) => { b.disabled = true; av.hidden = true; try { await f(); } catch (e) { av.textContent = e.message; av.hidden = false; b.disabled = false; } };
    const acao = { pagar: (b) => (DEMO ? faz(b, async () => abreHorario(await chama('/h/' + a.token + '/pagar', {}))) : (location.href = a.pagar_url)),
      vou: (b) => faz(b, async () => abreHorario(await chama('/h/' + a.token + '/vou', {}))), ics: () => ics(a), troca: () => remarca(a), novo: () => { if (HORARIO) location.href = '../#marcar'; else volta(); } };
    $('.acoes', L).onclick = (e) => { const b = e.target.closest('[data-a]'); if (b) acao[b.dataset.a](b); };
    if (a.estado === 'pago_sem_horario') remarca(a);
    if (a.estado === 'aguardando_pagamento') {
      const conta = () => { const s = Math.max(0, Math.round((new Date(a.reserva_ate) - Date.now()) / 1000)), r = $('#relogio'); if (r) r.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); if (!s) { clearInterval(tique); if (!DEMO) recarrega(a); } };
      conta(); tique = setInterval(conta, 1000);
    }
    if (!DEMO && ['aguardando_pagamento', 'expirado'].includes(a.estado)) espia = setTimeout(() => recarrega(a), 6000);
  }
  // O aviso da InfinitePay pode chegar uns segundos depois da cliente: a página confere sozinha.
  let vezes = 0;
  async function recarrega(a) {
    if (++vezes > 60) return;
    try { const n = await chama('/h/' + a.token); if (n.estado !== a.estado) return abreHorario(n); } catch { /* tenta de novo */ }
    clearTimeout(espia); espia = setTimeout(() => recarrega(a), 6000);
  }
  function remarca(a) {
    const t = $('.troca'); t.hidden = false;
    t.innerHTML = '<h3>Escolha o novo horário</h3><div></div><button type="button" class="bt" disabled>Confirmar novo horário</button>';
    const b = $(':scope>.bt', t); let q = null;
    const c = calendario($('div', t), 'troca', () => ({ servico: a.servico_id, ...(a.extras.length ? { extras: a.extras.join(',') } : {}), ...(a.profissional_id ? { profissional: a.profissional_id } : {}), ...(a.unidade_id ? { unidade: a.unidade_id } : {}) }), (x) => { q = x; b.disabled = !x; });
    b.onclick = async () => {
      b.disabled = true; const av = $('.bilhete>.aviso'); av.hidden = true;
      try { abreHorario(await chama('/h/' + a.token + '/remarcar', q)); } catch (e) { av.textContent = e.message; av.hidden = false; c.atualiza(); }
    };
    c.recomeca(); t.scrollIntoView({ block: 'start' });
  }
  function volta() {
    limpaRelogios(); $('#lugar').hidden = true; $('#inicio').hidden = false;
    pedido.quando = null; resumo(); if (pedido.serv) cal.atualiza(); $('#marcar').scrollIntoView();
  }

  function falha(m, tentar) {
    const L = $('#lugar');
    L.innerHTML = '<div class="col"><article class="bilhete"><h1>' + h(tentar ? 'Ainda não deu para abrir' : 'Horário não encontrado') + '</h1><p class="txt">' + h(m) + '</p><div class="acoes">' + (tentar ? '<button type="button" class="bt" onclick="location.reload()">Tentar de novo</button>' : '') + '<a class="bt leve" href="../">Ir para o site</a></div></article></div>';
  }

  // ---------- Início ----------
  function contatos() {
    const z = zap('Oi, Hosana! Vim pelo site.');
    $$('[data-zap]').forEach((a) => { a.hidden = !z; if (z) a.href = z; });
    const poe = (k, v) => $$('[data-t=' + k + ']').forEach((e) => { e.textContent = v; });
    $$('[data-t=canal]').forEach((e) => { e.innerHTML = ', no ' + (C.avisoWhats ? 'WhatsApp e no ' : 'seu ') + '<span class="nq">e-mail</span>'; });
    if (!info) return;
    poe('reserva', info.reserva_min); poe('remarca', info.remarca_ate_h);
    poe('endereco', (info.unidades[0] || {}).endereco || ''); poe('funciona', info.horario || '');
  }

  async function comeca() {
    $('#demo').hidden = !DEMO; contatos();
    if (HORARIO) {
      const q = new URLSearchParams(location.search), nsu = q.get('order_nsu'), t = q.get('h') || guarda.le();
      $('#lugar').innerHTML = '<div class="col"><article class="bilhete">' + HRI.ANEL + '<h1>' + (nsu ? 'Conferindo o pagamento…' : 'Abrindo seu horário…') + '</h1></article></div>';
      chama('').then((i) => { info = i; contatos(); }).catch(() => {});
      try {
        const a = nsu ? await chama('/confirmar', { order_nsu: nsu, transaction_nsu: q.get('transaction_nsu') || q.get('transaction_id'), slug: q.get('slug') || q.get('invoice_slug') }) : t ? await chama('/h/' + encodeURIComponent(t)) : null;
        if (!a) return falha('Abra o link que está no e-mail de confirmação.');
        guarda.poe(a.token); history.replaceState(null, '', '?h=' + a.token); // tira os dados do pagamento do endereço
        abreHorario(a);
      } catch (e) { falha(e.message, e.status !== 404); }
      return;
    }
    cal = calendario($('#agenda'), 'marca', consulta, (x) => { pedido.quando = x; resumo(); });
    resumo();
    $('#fluxo').onsubmit = envia;
    $('#perola').onclick = () => $('#marcar').scrollIntoView();
    $('#whatsapp').oninput = (e) => { let v = e.target.value.replace(/\D/g, ''); if (v.length > 11 && v.startsWith('55')) v = v.slice(2); v = v.slice(0, 11); if (e.target.selectionStart === e.target.value.length) e.target.value = v.length > 7 ? v.slice(0, 2) + ' ' + v.slice(2, 7) + '-' + v.slice(7) : v.length > 2 ? v.slice(0, 2) + ' ' + v.slice(2) : v; };
    try {
      info = await chama(''); contatos();
      if (!info.servicos.length || !info.pagamento) {
        const z = zap('Oi, Hosana! Quero marcar um horário.');
        $('#servicos').innerHTML = '<p>A agenda pelo site ainda não abriu.' + (z ? ' <a href="' + h(z) + '">Marque pelo WhatsApp</a>.' : '') + '</p>'; return;
      }
      montaServicos(); proximoLivre().catch(() => {});
    } catch (e) {
      $('#servicos').innerHTML = '<p role="alert">' + h(e.message) + '</p><p class="acoes"><button type="button" class="bt leve">Tentar de novo</button></p>';
      $('#servicos button').onclick = () => comeca();
    }
  }
  comeca();
})();
