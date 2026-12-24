// Funções comuns da API da Vitrinezap: dados das lojas no Vercel Blob, contas e sessão.
import { put, head, list, del } from '@vercel/blob';
import { readFile } from 'node:fs/promises';
import crypto from 'node:crypto';
import { calcula, explica } from './_planos.js';

export const APELIDO = /^[a-z0-9](?:[a-z0-9-]{0,40}[a-z0-9])?$/;

export function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
}

export function responde(res, status, corpo) {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(corpo));
}

export function corpo(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body || '{}'); } catch { return {}; }
}

export async function semente(a) {
  try {
    const txt = await readFile(new URL('./_lojas/' + a + '.json', import.meta.url), 'utf8');
    return JSON.parse(txt);
  } catch { return null; }
}

// Dados completos (com o hash do convite) — só para uso interno.
export async function dadosInternos(a) {
  if (!APELIDO.test(a || '')) return null;
  try {
    const b = await head('lojas/' + a + '/dados.json');
    const r = await fetch(b.url + '?t=' + Date.now(), { cache: 'no-store' });
    if (r.ok) return await r.json();
  } catch { /* ainda não salvo: usa a semente */ }
  return semente(a);
}

// Logo do cadastro da loja; quem tem página própria (psicólogas) usa o ícone do site.
export const logoDoSite = (a, d) => (!d ? '' : /^https:\/\//.test(d.logo || '') ? d.logo : '/clientes/' + a + '/' + (d.logo || 'fotos/icone.png'));

export function publico(d) {
  if (!d) return d;
  const { conviteHash, ...resto } = d;
  return resto;
}

export async function salvaDados(a, d) {
  await put('lojas/' + a + '/dados.json', JSON.stringify(publico(d)), {
    access: 'public', addRandomSuffix: false, allowOverwrite: true,
    contentType: 'application/json', cacheControlMaxAge: 60,
  });
}

// Contas: um arquivo por loja com nome imprevisível (sufixo aleatório), achado só pelo servidor.
export async function conta(a) {
  const { blobs } = await list({ prefix: 'contas/' + a + '/conta' });
  if (!blobs.length) return null;
  blobs.sort((x, y) => new Date(y.uploadedAt) - new Date(x.uploadedAt));
  const r = await fetch(blobs[0].url + '?t=' + Date.now(), { cache: 'no-store' });
  return r.ok ? { ...(await r.json()), _urls: blobs.map((b) => b.url) } : null;
}

export async function salvaConta(a, c, antigas = []) {
  const { _urls, ...limpa } = c;
  await put('contas/' + a + '/conta.json', JSON.stringify(limpa), {
    access: 'public', addRandomSuffix: true, contentType: 'application/json', cacheControlMaxAge: 60,
  });
  if (antigas.length) await del(antigas);
}

export function hashSenha(senha, sal = crypto.randomBytes(16).toString('hex')) {
  const h = crypto.scryptSync(String(senha), sal, 64).toString('hex');
  return { sal, h };
}

export function confereSenha(senha, c) {
  const { h } = hashSenha(senha, c.sal);
  return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(c.h, 'hex'));
}

export function sha256(t) { return crypto.createHash('sha256').update(String(t)).digest('hex'); }

export function chave() {
  return crypto.createHash('sha256').update('vitrinezap-sessao:' + (process.env.BLOB_READ_WRITE_TOKEN || '')).digest();
}

export function criaToken(a) {
  const exp = Date.now() + 30 * 24 * 3600 * 1000;
  const base = a + '.' + exp;
  const sig = crypto.createHmac('sha256', chave()).update(base).digest('base64url');
  return base + '.' + sig;
}

export function lojaDoToken(req) {
  const t = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const p = t.split('.');
  if (p.length !== 3) return null;
  const [a, exp, sig] = p;
  const certo = crypto.createHmac('sha256', chave()).update(a + '.' + exp).digest('base64url');
  if (sig.length !== certo.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(certo))) return null;
  if (Number(exp) < Date.now() || !APELIDO.test(a)) return null;
  return a;
}

