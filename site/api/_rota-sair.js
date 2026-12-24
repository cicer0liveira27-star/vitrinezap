// /api/assinar/?rota=sair&c= : link "Não quero mais receber" das promoções. Cobrança e recibo continuam chegando.
// Abrir o link só mostra o botão (o antivírus do e-mail abre links sozinho); quem tira da lista é o POST.
import { leCobranca, salvaCobranca, lojaDoSair } from './_lib.js';

const pagina = (t, x, botao) => `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${t} | Vitrinezap</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#F3F6F4;color:#0B2B26;font:17px/1.5 system-ui,sans-serif"><main style="max-width:420px;padding:32px 24px;text-align:center"><img src="/assets/marca.svg" width="56" height="56" alt="Vitrinezap"><h1 style="font-size:26px;line-height:1.2;letter-spacing:-.02em">${t}</h1><p>${x}</p>${botao ? '<form method="post"><button style="border:0;border-radius:28px;padding:15px 28px;background:#C9301F;color:#fff;font:600 17px system-ui;cursor:pointer">Parar de receber promoções</button></form>' : ''}</main></body></html>`;

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Cache-Control', 'no-store');
  const diz = (s, ...x) => res.status(s).end(pagina(...x));
  const a = lojaDoSair(req.query.c);
  if (!a) return diz(404, 'Link incompleto', 'Abra de novo pelo e-mail ou responda a mensagem pedindo para sair da lista.');
  if (req.method !== 'POST') return diz(200, 'Não quer mais promoções?', 'Você continua recebendo só o que é da sua assinatura: cobranças e recibos.', true);
  try {
    const base = await leCobranca(), c = base.clientes[a];
    if (c && !c.semPromo) { c.semPromo = true; await salvaCobranca(base); }
    return diz(200, 'Pronto, você saiu da lista', 'Não vamos mais mandar promoções. Cobranças e recibos continuam chegando.');
  } catch (e) { console.error('sair', e.message); return diz(500, 'Não deu certo agora', 'Tente de novo em instantes.'); }
}
