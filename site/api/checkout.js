// POST /api/checkout {a, itens:[{i,tam,q}], nome, volta} -> {url} do checkout da InfinitePay.
// Os preços vêm do cadastro da loja, não do navegador.
import { cors, responde, corpo, dadosInternos, registra } from './_lib.js';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return responde(res, 405, { erro: 'Método não aceito.' });
  const b = corpo(req);
  const d = await dadosInternos(String(b.a || ''));
  if (!d || !d.infinitetag) return responde(res, 400, { erro: 'Essa loja ainda não recebe pagamento online.' });
  const P = d.produtos || [];
  const items = (Array.isArray(b.itens) ? b.itens : []).slice(0, 30).map((s) => {
    const x = P[Number(s.i)];
    const q = Math.max(1, Math.min(20, parseInt(s.q, 10) || 1));
    if (!x || !(x.preco > 0)) return null;
    const tam = (x.tamanhos || []).includes(s.tam) ? s.tam : '';
    return { description: (x.nome + (tam ? ' (' + tam + ')' : '')).slice(0, 100), price: Math.round(x.preco * 100), quantity: q };
  }).filter(Boolean);
  if (!items.length) return responde(res, 400, { erro: 'Sua sacola está vazia.' });
  if (b.receber === 'entrega' && (d.fretes || d.freteOutros != null)) {
    const sub = items.reduce((t, x) => t + x.price * x.quantity, 0) / 100;
    const bairro = String(b.bairro || '').trim().slice(0, 40);
    const f = (d.fretes || []).find((x) => x.bairro.toLowerCase() === bairro.toLowerCase());
    let v = f ? f.valor : d.freteOutros;
    if (v == null) return responde(res, 400, { erro: 'Para esse bairro, a entrega é combinada. Envie o pedido pelo WhatsApp.' });
    if (d.freteGratisAcima && sub >= d.freteGratisAcima) v = 0;
    if (v > 0) items.push({ description: ('Entrega - ' + (f ? f.bairro : (bairro || 'outro bairro'))).slice(0, 100), price: Math.round(v * 100), quantity: 1 });
  }
  const volta = /^https:\/\/[^\s]+$/.test(b.volta || '') ? b.volta : 'https://vitrinezap-recife.vercel.app/clientes/' + d.apelido + '/';
  const pedido = {
    handle: d.infinitetag,
    items,
    order_nsu: d.apelido + '-' + Date.now().toString(36),
    redirect_url: volta,
  };
  const nome = String(b.nome || '').trim().slice(0, 60);
  if (nome) pedido.customer = { name: nome };
  const r = await fetch('https://api.checkout.infinitepay.io/links', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pedido),
  });
  const j = await r.json().catch(() => ({}));
  const url = j.url || j.link || j.checkout_url || (j.data && (j.data.url || j.data.link));
  if (!r.ok || !url) {
    const msg = j.error === 'external_checkout_not_enabled'
      ? 'A loja ainda não ligou o checkout integrado na InfinitePay.'
      : 'Não deu para abrir o pagamento agora. Envie o pedido pelo WhatsApp.';
    return responde(res, 502, { erro: msg });
  }
  await registra(d.apelido, 'pedido-online');
  return responde(res, 200, { url, pedido: pedido.order_nsu });
}