export const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Atividade das lojas (log) ----------
// Cada evento vira um arquivo vazio cujo nome guarda a hora e o tipo; o painel do admin lê só a lista de nomes.
const EVENTOS = ['entrar', 'entrar-erro', 'primeiro-acesso', 'senha', 'salvou', 'foto', 'pedido-online', 'pagou'];
export async function registra(a, ev) {
  if (!APELIDO.test(a || '') || !EVENTOS.includes(ev)) return;
  const inv = String(9999999999999 - Date.now()).padStart(13, '0');
  try {
    await put('logs/' + a + '/' + inv + '_' + ev + '.txt', '1', {
      access: 'public', addRandomSuffix: true, contentType: 'text/plain', cacheControlMaxAge: 60,
    });
  } catch { /* o log nunca derruba a ação principal */ }
}

export async function atividade(a, limite = 60) {
  const { blobs } = await list({ prefix: 'logs/' + a + '/', limit: limite });
  return blobs.map((b) => {
    const m = b.pathname.match(/\/(\d{13})_([a-z-]+)/);
    return m ? { t: new Date(9999999999999 - Number(m[1])).toISOString(), ev: m[2] } : null;
  }).filter(Boolean);
}

// ---------- Administração e cobrança da Vitrinezap ----------
// InfiniteTag que recebe os planos e mensalidades da Vitrinezap (a mesma conta do DuoLedger).
export const TAG_VITRINEZAP = process.env.VZ_INFINITETAG || 'ciemtechpay';
// Cobranças criadas até 24/12/2026 não guardavam a tag: são conferidas na conta antiga.
const TAG_ANTIGA = 'lucabarberclubtest';
export const naTagAtual = (cob) => (cob.tag || TAG_ANTIGA) === TAG_VITRINEZAP;
export const SITE = 'https://vitrinezaphub.com.br';

function chaveAdmin() {
  return crypto.createHash('sha256').update('vitrinezap-admin:' + (process.env.ADMIN_SENHA || '') + ':' + (process.env.BLOB_READ_WRITE_TOKEN || '')).digest();
}
export function criaTokenAdmin() {
  const exp = Date.now() + 7 * 24 * 3600 * 1000;
  const base = 'admin.' + exp;
  return base + '.' + crypto.createHmac('sha256', chaveAdmin()).update(base).digest('base64url');
}
export function ehAdmin(req) {
  if (!process.env.ADMIN_SENHA) return false;
  const t = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const p = t.split('.');
  if (p.length !== 3 || p[0] !== 'admin') return false;
  const certo = crypto.createHmac('sha256', chaveAdmin()).update(p[0] + '.' + p[1]).digest('base64url');
  if (p[2].length !== certo.length || !crypto.timingSafeEqual(Buffer.from(p[2]), Buffer.from(certo))) return false;
  return Number(p[1]) > Date.now();
}
export function confereAdmin(senha) {
  const s = process.env.ADMIN_SENHA || '';
  if (!s) return false;
  const a = sha256(senha), b = sha256(s);
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

// Cadastro de cobrança dos clientes: um arquivo com nome imprevisível, lido só pelo servidor.
export async function leCobranca() {
  const { blobs } = await list({ prefix: 'admin/clientes' });
  if (!blobs.length) return { clientes: {}, config: {}, _urls: [] };
  blobs.sort((x, y) => new Date(y.uploadedAt) - new Date(x.uploadedAt));
  const r = await fetch(blobs[0].url + '?t=' + Date.now(), { cache: 'no-store' });
  const j = r.ok ? await r.json() : { clientes: {} };
  return { clientes: j.clientes || {}, config: j.config || {}, _urls: blobs.map((b) => b.url) };
}
export async function salvaCobranca(c) {
  const { _urls = [], ...limpo } = c;
  await put('admin/clientes.json', JSON.stringify(limpo), {
    access: 'public', addRandomSuffix: true, contentType: 'application/json', cacheControlMaxAge: 60,
  });
  if (_urls.length) await del(_urls);
}

export const hojeISO = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10); // horário de Recife
export function somaMes(dataISO, n = 1, dia) {
  const [y, m, d0] = dataISO.split('-').map(Number);
  const d = dia >= 1 && dia <= 31 ? dia : d0;
  const alvo = new Date(Date.UTC(y, m - 1 + n, 1));
  const ult = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ult));
  return alvo.toISOString().slice(0, 10);
}
export function diasAte(dataISO) {
  if (!dataISO) return null;
  return Math.round((Date.parse(dataISO + 'T00:00:00Z') - Date.parse(hojeISO() + 'T00:00:00Z')) / 86400000);
}
export function situacao(c) {
  if (!c) return { st: 'sem-plano', dias: null };
  if (c.cortesia) return { st: 'cortesia', dias: null };
  if (!c.vence) return { st: 'sem-plano', dias: null };
  const dias = diasAte(c.vence);
  return { st: dias < 0 ? 'atrasado' : dias <= 5 ? 'vence-logo' : 'em-dia', dias };
}
const mesRef = (iso) => { const [y, m] = iso.split('-'); return ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(m) - 1] + '/' + y; };

