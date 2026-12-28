// Venda de material digital pela InfinitePay da PRÓPRIA cliente. Hoje: só o Planner da Thayany.
// Na Vercel: INFINITETAG_<APELIDO> (a tag dela) e MATERIAL_<APELIDO>_<PRODUTO> (link https do arquivo; fica aqui porque os dados do painel são públicos).
// O preço vem do painel. Se faltar qualquer peça, o checkout fica desligado e o botão segue como antes (WhatsApp ou link de venda).
import { put, list } from '@vercel/blob';
import crypto from 'node:crypto';
import { dadosInternos, chave, confere, registra, EMAIL_OK } from './_lib.js';
import { correioDaLoja, mandaDaLoja, cartaMaterial, cartaVenda } from './_correio-loja.js';

const VENDE = { thayanycosta: 'planner-2027' };
const env = (...p) => process.env[p.join('_').replace(/-/g, '_').toUpperCase()] || '';
const txt = (v, max) => String(v || '').replace(/[\s<>]+/g, ' ').trim().slice(0, max);
export const VENDA = /^lj-([a-z0-9]{1,40})-[0-9a-f]{32}$/;
export const reais = (c) => 'R$ ' + (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
// "47", "47,00", "R$ 1.047,90" ou "19.90" -> centavos. O que não der para entender vira 0.
export function centavos(v) {
  const s = String(v || '').replace(/^\s*R\$\s*/i, '').trim();
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(s)) return 0;
  const n = /,/.test(s) || /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s;
  const c = Math.round(Number(n) * 100); return c >= 100 && c <= 1000000 ? c : 0;
}

