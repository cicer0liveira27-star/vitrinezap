// POST /api/primeiro-acesso {a, convite, email, senha} -> cria a conta da dona com o código de convite.
import { cors, responde, corpo, conta, salvaConta, semente, hashSenha, sha256, criaToken, espera, APELIDO, registra } from './_lib.js';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return responde(res, 405, { erro: 'Método não aceito.' });
  const { a, convite, email, senha } = corpo(req);
  const ap = String(a || '').trim().toLowerCase();
  const em = String(email || '').trim().toLowerCase();
  await espera(600);
  if (!APELIDO.test(ap)) return responde(res, 400, { erro: 'Confira o endereço da loja.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return responde(res, 400, { erro: 'Digite um e-mail válido.' });
  if (String(senha || '').length < 8) return responde(res, 400, { erro: 'A senha precisa ter pelo menos 8 caracteres.' });
  const d = await semente(ap); // o convite fica só no arquivo do servidor, nunca no Blob público
  if (!d || !d.conviteHash) return responde(res, 404, { erro: 'Loja não encontrada.' });
  const atual = await conta(ap);
  const cod = String(convite || '').trim().toUpperCase();
  if (sha256(cod) !== d.conviteHash) return responde(res, 401, { erro: 'Código de convite não confere.' });
  // Um convite só cria a conta uma vez; um convite novo (trocado pela Vitrinezap) permite refazer o acesso.
  if (atual && atual.convite === d.conviteHash) return responde(res, 409, { erro: 'Esse convite já foi usado. Entre com seu e-mail e senha.' });
  await salvaConta(ap, { email: em, ...hashSenha(senha), convite: d.conviteHash, criada: new Date().toISOString() }, atual ? atual._urls : []);
  await registra(ap, 'primeiro-acesso');
  return responde(res, 200, { token: criaToken(ap), a: ap });
}
