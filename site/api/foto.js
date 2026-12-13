// POST /api/foto {imagem: "data:image/jpeg;base64,..."} com login -> {url}
import { put } from '@vercel/blob';
import { cors, responde, corpo, lojaDoToken, registra } from './_lib.js';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return responde(res, 405, { erro: 'Método não aceito.' });
  const a = lojaDoToken(req);
  if (!a) return responde(res, 401, { erro: 'Entre de novo no painel.' });
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(corpo(req).imagem || ''));
  if (!m) return responde(res, 400, { erro: 'Envie uma imagem JPG, PNG ou WEBP.' });
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 3 * 1024 * 1024) return responde(res, 413, { erro: 'Imagem grande demais.' });
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const b = await put('lojas/' + a + '/fotos/foto.' + ext, buf, {
    access: 'public', addRandomSuffix: true, contentType: 'image/' + m[1],
  });
  await registra(a, 'foto');
  return responde(res, 200, { url: b.url });
}