// No plano anual a renovação cobra 12 meses de uma vez; c.mensal continua sendo o valor por mês.
export const mesesDoCiclo = (c) => (c && c.ciclo === 'anual' ? 12 : 1);
const conta4 = (c) => ({ base: c.base, per: c.ciclo === 'anual' ? 'a' : 'm', cupom: c.cupom, desconto: c.desconto });
// Clientes antigos não têm c.base (preço do plano): vale a mensalidade que já estava salva.
export const valorDoCiclo = (c) => (c.base > 0 ? calcula(conta4(c)).agora / 100 : Math.round((c.mensal || 0) * 100) * mesesDoCiclo(c) / 100);
export const cheioDoCiclo = (c) => (c.base > 0 ? calcula(conta4(c)).cheio / 100 : valorDoCiclo(c));
export const motivoDoValor = (c) => (c.base > 0 ? explica(conta4(c)) : '');
// Mensalidade que se repete (sem o desconto de uma vez só), usada na receita mensal.
export const mensalidadeFixa = (c) => Math.round(calcula(conta4(c)).depois / mesesDoCiclo(c)) / 100;

// Cria um link de pagamento na InfinitePay da Vitrinezap.
export async function criaLinkCobranca(a, c, { tipo = 'mensal', valor, descricao } = {}) {
  const v = Math.round(Number(valor != null ? valor : valorDoCiclo(c)) * 100);
  if (!(v >= 100)) throw new Error('Informe um valor de pelo menos R$ 1,00.');
  const desc = (descricao || (tipo === 'mensal' ? 'Vitrinezap - ' + (mesesDoCiclo(c) === 12 ? 'plano anual ' : 'mensalidade ') + (c.vence ? mesRef(c.vence) : '') : 'Vitrinezap')).slice(0, 100) + ' - ' + (c.nome || a);
  const nsu = 'vz-' + a + '-' + Date.now().toString(36);
  const corpoLink = {
    handle: TAG_VITRINEZAP,
    items: [{ description: desc.slice(0, 100), price: v, quantity: 1 }],
    order_nsu: nsu,
    redirect_url: SITE + '/pago/',
    webhook_url: SITE + '/api/infinitepay/',
  };
  if (c.contato) corpoLink.customer = { name: String(c.contato).slice(0, 60) };
  const r = await fetch('https://api.checkout.infinitepay.io/links', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpoLink),
  });
  const j = await r.json().catch(() => ({}));
  const url = j.url || j.link || j.checkout_url || (j.data && (j.data.url || j.data.link));
  if (!r.ok || !url) {
    throw new Error(j.error === 'external_checkout_not_enabled'
      ? 'O checkout integrado ainda não está ligado na sua InfinitePay ($' + TAG_VITRINEZAP + ').'
      : 'A InfinitePay não gerou o link agora. Tente de novo em instantes.');
  }
  const cob = { nsu, tag: TAG_VITRINEZAP, tipo, valor: v / 100, descricao: desc, url, criada: new Date().toISOString(), status: 'aberta', ref: tipo === 'mensal' ? c.vence || null : null };
  if (tipo === 'mensal') {
    if (cheioDoCiclo(c) > v / 100) { cob.cheio = cheioDoCiclo(c); cob.motivo = motivoDoValor(c); }
    if (c.desconto && c.desconto.uma) cob.uma = true;
    // Um link só por vencimento: o anterior (outro valor ou outra conta) sai da lista.
    (c.cobrancas || []).forEach((x) => { if (x.status === 'aberta' && x.tipo === 'mensal' && x.ref === cob.ref) x.status = 'cancelada'; });
  }
  c.cobrancas = [cob, ...(c.cobrancas || [])].slice(0, 30);
  return cob;
}

