// POST /api/entrar {a, email, senha} -> {token}
import { cors, responde, corpo, conta, confereSenha, criaToken, espera, APELIDO, registra } from './_lib.js';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return responde(res, 405, { erro: 'Método não aceito.' });
  const { a, email, senha } = corpo(req);
  const ap = String(a || '').trim().toLowerCase();
  await espera(400);
  if (!APELIDO.test(ap)) return responde(res, 400, { erro: 'Confira o endereço da loja.' });
  const c = await conta(ap);
  if (!c) return responde(res, 404, { erro: 'Essa loja ainda não tem acesso criado. Use "Primeiro acesso".' });
  if (String(email || '').trim().toLowerCase() !== c.email || !confereSenha(senha || '', c)) {
    await registra(ap, 'entrar-erro');
    return responde(res, 401, { erro: 'E-mail ou senha não conferem.' });
  }
  await registra(ap, 'entrar');
  return responde(res, 200, { token: criaToken(ap), a: ap });
}
