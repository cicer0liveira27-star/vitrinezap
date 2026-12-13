// POST /api/senha {atual, nova} com login -> troca a senha.
import { cors, responde, corpo, conta, salvaConta, confereSenha, hashSenha, lojaDoToken, registra } from './_lib.js';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return responde(res, 405, { erro: 'Método não aceito.' });
  const a = lojaDoToken(req);
  if (!a) return responde(res, 401, { erro: 'Entre de novo no painel.' });
  const { atual, nova } = corpo(req);
  if (String(nova || '').length < 8) return responde(res, 400, { erro: 'A senha nova precisa ter pelo menos 8 caracteres.' });
  const c = await conta(a);
  if (!c || !confereSenha(atual || '', c)) return responde(res, 401, { erro: 'A senha atual não confere.' });
  await salvaConta(a, { ...c, ...hashSenha(nova) }, c._urls);
  await registra(a, 'senha');
  return responde(res, 200, { ok: true });
}