// Dá baixa num pagamento: registra, avança o vencimento se for mensalidade.
export function daBaixa(a, c, { nsu, valor, via, transacao, recibo }) {
  c.pagamentos = c.pagamentos || [];
  if (transacao && c.pagamentos.some((p) => p.transacao === transacao)) return false;
  const cob = (c.cobrancas || []).find((x) => x.nsu === nsu);
  const tipo = cob ? cob.tipo : 'mensal';
  const pag = { em: new Date().toISOString(), valor: Number(valor) || (cob ? cob.valor : valorDoCiclo(c)) || 0, via, tipo, nsu: nsu || null, transacao: transacao || null, recibo: recibo || null };
  if (tipo === 'mensal') {
    pag.ref = c.vence || null;
    if (c.desconto && c.desconto.uma && (!cob || cob.uma)) { pag.desconto = c.desconto; c.desconto = null; } // valia só para esta
    (c.cobrancas || []).forEach((x) => { if (x !== cob && x.status === 'aberta' && x.tipo === 'mensal' && x.ref === pag.ref) x.status = 'cancelada'; });
    c.vence = somaMes(c.vence || hojeISO(), mesesDoCiclo(c), c.dia);
  }
  c.pagamentos = [pag, ...c.pagamentos].slice(0, 60);
  if (cob) { cob.status = 'paga'; cob.paga = pag.em; }
  return true;
}

// Confirma na InfinitePay (o aviso não tem assinatura) e dá baixa.
export async function confirmaPagamento({ order_nsu, transaction_nsu, slug, receipt_url }) {
  if (ASSINATURA.test(String(order_nsu || ''))) return confirmaAssinatura({ order_nsu, transaction_nsu, slug, receipt_url });
  const m = String(order_nsu || '').match(/^vz-([a-z0-9-]+)-[a-z0-9]+$/);
  if (!m || !transaction_nsu || !slug) return { ok: false, erro: 'Dados do pagamento incompletos.' };
  const base = await leCobranca();
  const ap = Object.keys(base.clientes).find((k) => (base.clientes[k].cobrancas || []).some((x) => x.nsu === order_nsu));
  if (!ap) return { ok: false, erro: 'Cobrança não encontrada.' };
  const c = base.clientes[ap];
  const j = await confere((c.cobrancas.find((x) => x.nsu === order_nsu).tag) || TAG_ANTIGA, { order_nsu, transaction_nsu, slug });
  if (!j) return { ok: false, erro: 'Pagamento ainda não confirmado.' };
  const novo = daBaixa(ap, c, { nsu: order_nsu, valor: (j.amount || 0) / 100, via: 'infinitepay', transacao: transaction_nsu, recibo: receipt_url });
  if (novo) { await salvaCobranca(base); await registra(ap, 'pagou'); }
  return { ok: true, a: ap, nome: c.nome || ap, vence: c.vence };
}

// Pergunta à InfinitePay se foi pago. Devolve os dados do pagamento ou null.
async function confere(handle, { order_nsu, transaction_nsu, slug }) {
  const r = await fetch('https://api.checkout.infinitepay.io/payment_check', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ handle, order_nsu, transaction_nsu, slug }),
  });
  const j = await r.json().catch(() => ({}));
  return r.ok && j.success === true && j.paid === true ? j : null;
}

// ---------- Assinatura de plano pelo site (/assinar/) ----------
// Link de venda feito no painel: a oferta vai assinada dentro do link, então ninguém muda o valor.
const DIAS_OFERTA = 7;
const assinaOferta = (t) => crypto.createHmac('sha256', chave()).update('oferta:' + t).digest('base64url').slice(0, 32);
export function criaOferta(o) {
  const t = Buffer.from(JSON.stringify({ ...o, exp: Date.now() + DIAS_OFERTA * 86400000 })).toString('base64url');
  return SITE + '/assinar/?o=' + t + '.' + assinaOferta(t);
}
export function leOferta(tok) {
  const [t, sig, x] = String(tok || '').split('.');
  if (!t || !sig || x !== undefined) return null;
  const a = Buffer.from(sig), b = Buffer.from(assinaOferta(t));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const o = JSON.parse(Buffer.from(t, 'base64url').toString()); return o.exp > Date.now() ? o : null; } catch { return null; }
}

// O pedido fica num arquivo só dele até ser pago; assim, quem desiste não aparece no painel do administrador.
const ASSINATURA = /^vzp-[0-9a-f]{32}$/;

