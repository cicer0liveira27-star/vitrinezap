// Assinatura de plano pela página /assinar/.
// GET ?plano&per&cupom -> valores. POST {plano, per, cupom, negocio, nome, whatsapp, email} -> {url} da InfinitePay.
// O cliente só entra no painel do administrador depois do pagamento conferido (confirmaAssinatura, em _lib.js).
import { cors, responde, corpo, criaLinkAssinatura } from './_lib.js';
import { PLANOS, cota, limpaCupom } from './_planos.js';

const txt = (v, max) => String(v || '').replace(/[\s<>]+/g, ' ').trim().slice(0, max);

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    const cupom = limpaCupom((req.query || {}).cupom);
    const planos = Object.keys(PLANOS).map((n) => ({ nome: n, cheio: PLANOS[n].m * 100, prazo: PLANOS[n].prazo, m: cota(n, 'm', cupom).cents, a: cota(n, 'a').cents, aMes: cota(n, 'a').mensalCents }));
    return responde(res, 200, { planos, cupom: cota(planos[0].nome, 'm', cupom).cupom });
  }
  if (req.method !== 'POST') return responde(res, 405, { erro: 'Método não aceito.' });
  const b = corpo(req);
  const q = cota(String(b.plano || ''), b.per, b.cupom);
  if (!q) return responde(res, 400, { erro: 'Escolha um plano.' });
  const negocio = txt(b.negocio, 60), nome = txt(b.nome, 60), email = String(b.email || '').trim().toLowerCase().slice(0, 120);
  let whatsapp = String(b.whatsapp || '').replace(/\D/g, '');
  if (/^55\d{10,11}$/.test(whatsapp)) whatsapp = whatsapp.slice(2);
  if (!negocio) return responde(res, 400, { erro: 'Escreva o nome do negócio.' });
  if (!nome) return responde(res, 400, { erro: 'Escreva o seu nome.' });
  if (!/^[1-9]\d{9,10}$/.test(whatsapp)) return responde(res, 400, { erro: 'Confira o WhatsApp, com DDD.' });
  if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)) return responde(res, 400, { erro: 'Confira o e-mail.' });
  try {
    return responde(res, 200, await criaLinkAssinatura({ ...q, negocio, nome, whatsapp: '55' + whatsapp, email }));
  } catch (e) {
    console.error('assinar', e.message);
    return responde(res, 502, { erro: 'O pagamento não abriu agora. Tente de novo ou chame a gente no WhatsApp.' });
  }
}
