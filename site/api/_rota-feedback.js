// /api/feedback/ entra por aqui (regra no vercel.json, atendida pelo assinar.js): o plano da Vercel aceita só 12 funções.
// GET -> feedbacks da página de vendas. GET ?c= -> dados do link do cliente. POST {c, notas, comentario, publicar} -> grava a resposta.
import { cors, responde, corpo, leCobranca } from './_lib.js';
import { lojaDoLink, quemE, limpaFeedback, leFeedbacks, gravaFeedback, lePublico } from './_feedback.js';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  const post = req.method === 'POST', b = post ? corpo(req) : req.query || {};
  if (!post && req.method !== 'GET') return responde(res, 405, { erro: 'Método não aceito.' });
  if (!post && !b.c) {
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=600');
    return responde(res, 200, await lePublico());
  }
  res.setHeader('Cache-Control', 'no-store');
  try {
    const a = lojaDoLink(b.c), base = a && await leCobranca(), q = a && await quemE(a, base);
    if (!q) return responde(res, 404, { erro: 'Este link está incompleto. Peça um novo no WhatsApp.' });
    const antes = (await leFeedbacks(a))[a];
    if (!post) return responde(res, 200, { ...q, google: base.config.google || '', resposta: antes ? { notas: antes.notas, comentario: antes.comentario, publicar: antes.publicar } : null });
    const f = limpaFeedback(b);
    if (!f) return responde(res, 400, { erro: 'Dê uma nota em cada pergunta e diga se podemos mostrar.' });
    if (antes && antes.oculto) f.oculto = true; // quem foi oculto no painel continua oculto se mudar a resposta
    await gravaFeedback(a, f, antes ? antes._urls : []);
    return responde(res, 200, { ok: true });
  } catch (e) {
    console.error('feedback', e.message);
    return responde(res, 500, { erro: 'Não deu para enviar agora. Tente de novo em instantes.' });
  }
}
