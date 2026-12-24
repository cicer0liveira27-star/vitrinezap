// Feedbacks dos clientes sobre a Vitrinezap: um link assinado por cliente, uma resposta por cliente (pode mudar depois).
// Cada resposta fica num arquivo de nome imprevisível. Só o que o cliente autorizou vai para feedback-publico.json, lido pela página de vendas.
import crypto from 'node:crypto';
import { put, list, del, head } from '@vercel/blob';
import { APELIDO, SITE, dadosInternos, leCobranca, chave, logoDoSite } from './_lib.js';

export const PERGUNTAS = ['atendimento', 'praticidade', 'visual', 'resultado'];
const assina = (a) => crypto.createHmac('sha256', chave()).update('feedback:' + a).digest('base64url').slice(0, 20);
export const linkFeedback = (a) => SITE + '/feedback/?c=' + a + '.' + assina(a);
export function lojaDoLink(c) {
  const [a, s, x] = String(c || '').split('.');
  if (!APELIDO.test(a || '') || !s || x !== undefined) return null;
  const p = Buffer.from(s), q = Buffer.from(assina(a));
  return p.length === q.length && crypto.timingSafeEqual(p, q) ? a : null;
}

// Nome, primeiro nome e logo. A logo é sempre a do site do cliente: a que foi trocada no painel não sai de lá.
export async function quemE(a, base) {
  const c = base.clientes[a], d = await dadosInternos(a);
  if (!c && !d) return null;
  return { nome: (c && c.nome) || (d && d.nome) || a, quem: String((c && c.contato) || (d && d.tipo === 'psi' && d.nome) || '').trim().split(' ')[0], logo: logoDoSite(a, d) };
}

export function limpaFeedback(b) {
  const notas = {};
  for (const k of PERGUNTAS) {
    const n = Number(b.notas && b.notas[k]);
    if (!Number.isInteger(n) || n < 1 || n > 5) return null;
    notas[k] = n;
  }
  if (typeof b.publicar !== 'boolean') return null;
  const comentario = String(b.comentario || '').replace(/\r/g, '').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 600);
  return { em: new Date().toISOString(), notas, media: PERGUNTAS.reduce((t, k) => t + notas[k], 0) / 4, comentario, publicar: b.publicar };
}

export async function leFeedbacks(a) {
  const { blobs } = await list({ prefix: 'feedbacks/' + (a ? a + '/' : ''), limit: 1000 }), r = {};
  blobs.sort((x, y) => new Date(x.uploadedAt) - new Date(y.uploadedAt));
  await Promise.all(blobs.map(async (x, i) => {
    const m = x.pathname.match(/^feedbacks\/([a-z0-9-]+)\//);
    if (!m) return;
    const q = await fetch(x.url, { cache: 'no-store' }).catch(() => null), f = q && q.ok ? await q.json() : null;
    const v = r[m[1]] || (r[m[1]] = { _urls: [], _i: -1 });
    v._urls.push(x.url);
    if (f && i > v._i) r[m[1]] = { ...f, _urls: v._urls, _i: i };
  }));
  for (const k of Object.keys(r)) if (!r[k].notas) delete r[k];
  return r;
}
export const semInterno = ({ _urls, _i, ...f }) => f;

export async function gravaFeedback(a, f, antigas = []) {
  await put('feedbacks/' + a + '/r.json', JSON.stringify(f), { access: 'public', addRandomSuffix: true, contentType: 'application/json', cacheControlMaxAge: 60 });
  if (antigas.length) await del(antigas);
  await publica();
}
export async function apagaFeedback(urls) { if (urls.length) await del(urls); await publica(); }

// A média conta todas as respostas, inclusive as que não aparecem; a lista mostra só as autorizadas e não ocultas.
async function publica() {
  const base = await leCobranca(), todos = await leFeedbacks(), ids = Object.keys(todos);
  const itens = (await Promise.all(ids.filter((a) => todos[a].publicar && !todos[a].oculto).map(async (a) => {
    const q = await quemE(a, base), f = todos[a];
    return q && { ...q, em: f.em, media: f.media, comentario: f.comentario };
  }))).filter(Boolean).sort((x, y) => (!!y.comentario - !!x.comentario) || (x.em < y.em ? 1 : -1));
  await put('feedback-publico.json', JSON.stringify({ total: ids.length, media: ids.length ? ids.reduce((t, a) => t + todos[a].media, 0) / ids.length : 0, itens: itens.slice(0, 30) }), {
    access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60,
  });
}
export async function lePublico() {
  try {
    const b = await head('feedback-publico.json'), r = await fetch(b.url + '?t=' + Date.now(), { cache: 'no-store' });
    if (r.ok) return await r.json();
  } catch { /* ninguém respondeu ainda */ }
  return { total: 0, media: 0, itens: [] };
}
