// /api/assinar/?rota=correio, com o login do painel da loja.
// GET -> { tem, ligado, contato, naoresponda, caixa }. POST -> manda o teste dos dois endereços, só para a caixa da dona.
import { cors, responde, lojaDoToken } from './_lib.js';
import { vendaDaLoja } from './_venda-loja.js';
import { correioDaLoja, mandaDaLoja, cartasTeste } from './_correio-loja.js';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  res.setHeader('Cache-Control', 'no-store');
  const a = lojaDoToken(req);
  if (!a) return responde(res, 401, { erro: 'Entre de novo no painel.' });
  const c = correioDaLoja(a);
  if (!c) return responde(res, 200, { tem: false });
  const v = req.method === 'GET' ? await vendaDaLoja(a).catch(() => null) : null;
  if (req.method === 'GET') return responde(res, 200, { venda: v && { nome: v.nome, ligado: v.ligado, faltas: v.faltas }, tem: true, ligado: !!(c.chave && c.caixa), contato: c.contato, naoresponda: c.naoresponda, caixa: c.caixa });
  if (req.method !== 'POST') return responde(res, 405, { erro: 'Método não aceito.' });
  if (!c.chave || !c.caixa) return responde(res, 400, { erro: 'A conta do Resend ainda não foi conectada.' });
  try {
    await mandaDaLoja(a, cartasTeste(a), 'teste-' + a + '-' + Math.floor(Date.now() / 60000)); // dois toques no mesmo minuto mandam um só
    return responde(res, 200, { ok: true, caixa: c.caixa });
  } catch (e) { console.error('correio', a, e.message); return responde(res, 502, { erro: e.aviso || 'O e-mail não saiu agora. Tente de novo em instantes.' }); }
}
