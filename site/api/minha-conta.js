// Mensalidade da loja logada. GET -> situação; POST -> link de pagamento da mensalidade.
import { cors, responde, lojaDoToken, leCobranca, salvaCobranca, situacao, criaLinkCobranca, naTagAtual, valorDoCiclo, cheioDoCiclo, motivoDoValor } from './_lib.js';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  res.setHeader('Cache-Control', 'no-store');
  const a = lojaDoToken(req);
  if (!a) return responde(res, 401, { erro: 'Entre de novo no painel.' });
  const base = await leCobranca();
  const c = base.clientes[a];
  const s = situacao(c);
  if (!c || s.st === 'cortesia' || s.st === 'sem-plano') return responde(res, 200, { st: s.st });
  let aberta = (c.cobrancas || []).find((x) => x.status === 'aberta' && x.tipo === 'mensal' && x.ref === c.vence && naTagAtual(x) && x.valor === valorDoCiclo(c));
  if (req.method === 'POST' && !aberta) {
    try { aberta = await criaLinkCobranca(a, c, { tipo: 'mensal' }); await salvaCobranca(base); }
    catch (e) { return responde(res, 502, { erro: e.message }); }
  }
  return responde(res, 200, { ...s, vence: c.vence, mensal: valorDoCiclo(c), cheio: cheioDoCiclo(c), motivo: motivoDoValor(c), plano: c.plano || '', link: aberta ? aberta.url : null });
}
