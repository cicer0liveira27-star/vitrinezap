// /api/assinar/?rota=compra : GET ?a= -> { produto, ligado }. POST { a, id, nome, email } -> { url } do checkout da InfinitePay da loja.
import { cors, responde, corpo } from './_lib.js';
import { vendaDaLoja, criaCompra } from './_venda-loja.js';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') { const v = await vendaDaLoja(String((req.query || {}).a || '')); return responde(res, 200, v ? { produto: v.id, ligado: v.ligado } : { ligado: false }); }
    if (req.method !== 'POST') return responde(res, 405, { erro: 'Método não aceito.' });
    const b = corpo(req); return responde(res, 200, await criaCompra(String(b.a || ''), b));
  } catch (e) { if (!e.st) console.error('compra', e.message); return responde(res, e.st || 502, { erro: e.aviso || 'O pagamento não abriu agora. Tente de novo ou chame no WhatsApp.' }); }
}
