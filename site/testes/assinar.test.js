// Rodar: node --experimental-test-module-mocks --test site/testes/assinar.test.js   (InfinitePay e Blob simulados; nada é cobrado)
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const blobs = new Map(); let n = 0, pagoCents = 0, pago = true, ultimo = null, checou = null;
mock.module('@vercel/blob', { namedExports: {
  put: async (p, c, o) => { const k = o.addRandomSuffix ? p.replace(/(\.\w+)$/, '-' + (++n) + '$1') : p; blobs.set(k, { c, d: Date.now() + n }); return { url: 'https://blob/' + k }; },
  list: async ({ prefix }) => ({ blobs: [...blobs].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => ({ pathname: k, url: 'https://blob/' + k, uploadedAt: new Date(v.d) })) }),
  head: async (p) => { if (!blobs.has(p)) throw new Error('404'); return { url: 'https://blob/' + p }; },
  del: async (us) => [].concat(us).forEach((u) => blobs.delete(u.replace('https://blob/', ''))),
} });
const J = (o, status = 200) => new Response(JSON.stringify(o), { status });
globalThis.fetch = async (u, o) => {
  if (u.startsWith('https://blob/')) { const b = blobs.get(u.slice(13).split('?')[0]); return b ? new Response(b.c) : new Response('', { status: 404 }); }
  if (u.endsWith('/links')) { ultimo = JSON.parse(o.body); return J({ url: 'https://checkout.infinitepay.io/x' }); }
  if (u.endsWith('/payment_check')) { checou = JSON.parse(o.body); return J({ success: true, paid: pago, amount: pagoCents, paid_amount: pagoCents }); }
  throw new Error('rede: ' + u);
};
process.env.ADMIN_SENHA = 'x'; process.env.BLOB_READ_WRITE_TOKEN = 'y';
const lib = await import('../api/_lib.js');
const { PLANOS, CUPONS, cota } = await import('../api/_planos.js');
const assinar = (await import('../api/assinar.js')).default, aviso = (await import('../api/infinitepay.js')).default, admin = (await import('../api/admin.js')).default;
const chama = (f, method, x = {}, headers = {}) => new Promise((ok, no) => { let s; const res = { setHeader() { return res; }, status(c) { s = c; return res; }, end(t) { ok({ s, j: t ? JSON.parse(t) : null }); } }; f({ method, headers, body: x, query: x }, res).catch(no); });
const eu = { plano: 'Catálogo', per: 'm', negocio: 'Eje Moda Fitness', nome: 'Ana', whatsapp: '(81) 99999-8888', email: 'ana@x.com' };
const clientes = async () => (await lib.leCobranca()).clientes;

test('preços e cupons iguais aos da página', async () => {
  const h = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const pag = [...h.matchAll(/\{n:'([^']+)'.*?\bm:(\d+),prazo:'([^']+)'/g)].map((m) => [m[1], +m[2], m[3]]);
  assert.deepEqual(pag, Object.entries(PLANOS).map(([k, v]) => [k, v.m, v.prazo]));
  assert.match(h, new RegExp('PSITHAY10:\\{p:' + CUPONS.PSITHAY10));
  assert.equal(cota('Agenda', 'a').cents, 133440); assert.equal(cota('Site para Google Ads', 'm', 'psithay10').cents, 11610);
  assert.equal(cota('Agenda', 'a', 'PSITHAY10').cents, 133440); assert.equal(cota('constructor', 'm'), null); assert.equal(cota('Agenda', 'm', 'constructor').cents, 13900);
});
test('assina, paga e entra no painel uma vez só', async () => {
  for (const [k, v] of [['plano', 'x'], ['per', 'z'], ['negocio', ''], ['nome', ''], ['whatsapp', '99'], ['email', 'a']]) assert.equal((await chama(assinar, 'POST', { ...eu, [k]: v })).s, 400, k);
  const r = await chama(assinar, 'POST', { ...eu, cents: 1 });
  assert.equal(r.s, 200); assert.equal(ultimo.handle, 'ciemtechpay'); assert.equal(ultimo.items[0].price, 15900);
  assert.deepEqual(await clientes(), {});
  const v = { order_nsu: r.j.pedido, transaction_nsu: 't1', invoice_slug: 's' };
  pago = false; pagoCents = 15900; assert.equal((await chama(aviso, 'POST', v)).s, 400);
  pago = true; pagoCents = 100; assert.equal((await chama(aviso, 'POST', v)).s, 400); assert.deepEqual(await clientes(), {});
  pagoCents = 15900; assert.equal((await chama(aviso, 'POST', v)).s, 200);
  const g = await chama(aviso, 'GET', { ...v, slug: 's' }); assert.equal(g.j.assinatura, true);
  const c = await clientes(); assert.equal(Object.keys(c).length, 1);
  assert.equal(Object.keys(c)[0], 'ejemodafitness-2'); // não encosta na loja que já existe
  const x = Object.values(c)[0]; assert.equal(x.vence, lib.somaMes(lib.hojeISO(), 1)); assert.equal(x.pagamentos.length, 1); assert.equal(x.whatsapp, '5581999998888');
});
test('anual: vence em 12 meses e a renovação cobra o ano', async () => {
  const r = await chama(assinar, 'POST', { ...eu, plano: 'Site para Google Ads', per: 'a', negocio: 'Açaí do Zé' }); pagoCents = 123840;
  assert.equal(ultimo.items[0].price, 123840);
  await chama(aviso, 'POST', { order_nsu: r.j.pedido, transaction_nsu: 't2', slug: 's' });
  const c = (await clientes()).acaidoze; assert.equal(c.vence, lib.somaMes(lib.hojeISO(), 12)); assert.equal(c.mensal, 103.2); assert.equal(c.plano, 'Google Ads');
  const h = { authorization: 'Bearer ' + lib.criaTokenAdmin() };
  const k = await chama(admin, 'POST', { acao: 'cobrar', tipo: 'mensal', a: 'acaidoze' }, h);
  assert.equal(k.s, 200); assert.equal(ultimo.items[0].price, 123840);
  await chama(aviso, 'POST', { order_nsu: k.j.cobranca.nsu, transaction_nsu: 't3', slug: 's' });
  assert.equal((await clientes()).acaidoze.vence, lib.somaMes(lib.hojeISO(), 24));
});
test('cobrança antiga é conferida na conta antiga; a nova sai na atual', async () => {
  const b = await lib.leCobranca(); b.clientes.velha = { nome: 'Velha', mensal: 79, dia: 10, vence: '2027-01-10', cobrancas: [{ nsu: 'vz-velha-abc', tipo: 'mensal', valor: 79, status: 'aberta', ref: '2027-01-10', url: 'u' }], pagamentos: [] };
  await lib.salvaCobranca(b);
  const k = await chama(admin, 'POST', { acao: 'cobrar', tipo: 'mensal', a: 'velha' }, { authorization: 'Bearer ' + lib.criaTokenAdmin() });
  assert.notEqual(k.j.cobranca.nsu, 'vz-velha-abc'); assert.equal(ultimo.handle, 'ciemtechpay');
  pagoCents = 7900; assert.equal((await chama(aviso, 'POST', { order_nsu: 'vz-velha-abc', transaction_nsu: 't4', slug: 's' })).s, 200);
  assert.equal(checou.handle, 'lucabarberclubtest'); assert.equal((await clientes()).velha.vence, '2027-02-10');
});