export async function criaLinkAssinatura(p) {
  const nsu = 'vzp-' + crypto.randomBytes(16).toString('hex');
  const r = await fetch('https://api.checkout.infinitepay.io/links', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      handle: TAG_VITRINEZAP,
      items: [{ description: p.teste ? 'Vitrinezap - pagamento teste' : ('Vitrinezap - plano ' + p.plano + (p.per === 'a' ? ' (12 meses)' : ' (1º mês)')).slice(0, 100), price: p.cents, quantity: 1 }],
      order_nsu: nsu,
      redirect_url: SITE + '/pago/',
      webhook_url: SITE + '/api/infinitepay/',
      ...(p.teste ? {} : { customer: { name: p.nome, email: p.email } }),
    }),
  });
  const j = await r.json().catch(() => ({}));
  const url = j.url || j.link || j.checkout_url || (j.data && (j.data.url || j.data.link));
  if (!r.ok || !/^https:\/\/([\w-]+\.)*infinitepay\.(io|com\.br)\//.test(url || '')) throw new Error('InfinitePay ' + r.status + ' ' + (j.error || 'sem link'));
  await put('pedidos/' + nsu + '.json', JSON.stringify({ ...p, nsu, tag: TAG_VITRINEZAP, url, criado: new Date().toISOString() }), {
    access: 'public', addRandomSuffix: true, contentType: 'application/json', cacheControlMaxAge: 60,
  });
  return { url, pedido: nsu };
}

async function lePedido(nsu) {
  const { blobs } = await list({ prefix: 'pedidos/' + nsu });
  if (!blobs.length) return null;
  const r = await fetch(blobs[0].url, { cache: 'no-store' });
  if (!r.ok) throw new Error('pedido ' + r.status);
  return r.json();
}

// Apelido livre a partir do nome do negócio. Nunca reaproveita o de uma loja que já existe.
async function apelidoLivre(nome, base) {
  const raiz = String(nome).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 30) || 'cliente';
  for (let i = 1; ; i++) {
    const a = raiz + (i > 1 ? '-' + i : '');
    if (!base.clientes[a] && !(await dadosInternos(a)) && !(await conta(a))) return a;
  }
}