export async function vendaDaLoja(a) {
  const id = Object.hasOwn(VENDE, a) ? VENDE[a] : null; if (!id) return null;
  const d = await dadosInternos(a), x = ((d && d.produtos) || []).find((p) => p.id === id), c = correioDaLoja(a);
  const tag = env('INFINITETAG', a).replace(/^\$/, ''), material = env('MATERIAL', a, id), cents = x ? centavos(x.preco) : 0, faltas = [];
  if (!x || x.ativo === false) faltas.push('Deixar o produto ligado no site');
  if (!cents) faltas.push('Colocar o preço na aba Produtos');
  if (!/^[\w.-]{2,40}$/.test(tag)) faltas.push('Informar a InfiniteTag à Vitrinezap');
  if (!/^https:\/\/[^\s"'<>]+$/.test(material)) faltas.push('Mandar o arquivo do material à Vitrinezap');
  if (!c || !c.chave || !c.caixa) faltas.push('Conectar a conta do Resend');
  return { id, nome: x ? x.nome : id, cents, tag, material, site: c.site, caixa: c.caixa, faltas, ligado: !faltas.length };
}

// O pedido tem nome e e-mail de quem compra: vai cifrado, porque o armazenamento abre por link.
const cofre = () => crypto.createHash('sha256').update('vendas:').update(chave()).digest();
function fecha(o) { const iv = crypto.randomBytes(12), k = crypto.createCipheriv('aes-256-gcm', cofre(), iv), t = Buffer.concat([k.update(JSON.stringify(o), 'utf8'), k.final()]); return Buffer.concat([iv, k.getAuthTag(), t]).toString('base64'); }
function abre(s) { const b = Buffer.from(s, 'base64'), k = crypto.createDecipheriv('aes-256-gcm', cofre(), b.subarray(0, 12)); k.setAuthTag(b.subarray(12, 28)); return JSON.parse(Buffer.concat([k.update(b.subarray(28)), k.final()]).toString('utf8')); }
const guarda = (a, nome, o) => put('vendas/' + a + '/' + nome + '.txt', fecha(o), { access: 'public', addRandomSuffix: true, contentType: 'text/plain', cacheControlMaxAge: 60 });

export async function criaCompra(a, b) {
  const v = await vendaDaLoja(a), nao = (s, erro) => Object.assign(new Error(erro), { st: s, aviso: erro });
  if (!v || !v.ligado || String(b.id || '') !== v.id) throw nao(400, 'Este material ainda não está à venda por aqui. Chame no WhatsApp.');
  const nome = txt(b.nome, 60), email = String(b.email || '').trim().toLowerCase().slice(0, 120);
  if (!nome) throw nao(400, 'Escreva o seu nome.');
  if (!EMAIL_OK.test(email)) throw nao(400, 'Confira o e-mail. É nele que o material chega.');
  const nsu = 'lj-' + a + '-' + crypto.randomBytes(16).toString('hex');
  const r = await fetch('https://api.checkout.infinitepay.io/links', {
    method: 'POST', signal: AbortSignal.timeout(9000), headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ handle: v.tag, items: [{ description: v.nome.slice(0, 100), price: v.cents, quantity: 1 }], order_nsu: nsu, redirect_url: v.site + 'obrigado/', webhook_url: v.site + 'api/infinitepay/', customer: { name: nome, email } }),
  });
  const j = await r.json().catch(() => ({})), url = j.url || j.link || j.checkout_url || (j.data && (j.data.url || j.data.link));
  if (!r.ok || !/^https:\/\/([\w-]+\.)*infinitepay\.(io|com\.br)\//.test(url || '')) throw new Error('InfinitePay ' + r.status + ' ' + (j.error || 'sem link'));
  await guarda(a, nsu, { nsu, id: v.id, produto: v.nome, cents: v.cents, tag: v.tag, nome, email, criado: new Date().toISOString() });
  await registra(a, 'pedido-online');
  return { url };
}

// Chamado pelo aviso da InfinitePay e pela página de obrigado. Entrega uma vez só, mesmo que os dois cheguem juntos (o Resend ignora o id repetido).
export async function confirmaVenda({ order_nsu, transaction_nsu, slug }) {
  const m = VENDA.exec(String(order_nsu || ''));
  if (!m || !transaction_nsu || !slug) return { ok: false, erro: 'Dados do pagamento incompletos.' };
  const a = m[1], { blobs } = await list({ prefix: 'vendas/' + a + '/' + order_nsu }), ped = blobs.find((b) => !b.pathname.includes(order_nsu + '-pago')), pago = blobs.some((b) => b.pathname.includes(order_nsu + '-pago'));
  if (!ped) return { ok: false, erro: 'Cobrança não encontrada.' };
  const r = await fetch(ped.url, { cache: 'no-store' }); if (!r.ok) throw new Error('venda ' + r.status);
  const p = abre(await r.text()), j = await confere(p.tag, { order_nsu, transaction_nsu, slug });
  if (!j || !(Number(j.paid_amount ?? j.amount) >= p.cents)) return { ok: false, erro: 'Pagamento ainda não confirmado.' };
  const link = env('MATERIAL', a, p.id), curto = order_nsu.slice(-8).toUpperCase(), volta = { ok: true, venda: true, nome: p.nome.split(' ')[0], produto: p.produto, email: p.email.replace(/^(.{2}).*(@.*)$/, '$1•••$2'), link, enviado: true };
  if (pago) return volta;
  try {
    await mandaDaLoja(a, [cartaMaterial(a, { para: p.email, nome: p.nome, produto: p.produto, link, pedido: curto }), cartaVenda(a, { produto: p.produto, valor: reais(p.cents), nome: p.nome, email: p.email, pedido: curto })], 'venda-' + order_nsu);
  } catch (e) { console.error('entrega', order_nsu, e.message); return { ...volta, enviado: false }; } // a InfinitePay avisa de novo e a entrega é refeita
  await guarda(a, order_nsu + '-pago', { ...p, pago: new Date().toISOString(), transacao: String(transaction_nsu).slice(0, 80) });
  await registra(a, 'pagou');
  return volta;
}
