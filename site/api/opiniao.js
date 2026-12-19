// Opiniões do site de psicóloga. POST público {a, nota, sobre, texto, nome}; com login: GET lista, DELETE ?id= apaga.
// Cada opinião é um arquivo com nome imprevisível, lido só pelo servidor. Nunca entra nos dados públicos da página.
import crypto from 'node:crypto';
import { put, list, del } from '@vercel/blob';
import { cors, responde, corpo, dadosInternos, lojaDoToken, espera, APELIDO } from './_lib.js';
import { limpaOpiniao } from './_psi.js';

const LIMITE = 500; // guarda as últimas; acima disso, para de aceitar até ela apagar
export default async function handler(req, res) {
  cors(res);
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'POST') {
    const b = corpo(req), a = String(b.a || '');
    await espera(500);
    if (b.site) return responde(res, 200, { ok: true }); // campo escondido preenchido: robô
    if (!APELIDO.test(a)) return responde(res, 400, { erro: 'Página inválida.' });
    const d = await dadosInternos(a);
    if (!d || d.tipo !== 'psi' || (d.opinioes && d.opinioes.ativo === false)) return responde(res, 404, { erro: 'Esta página não recebe opiniões agora.' });
    const o = limpaOpiniao(b);
    if (!o) return responde(res, 400, { erro: 'Escolha uma nota de 1 a 5.' });
    const { blobs } = await list({ prefix: 'opinioes/' + a + '/', limit: LIMITE });
    if (blobs.length >= LIMITE) return responde(res, 429, { erro: 'Não deu para receber agora. Fale pelo WhatsApp.' });
    const inv = String(9999999999999 - Date.now()).padStart(13, '0');
    await put('opinioes/' + a + '/' + inv + '-' + crypto.randomBytes(16).toString('hex') + '.json', JSON.stringify(o), {
      access: 'public', addRandomSuffix: true, contentType: 'application/json', cacheControlMaxAge: 60,
    });
    return responde(res, 200, { ok: true });
  }

  const a = lojaDoToken(req);
  if (!a) return responde(res, 401, { erro: 'Entre de novo no painel.' });
  const pasta = 'opinioes/' + a + '/';
  if (req.method === 'GET') {
    const { blobs } = await list({ prefix: pasta, limit: 100 });
    const ops = await Promise.all(blobs.map(async (x) => {
      try { const r = await fetch(x.url, { cache: 'no-store' }); return r.ok ? { id: x.pathname.slice(pasta.length), ...(await r.json()) } : null; } catch { return null; }
    }));
    return responde(res, 200, { opinioes: ops.filter(Boolean) });
  }
  if (req.method === 'DELETE') {
    const id = String((req.query || {}).id || '');
    if (!/^[\w.-]+\.json$/.test(id)) return responde(res, 400, { erro: 'Opinião inválida.' });
    const { blobs } = await list({ prefix: pasta + id });
    const alvo = blobs.find((x) => x.pathname === pasta + id);
    if (alvo) await del(alvo.url);
    return responde(res, 200, { ok: true });
  }
  return responde(res, 405, { erro: 'Método não aceito.' });
}