async function confirmaAssinatura({ order_nsu, transaction_nsu, slug, receipt_url }) {
  if (!transaction_nsu || !slug) return { ok: false, erro: 'Dados do pagamento incompletos.' };
  const p = await lePedido(order_nsu);
  if (!p) return { ok: false, erro: 'Cobrança não encontrada.' };
  const j = await confere(p.tag, { order_nsu, transaction_nsu, slug });
  if (!j || !(Number(j.paid_amount ?? j.amount) >= p.cents)) return { ok: false, erro: 'Pagamento ainda não confirmado.' };
  if (p.teste) return { ok: true, teste: true }; // só confirma: não cria cliente nem entra na receita
  const volta = (vence) => ({ ok: true, assinatura: true, nome: p.negocio, plano: p.plano, per: p.per, prazo: p.prazo, vence });
  const base = await leCobranca();
  const ja = Object.values(base.clientes).find((c) => c.assinatura === order_nsu);
  if (ja) return volta(ja.vence);
  const a = await apelidoLivre(p.negocio, base), hoje = hojeISO(), agora = new Date().toISOString();
  const c = {
    criado: agora, assinatura: order_nsu, nome: p.negocio, contato: p.nome, whatsapp: p.whatsapp, email: p.email,
    plano: p.plano, ciclo: p.per === 'a' ? 'anual' : 'mensal', base: p.base, cupom: p.cupom || '',
    desconto: p.desconto && !p.desconto.uma ? p.desconto : null, mensal: Math.round(p.depois / (p.per === 'a' ? 12 : 1)) / 100,
    inicio: hoje, dia: Number(hoje.slice(8, 10)), vence: somaMes(hoje, p.per === 'a' ? 12 : 1), cortesia: false,
    obs: p.oferta ? 'Assinou pelo link que você mandou.' : 'Assinou pelo site.',
    pagamentos: [{ em: agora, valor: p.cents / 100, via: 'infinitepay', tipo: 'mensal', ref: null, nsu: order_nsu, transacao: transaction_nsu, recibo: /^https:\/\//.test(receipt_url || '') ? receipt_url : null, ...(p.desconto && p.desconto.uma ? { desconto: p.desconto } : {}) }],
    cobrancas: [],
  };
  base.clientes[a] = c;
  await salvaCobranca(base);
  await registra(a, 'pagou');
  await avisaVenda(p, c.vence, order_nsu).catch((e) => console.error('aviso', e.message)); // o aviso nunca derruba a venda
  return volta(c.vence);
}

// E-mails da assinatura. Com RESEND_API_KEY saem pelo Resend; sem ela, só o aviso ao Cícero sai, pelo script do Gmail (correio/Code.gs).
const h = (s) => String(s || '').replace(/[&<>"]/g, (x) => '&#' + x.charCodeAt(0) + ';');
async function resend(para, assunto, html, responder, id) {
  const { RESEND_API_KEY, RESEND_FROM } = process.env;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(6000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + RESEND_API_KEY, 'Idempotency-Key': id },
    body: JSON.stringify({ from: RESEND_FROM || 'Vitrinezap <nao-responda@vitrinezaphub.com.br>', to: [para], subject: assunto, html, ...(responder ? { reply_to: responder } : {}) }),
  });
  if (!r.ok) throw new Error('resend ' + r.status);
}
// Teste do painel: manda para o próprio AVISO_EMAIL os dois e-mails de uma venda de mentira. Não cobra nem cria cliente.
export async function testaEmail() {
  const { RESEND_API_KEY, AVISO_EMAIL } = process.env;
  if (!RESEND_API_KEY || !AVISO_EMAIL) throw Object.assign(new Error('faltam variáveis'), { aviso: 'Faltam RESEND_API_KEY ou AVISO_EMAIL na Vercel.' });
  await avisaVenda({ negocio: 'TESTE (não é uma venda)', nome: 'Teste', whatsapp: '5581999999999', email: AVISO_EMAIL, plano: 'Catálogo', per: 'm', cents: 15900 }, somaMes(hojeISO(), 1), 'teste-' + Date.now());
  return AVISO_EMAIL;
}
async function avisaVenda(p, vence, nsu) {
  const { RESEND_API_KEY, CORREIO_URL, CORREIO_CHAVE, AVISO_EMAIL } = process.env;
  const valor = (p.cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }), ciclo = p.per === 'a' ? 'anual' : 'mensal';
  const assunto = 'Vitrinezap: ' + p.negocio + ' assinou o ' + p.plano + ', ' + valor;
  const html = '<p><b>' + h(p.negocio) + '</b> assinou o plano <b>' + h(p.plano) + '</b> (' + ciclo + ') por <b>' + valor + '</b>.</p><p>Responsável: ' + h(p.nome) + '<br>WhatsApp: <a href="https://wa.me/' + h(p.whatsapp) + '">' + h(p.whatsapp) + '</a><br>E-mail: ' + h(p.email) + '</p><p><a href="' + SITE + '/admin/">Abrir o painel</a></p>';
  if (RESEND_API_KEY) {
    const envios = [resend(p.email, 'Assinatura confirmada: ' + p.plano + ' | Vitrinezap',
      '<p>Olá, ' + h(p.nome) + '!</p><p>Recebemos o seu pagamento e a assinatura de <b>' + h(p.negocio) + '</b> está confirmada.</p><p>Plano: <b>' + h(p.plano) + '</b> (' + ciclo + ')<br>Valor pago: <b>' + valor + '</b><br>Próximo vencimento: <b>' + vence.split('-').reverse().join('/') + '</b></p><p>Se tiver qualquer dúvida, é só responder este e-mail.</p><p>Vitrinezap</p>',
      AVISO_EMAIL, 'assinou-cliente-' + nsu)];
    if (AVISO_EMAIL) envios.push(resend(AVISO_EMAIL, assunto, html, p.email, 'assinou-aviso-' + nsu));
    const falha = (await Promise.allSettled(envios)).find((x) => x.status === 'rejected');
    if (falha) throw falha.reason;
    return;
  }
  if (!CORREIO_URL || !CORREIO_CHAVE || !AVISO_EMAIL) return;
  const r = await fetch(CORREIO_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(6000),
    body: JSON.stringify({ chave: CORREIO_CHAVE, para: AVISO_EMAIL, assunto, html }),
  });
  const j = await r.json().catch(() => ({}));
  if (j.ok !== true) throw new Error('correio ' + r.status);
}
