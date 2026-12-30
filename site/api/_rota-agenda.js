// Agenda pública e painel dos sites de agendamento. /api/agenda/?a=apelido&r=rota (o vercel.json leva a /api/assinar?rota=agenda, por causa do limite de 12 funções)
// Cliente: r='' (catálogo e trechos livres), reservar, confirmar, aviso (InfinitePay), h/{token}[/vou|/remarcar]
// Dona, com login: r=painel (GET lê, PUT salva os ajustes), painel/marcar, painel/cancelar, painel/bloquear, painel/liberar
import crypto from 'node:crypto';
import { cors, responde, corpo, semente, lojaDoToken, confere, mandaEmails, SITE, APELIDO } from './_lib.js';
import { h, brl } from './_emails.js';
import { DIAS, RESERVA_MIN, REMARCA_H, Erro, le, altera, hoje, soma, min, dataOk, livres, cabe, ocupa, limpaConfig, publica } from './_agenda.js';

const txt = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const dm = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
const primeiro = (n) => n.split(' ')[0];
const idNovo = () => crypto.randomBytes(9).toString('hex');

// Freio simples por endereço (vale por instância; o limite por WhatsApp, abaixo, vale sempre)
const vezes = new Map();
function freio(req, k, max, seg) {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || '-', c = k + ip, t = Date.now(), l = (vezes.get(c) || []).filter((x) => t - x < seg * 1000);
  if (l.length >= max) throw new Erro(429, 'Muitas tentativas seguidas. Espere um pouco ou chame no WhatsApp.');
  l.push(t); vezes.set(c, l); if (vezes.size > 5000) vezes.clear();
}

