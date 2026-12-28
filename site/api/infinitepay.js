// Aviso de pagamento da InfinitePay (POST, webhook) e conferência da página /pago/ (GET).
// O aviso não tem assinatura: todo pagamento é confirmado no /payment_check antes da baixa.
import { cors, responde, corpo, confirmaPagamento } from './_lib.js';
import { VENDA, confirmaVenda } from './_venda-loja.js';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  res.setHeader('Cache-Control', 'no-store');
  const b = req.method === 'POST' ? corpo(req) : (req.query || {});
  const daLoja = VENDA.test(String(b.order_nsu || '')); // venda feita no site de uma cliente, pela InfinitePay dela
  const r = await (daLoja ? confirmaVenda : confirmaPagamento)({
    order_nsu: b.order_nsu,
    transaction_nsu: b.transaction_nsu || b.transaction_id,
    slug: b.invoice_slug || b.slug,
    receipt_url: b.receipt_url,
  }).catch(() => ({ ok: false, erro: 'Falha ao conferir.' }));
  if (req.method === 'POST') {
    // 400 faz a InfinitePay reenviar; cobrança que não é nossa não precisa de reenvio.
    if (daLoja) return responde(res, r.ok ? (r.enviado ? 200 : 400) : r.erro === 'Cobrança não encontrada.' ? 200 : 400, { ok: r.ok });
    return responde(res, r.ok || r.erro === 'Cobrança não encontrada.' ? 200 : 400, r);
  }
  if (daLoja) return responde(res, 200, r);
  return responde(res, 200, r.ok ? { ok: true, nome: r.nome, vence: r.vence, assinatura: r.assinatura, teste: r.teste, plano: r.plano, per: r.per, prazo: r.prazo } : { ok: false, erro: r.erro });
}
