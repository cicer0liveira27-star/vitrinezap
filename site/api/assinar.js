// Assinatura de plano pela página /assinar/.
// GET ?cupom -> valores de todos os planos. GET ?o -> a oferta de um link feito no painel. POST {plano, per, cupom (ou o), negocio, nome, whatsapp, email} -> {url} da InfinitePay.
// O cliente só entra no painel do administrador depois do pagamento conferido (confirmaAssinatura, em _lib.js).
import { cors, responde, corpo, criaLinkAssinatura, leOferta, lojaDoToken } from './_lib.js';
import rotaFeedback from './_rota-feedback.js';
import rotaSair from './_rota-sair.js';
import rotaAgenda from './_rota-agenda.js';
import { PLANOS, cota, achaCupom, explica } from './_planos.js';

const daOferta = (tok) => { const o = leOferta(tok); return o && { ...cota(o.plano, o.per, o.cupom, o.desconto), negocio: o.negocio || '', nome: o.nome || '' }; };
const txt = (v, max) => String(v || '').replace(/[\s<>]+/g, ' ').trim().slice(0, max);

export default async function handler(req, res) {
  if ((req.query || {}).rota === 'feedback') return rotaFeedback(req, res);
  if ((req.query || {}).rota === 'sair') return rotaSair(req, res);
  if ((req.query || {}).rota === 'agenda') return rotaAgenda(req, res); // /api/agenda/ (vercel.json)
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  res.setHeader('Cache-Control', 'no-store');
  if ((req.query || {}).rota === 'quem') { const a = lojaDoToken(req); return a ? responde(res, 200, { a }) : responde(res, 401, { erro: 'Entre de novo no painel.' }); } // o planner da Thayany confere aqui o login do painel
  if (req.method === 'GET') {
    if ((req.query || {}).o) {
      const o = daOferta(req.query.o);
      if (!o) return responde(res, 410, { erro: 'Este link venceu ou está incompleto. Peça um novo no WhatsApp.' });
      return responde(res, 200, { oferta: { ...o, desconto: undefined, porque: explica(o) } });
    }
    const cupom = achaCupom((req.query || {}).cupom);
    const planos = Object.keys(PLANOS).map((n) => ({ nome: n, cheio: PLANOS[n].m * 100, prazo: PLANOS[n].prazo, m: cota(n, 'm', cupom).cents, a: cota(n, 'a').cents, aMes: cota(n, 'a').cents / 12 }));
    return responde(res, 200, { planos, cupom });
  }
  if (req.method !== 'POST') return responde(res, 405, { erro: 'Método não aceito.' });
  const b = corpo(req);
  const q = b.o ? daOferta(b.o) : cota(String(b.plano || ''), b.per, b.cupom);
  if (!q) return responde(res, 400, { erro: b.o ? 'Este link venceu. Peça um novo no WhatsApp.' : 'Escolha um plano.' });
  const negocio = txt(b.negocio, 60), nome = txt(b.nome, 60), email = String(b.email || '').trim().toLowerCase().slice(0, 120);
  let whatsapp = String(b.whatsapp || '').replace(/\D/g, '');
  if (/^55\d{10,11}$/.test(whatsapp)) whatsapp = whatsapp.slice(2);
  if (!negocio) return responde(res, 400, { erro: 'Escreva o nome do negócio.' });
  if (!nome) return responde(res, 400, { erro: 'Escreva o seu nome.' });
  if (!/^[1-9]\d{9,10}$/.test(whatsapp)) return responde(res, 400, { erro: 'Confira o WhatsApp, com DDD.' });
  if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)) return responde(res, 400, { erro: 'Confira o e-mail.' });
  try {
    return responde(res, 200, await criaLinkAssinatura({ ...q, oferta: !!b.o, negocio, nome, whatsapp: '55' + whatsapp, email }));
  } catch (e) {
    console.error('assinar', e.message);
    return responde(res, 502, { erro: 'O pagamento não abriu agora. Tente de novo ou chame a gente no WhatsApp.' });
  }
}
