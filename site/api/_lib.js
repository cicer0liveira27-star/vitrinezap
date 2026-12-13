// Funções comuns da API da Vitrinezap: dados das lojas no Vercel Blob, contas e sessão.
import { put, head, list, del } from '@vercel/blob';
import { readFile } from 'node:fs/promises';
import crypto from 'node:crypto';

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

function chave() {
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
export const TAG_VITRINEZAP = process.env.VZ_INFINITETAG || 'lucabarberclubtest';
export const SITE = 'https://vitrinezap-recife.vercel.app';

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
  if (!blobs.length) return { clientes: {}, _urls: [] };
  blobs.sort((x, y) => new Date(y.uploadedAt) - new Date(x.uploadedAt));
  const r = await fetch(blobs[0].url + '?t=' + Date.now(), { cache: 'no-store' });
  const j = r.ok ? await r.json() : { clientes: {} };
  return { clientes: j.clientes || {}, _urls: blobs.map((b) => b.url) };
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

// Cria um link de pagamento na InfinitePay da Vitrinezap.
export async function criaLinkCobranca(a, c, { tipo = 'mensal', valor, descricao } = {}) {
  const v = Math.round(Number(valor != null ? valor : c.mensal) * 100);
  if (!(v >= 100)) throw new Error('Informe um valor de pelo menos R$ 1,00.');
  const desc = (descricao || (tipo === 'mensal' ? 'Vitrinezap - mensalidade ' + (c.vence ? mesRef(c.vence) : '') : 'Vitrinezap')).slice(0, 100) + ' - ' + (c.nome || a);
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
  const cob = { nsu, tipo, valor: v / 100, descricao: desc, url, criada: new Date().toISOString(), status: 'aberta', ref: tipo === 'mensal' ? c.vence || null : null };
  c.cobrancas = [cob, ...(c.cobrancas || [])].slice(0, 30);
  return cob;
}

// Dá baixa num pagamento: registra, avança o vencimento se for mensalidade.
export function daBaixa(a, c, { nsu, valor, via, transacao, recibo }) {
  c.pagamentos = c.pagamentos || [];
  if (transacao && c.pagamentos.some((p) => p.transacao === transacao)) return false;
  const cob = (c.cobrancas || []).find((x) => x.nsu === nsu);
  const tipo = cob ? cob.tipo : 'mensal';
  const pag = { em: new Date().toISOString(), valor: Number(valor) || (cob ? cob.valor : c.mensal) || 0, via, tipo, nsu: nsu || null, transacao: transacao || null, recibo: recibo || null };
  if (tipo === 'mensal') {
    pag.ref = c.vence || null;
    c.vence = somaMes(c.vence || hojeISO(), 1, c.dia);
  }
  c.pagamentos = [pag, ...c.pagamentos].slice(0, 60);
  if (cob) { cob.status = 'paga'; cob.paga = pag.em; }
  return true;
}

// Confirma na InfinitePay (o aviso não tem assinatura) e dá baixa.
export async function confirmaPagamento({ order_nsu, transaction_nsu, slug, receipt_url }) {
  const m = String(order_nsu || '').match(/^vz-([a-z0-9-]+)-[a-z0-9]+$/);
  if (!m || !transaction_nsu || !slug) return { ok: false, erro: 'Dados do pagamento incompletos.' };
  const r = await fetch('https://api.checkout.infinitepay.io/payment_check', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ handle: TAG_VITRINEZAP, order_nsu, transaction_nsu, slug }),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.success || !j.paid) return { ok: false, erro: 'Pagamento ainda não confirmado.' };
  const base = await leCobranca();
  const ap = Object.keys(base.clientes).find((k) => (base.clientes[k].cobrancas || []).some((x) => x.nsu === order_nsu));
  if (!ap) return { ok: false, erro: 'Cobrança não encontrada.' };
  const c = base.clientes[ap];
  const novo = daBaixa(ap, c, { nsu: order_nsu, valor: (j.amount || 0) / 100, via: 'infinitepay', transacao: transaction_nsu, recibo: receipt_url });
  if (novo) { await salvaCobranca(base); await registra(ap, 'pagou'); }
  return { ok: true, a: ap, nome: c.nome || ap, vence: c.vence };
}
