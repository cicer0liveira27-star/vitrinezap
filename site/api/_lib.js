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