function email(s, x, titulo, texto, botao, extra = []) {
  const l = [['Serviço', x.servico], ['Dia', dm(x.data) + '/' + x.data.slice(0, 4)], ['Horário', x.hora], ['Valor', brl(Math.round(x.valor * 100)) + (x.pago ? ', pago' : '')], ...(s.c.endereco ? [['Endereço', s.c.endereco]] : []), ...extra];
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${h(titulo)}</title></head><body style="margin:0;background:#FAEEEC"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-family:Outfit,'Segoe UI',Arial,sans-serif;font-size:16px;color:#3D1A21"><tr><td align="center" style="padding:28px 14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:20px"><tr><td style="padding:34px 28px">
<p style="margin:0 0 18px;font-size:18px;color:${s.cor}">${h(s.nome)}</p><h1 style="margin:0 0 12px;font-size:27px;line-height:1.2;font-weight:normal">${h(titulo)}</h1><p style="margin:0;line-height:1.5">${h(texto)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0;border-top:1px solid #E8CBC8;border-bottom:1px solid #E8CBC8">${l.map(([a, b]) => `<tr><td style="padding:9px 12px 9px 0;color:#75454C;vertical-align:top">${h(a)}</td><td style="padding:9px 0;text-align:right">${h(b)}</td></tr>`).join('')}</table>
${botao ? `<a href="${h(botao[1])}" style="display:inline-block;background:${s.cor};color:#fff;text-decoration:none;padding:15px 28px;border-radius:999px">${h(botao[0])}</a>` : ''}</td></tr></table></td></tr></table></body></html>`;
}
const enderecos = (s, x) => ({ ver: s.site + 'horario/?h=' + x.token, painel: s.site + 'painel/' });
// O e-mail nunca derruba a marcação. Devolve se a mensagem da cliente saiu.
async function avisa(s, x, tipo) {
  const u = enderecos(s, x), l = [], fim = `, ${dm(x.data)} às ${x.hora}`;
  const T = { marcado: ['Seu horário está confirmado', `Oi, ${primeiro(x.nome)}! Está tudo certo. Se precisar mudar o dia, dá para remarcar pelo link até ${REMARCA_H} horas antes.`, 'Ver meu horário'], remarcado: ['Seu horário foi remarcado', `Oi, ${primeiro(x.nome)}! O novo horário está confirmado.`, 'Ver meu horário'],
    cancelado: ['Seu horário foi cancelado', `Oi, ${primeiro(x.nome)}. Este horário não está mais marcado. Se quiser outro dia, é só escolher no site.`, 'Escolher outro horário'], sem: ['Escolha um novo horário', 'Seu pagamento entrou depois do prazo da reserva e o horário já tinha sido ocupado. O valor está guardado: é só escolher outro horário.', 'Escolher horário'] }[tipo];
  if (x.email) l.push({ para: x.email, assunto: T[0] + (tipo === 'sem' ? '' : fim), html: email(s, x, T[0], T[1], [T[2], tipo === 'cancelado' ? s.site : u.ver]), responder: s.c.email || undefined });
  if (s.c.email && tipo !== 'cancelado') {
    const D = { marcado: 'Novo horário', remarcado: 'Horário remarcado', sem: 'Pagou e precisa de outro horário' }[tipo];
    l.push({ para: s.c.email, assunto: D + ': ' + x.nome + fim, html: email(s, x, D, x.nome + ', WhatsApp ' + x.whatsapp + '.', ['Abrir o painel', u.painel], x.obs ? [['Observação', x.obs]] : []), responder: x.email || undefined });
  }
  if (!l.length) return false;
  try { await mandaEmails(l, 'agenda-' + tipo + '-' + x.id + '-' + x.data + x.hora.replace(':', '')); return true; } catch (e) { console.error('agenda e-mail', e.message); return false; }
}

async function linkPagamento(s, x) {
  const r = await fetch('https://api.checkout.infinitepay.io/links', { method: 'POST', signal: AbortSignal.timeout(9000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
    handle: s.c.tag, items: [{ description: (x.servico + ', ' + dm(x.data) + ' ' + x.hora).slice(0, 100), price: Math.round(x.valor * 100), quantity: 1 }], order_nsu: 'ag-' + x.id,
    redirect_url: s.site + 'horario/', webhook_url: SITE + '/api/agenda/?a=' + s.a + '&r=aviso', customer: { name: x.nome, email: x.email } }) }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : {}, url = j.url || j.link || j.checkout_url || (j.data && (j.data.url || j.data.link));
  if (!r || !r.ok || !/^https:\/\//.test(url || '')) { console.error('agenda infinitepay', r && r.status, j.error); throw new Erro(502, 'Não deu para abrir o pagamento agora. Tente de novo ou chame no WhatsApp.'); }
  return url;
}

// Quem diz se pagou é a InfinitePay, não o endereço da página nem o aviso.
async function pagou(s, b) {
  const nsu = String(b.order_nsu || ''), tr = txt(b.transaction_nsu || b.transaction_id, 120), slug = txt(b.slug || b.invoice_slug, 120);
  const acha = (d) => d.horarios.find((y) => 'ag-' + y.id === nsu);
  let { d } = await le(s.a, s.inicial), x = acha(d);
  if (!x || !x.tag) throw new Erro(404, 'Não encontramos esse pagamento. Confira o link.');
  if (x.pago || !tr || !slug) return x;
  const j = await confere(x.tag, { order_nsu: nsu, transaction_nsu: tr, slug }).catch(() => null);
  if (!j) return x;
  if (!(Number(j.amount) >= Math.round(x.valor * 100))) { console.error('agenda: valor pago menor', nsu); return x; }
  let tipo;
  x = await altera(s.a, s.inicial, (d) => {
    const y = acha(d); tipo = null; if (!y) throw new Erro(404, 'Não encontramos esse pagamento.');
    if (y.pago) return y;
    Object.assign(y, { pago: true, transacao: tr });
    if (y.st === 'cancelado') { tipo = 'sem'; y.semHorario = true; } // cancelado enquanto pagava: a cliente escolhe outro
    else if (ocupa(y) || cabe(d, y.data, y.hora, y.duracao, y.id)) { y.st = 'marcado'; tipo = 'marcado'; } else { y.semHorario = true; tipo = 'sem'; }
    return y;
  });
  if (tipo) await avisa(s, x, tipo);
  return x;
}

function pessoa(b, exigeEmail) {
  const nome = txt(b.nome, 80), fone = String(b.whatsapp || '').replace(/\D/g, '').replace(/^55(?=\d{11}$)/, ''), em = txt(b.email, 120).toLowerCase();
  if (exigeEmail && nome.split(' ').length < 2) throw new Erro(400, 'Escreva nome e sobrenome.');
  if (!nome) throw new Erro(400, 'Escreva o nome da cliente.');
  if ((exigeEmail || fone) && !(fone.length === 11 && fone[2] === '9')) throw new Erro(400, 'Confira o WhatsApp: DDD e 9 números.');
  if ((exigeEmail || em) && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(em)) throw new Erro(400, 'Confira o e-mail.');
  return { nome, whatsapp: fone, email: em, obs: txt(b.obs, 300) };
}
const acha = (d, token) => { const x = String(token || '').length >= 24 && d.horarios.find((y) => y.token === token); if (!x) throw new Erro(404, 'Não encontramos esse horário. Confira o link.'); return x; };

async function rota(req, res, s, r) {
  const b = corpo(req), post = req.method === 'POST', L = (f) => altera(s.a, s.inicial, f), ver = (x) => publica(x, { ...s.c, nome: s.nome });
  if (r === '' && req.method === 'GET') {
    const { d } = await le(s.a, s.inicial), c = d.config;
    // Quem acabou de perder um horário pede com &fresco=1; os outros dividem a mesma resposta por alguns segundos.
    if (!req.query.fresco) { res.setHeader('Cache-Control', 'no-cache'); res.setHeader('Vercel-CDN-Cache-Control', 'max-age=30, stale-while-revalidate=30'); }
    return { nome: s.nome, whatsapp: c.whatsapp, aberta: c.aberta, paga_site: c.pagaSite, reserva_min: RESERVA_MIN, remarca_ate_h: REMARCA_H, dias: DIAS, unidades: [{ id: 'u', nome: s.nome, endereco: c.endereco }], profissionais: [{ id: '', nome: s.nome }],
      servicos: c.servicos.filter((x) => x.ativo).map((x) => ({ id: x.id, name: x.nome, description: '', price: x.preco, duration_min: x.duracao, category: 'principal' })),
      livres: c.aberta ? Object.fromEntries(Array.from({ length: DIAS + 1 }, (_, i) => soma(hoje(), i)).map((x) => [x, livres(d, x)]).filter((x) => x[1].length)) : {} };
  }
  if (r === 'reservar' && post) {
    freio(req, 'r', 12, 3600);
    const p = pessoa(b, true); if (!dataOk(b.data) || isNaN(min(b.hora))) throw new Erro(400, 'Escolha o dia e a hora.');
    if (b.site) throw new Erro(400, 'Confira os dados.'); // campo invisível, só robô preenche
    let paga;
    let x = await L((d) => {
      const c = d.config, sv = c.servicos.find((y) => y.id === b.servico_id && y.ativo);
      if (!c.aberta) throw new Erro(400, 'A agenda pelo site está fechada agora. Chame no WhatsApp para marcar.');
      if (!sv) throw new Erro(404, 'Esse serviço não está mais disponível. Atualize a página.');
      if (d.horarios.filter((y) => y.origem === 'site' && y.whatsapp === p.whatsapp && ocupa(y) && y.data >= hoje()).length >= 3) throw new Erro(400, 'Você já tem três horários marcados. Para marcar mais um, chame no WhatsApp.');
      if (!cabe(d, b.data, b.hora, sv.duracao)) throw new Erro(409, 'Esse horário acabou de ser ocupado. Escolha outro.');
      paga = c.pagaSite && c.tag;
      const y = { id: idNovo(), token: crypto.randomBytes(24).toString('base64url'), ...p, sid: sv.id, servico: sv.nome, valor: sv.preco, duracao: sv.duracao, data: b.data, hora: b.hora, origem: 'site', criado: new Date().toISOString(),
        ...(paga ? { st: 'espera', tag: c.tag, ate: new Date(Date.now() + RESERVA_MIN * 6e4).toISOString() } : { st: 'marcado' }) };
      s.c = c; d.horarios.push(y); return y;
    });
    if (paga) {
      let url; try { url = await linkPagamento(s, x); } catch (e) { await L((d) => { d.horarios = d.horarios.filter((y) => y.id !== x.id); }); throw e; } // sem link, o horário volta a ficar livre
      x = await L((d) => { const y = d.horarios.find((z) => z.id === x.id); y.url = url; return y; });
    } else await avisa(s, x, 'marcado');
    return ver(x);
  }
  if (r === 'confirmar' && post) { freio(req, 'c', 60, 600); return ver(await pagou(s, b)); }
  if (r === 'aviso' && post) { const x = await pagou(s, b); if (!x.pago) throw new Erro(400, 'Pagamento ainda não confirmado.'); return { ok: true }; } // 400 faz a InfinitePay reenviar
  const m = r.match(/^h\/([\w-]{24,60})(?:\/(vou|remarcar))?$/);
  if (m && !m[2]) return ver(acha((await le(s.a, s.inicial)).d, m[1]));
  if (m && post && m[2] === 'vou') return ver(await L((d) => { const x = acha(d, m[1]); if (x.st !== 'marcado') throw new Erro(400, 'Este horário não está mais marcado.'); x.vou = true; return x; }));
  if (m && post) {
    if (!dataOk(b.data) || isNaN(min(b.hora))) throw new Erro(400, 'Escolha o dia e a hora.');
    const x = await L((d) => {
      const y = acha(d, m[1]); s.c = d.config;
      if (!ver(y).pode_remarcar) throw new Erro(400, `Pelo site dá para remarcar até ${REMARCA_H} horas antes. Chame no WhatsApp.`);
      if (!y.semHorario && y.data === b.data && y.hora === b.hora) throw new Erro(400, 'Escolha um dia ou horário diferente.');
      if (!cabe(d, b.data, b.hora, y.duracao, y.id)) throw new Erro(409, 'Esse horário acabou de ser ocupado. Escolha outro.');
      Object.assign(y, { data: b.data, hora: b.hora, st: 'marcado' }); delete y.semHorario; delete y.vou; return y;
    });
    await avisa(s, x, 'remarcado'); return ver(x);
  }

  if (r === 'autoteste' && process.env.VERCEL_ENV !== 'production') {
    const N = await import('blob-novo'), log = [], t0 = Date.now(), p = 'agenda-teste/diag/' + (req.query.k || 'x') + '.bin';
    const T = async (n, f) => { const t = Date.now(); try { const x = await Promise.race([f(), new Promise((_, no) => setTimeout(() => no(new Error('demorou')), 4000))]); log.push([n, Date.now() - t, x]); return x; } catch (e) { log.push([n, Date.now() - t, e.name + ': ' + e.message.slice(0, 200)]); } };
    const O = { access: 'public', addRandomSuffix: false, contentType: 'application/octet-stream', cacheControlMaxAge: 60 };
    const G = (o) => async () => { const x = await N.get(p, { access: 'public', ...o }); return x && [x.blob.etag, await new Response(x.stream).text()]; };
    await T('get vazio', G({ useCache: false }));
    const w1 = await T('put 1', async () => (await N.put(p, Buffer.from('um'), { ...O, allowOverwrite: false })).etag);
    await T('put repetido', async () => (await N.put(p, Buffer.from('dois'), { ...O, allowOverwrite: false })).etag);
    await T('get sem cache', G({ useCache: false }));
    await T('head', async () => (await N.head(p)).etag);
    const w2 = await T('put ifMatch certo', async () => (await N.put(p, Buffer.from('tres'), { ...O, ifMatch: w1 })).etag);
    await T('get sem cache', G({ useCache: false }));
    await T('put ifMatch velho', async () => (await N.put(p, Buffer.from('quatro'), { ...O, ifMatch: w1 })).etag);
    return { log, ms: Date.now() - t0 };
  }
  // ---------- Painel da dona ----------
  if (!/^painel(\/|$)/.test(r)) throw new Erro(404, 'Endereço não encontrado.');
  res.setHeader('Cache-Control', 'no-store');
  if (lojaDoToken(req) !== s.a) throw new Erro(401, 'Entre de novo no painel.');
  const tudo = (d) => ({ config: d.config, bloqueios: d.bloqueios, horarios: d.horarios.filter((x) => x.st !== 'espera' || ocupa(x) || x.pago).map(({ token, url, transacao, tag, ...x }) => ({ ...x, link: s.site + 'horario/?h=' + token })).sort((x, y) => (x.data + x.hora < y.data + y.hora ? -1 : 1)) });
  if (r === 'painel' && req.method === 'GET') return tudo((await le(s.a, s.inicial)).d);
  if (r === 'painel' && req.method === 'PUT') return L((d) => { d.config = limpaConfig(b, d.config); return tudo(d); });
  if (r === 'painel/marcar' && post) {
    const p = pessoa(b, false); if (!dataOk(b.data) || b.data < hoje() || isNaN(min(b.hora))) throw new Erro(400, 'Confira o dia e a hora.');
    let novo;
    const t = await L((d) => {
      const sv = d.config.servicos.find((y) => y.id === b.servico_id); if (!sv) throw new Erro(400, 'Escolha o serviço.');
      const i = min(b.hora), f = i + sv.duracao; // a dona pode marcar fora do expediente, mas não em cima de outra cliente
      if (f > 1440) throw new Erro(400, 'Esse horário passa da meia-noite.');
      const bate = d.horarios.find((y) => y.data === b.data && ocupa(y) && min(y.hora) < f && min(y.hora) + y.duracao > i);
      if (bate) throw new Erro(409, `Nesse horário já está marcada ${primeiro(bate.nome)}, às ${bate.hora}.`);
      s.c = d.config; novo = { id: idNovo(), token: crypto.randomBytes(24).toString('base64url'), ...p, sid: sv.id, servico: sv.nome, valor: sv.preco, duracao: sv.duracao, data: b.data, hora: b.hora, origem: 'painel', st: 'marcado', criado: new Date().toISOString() };
      d.horarios.push(novo); return tudo(d);
    });
    const dona = s.c.email; s.c = { ...s.c, email: '' }; await avisa(s, novo, 'marcado'); s.c.email = dona; return t;
  }
  if (r === 'painel/cancelar' && post) {
    let x; const t = await L((d) => { x = d.horarios.find((y) => y.id === b.id); if (!x) throw new Erro(404, 'Esse horário não existe mais.'); x.st = 'cancelado'; delete x.semHorario; s.c = d.config; return tudo(d); });
    if (b.avisar && x.data >= hoje()) await avisa(s, x, 'cancelado'); return t;
  }
  if (r === 'painel/bloquear' && post) {
    const i = b.dia ? 0 : min(b.ini), f = b.dia ? 1440 : min(b.fim); if (!dataOk(b.data) || b.data < hoje() || !(f > i)) throw new Erro(400, 'Confira o dia e os horários.');
    return L((d) => { if (d.bloqueios.length >= 300) throw new Erro(400, 'Bloqueios demais. Libere alguns antes.'); d.bloqueios.push({ id: idNovo(), data: b.data, ini: i, fim: f, motivo: txt(b.motivo, 60) }); d.bloqueios.sort((x, y) => (x.data < y.data ? -1 : x.data > y.data ? 1 : x.ini - y.ini)); return tudo(d); });
  }
  if (r === 'painel/liberar' && post) return L((d) => { d.bloqueios = d.bloqueios.filter((x) => x.id !== b.id); return tudo(d); });
  throw new Erro(404, 'Endereço não encontrado.');
}

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    const a = String((req.query || {}).a || ''), r = String((req.query || {}).r || '').replace(/^\/+|\/+$/g, ''), loja = APELIDO.test(a) ? await semente(a) : null;
    res.setHeader('Cache-Control', 'no-store');
    if (!loja || !loja.agenda) throw new Erro(404, 'Agenda não encontrada.');
    const inicial = { aberta: false, semana: [[], [], [], [], [], [], []], email: '', tag: '', pagaSite: false, endereco: '', whatsapp: loja.whatsapp.replace(/^55/, ''), servicos: loja.agenda.map(([nome, preco, duracao], i) => ({ id: 's' + i, nome, preco, duracao, ativo: true })) };
    const s = { a, inicial, nome: loja.nome, cor: loja.cor || '#8C434B', site: SITE + '/' + a + '/', c: inicial };
    if (r && !r.startsWith('painel') && r !== 'reservar') s.c = (await le(a, inicial)).d.config;
    return responde(res, 200, await rota(req, res, s, r));
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    if (!(e instanceof Erro)) { console.error('agenda', e); return responde(res, 500, { erro: 'A agenda não respondeu agora. Tente de novo em instantes.' }); }
    return responde(res, e.status, { erro: e.message });
  }
}
