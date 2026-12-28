// Rodar: node --experimental-test-module-mocks --test site/testes/venda-loja.test.js   (InfinitePay, Resend e Blob simulados; nada é cobrado nem enviado)
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
const blobs = new Map(); let n = 0, pago = false, valor = 0, link = null, checou = null, resend = 200; const cartas = [];
mock.module('@vercel/blob', { namedExports: {
  put: async (p, c, o) => { const k = o.addRandomSuffix ? p.replace(/(\.\w+)$/, '-' + (++n) + '$1') : p; blobs.set(k, c); return { url: 'https://blob/' + k }; },
  list: async ({ prefix }) => ({ blobs: [...blobs.keys()].filter((k) => k.startsWith(prefix)).map((k) => ({ pathname: k, url: 'https://blob/' + k, uploadedAt: new Date() })) }),
  head: async (p) => { if (!blobs.has(p)) throw new Error('404'); return { url: 'https://blob/' + p }; }, del: async () => {} } });
const J = (o, status = 200) => new Response(JSON.stringify(o), { status });
globalThis.fetch = async (u, o) => {
  if (u.startsWith('https://blob/')) return new Response(blobs.get(u.slice(13).split('?')[0]));
  if (u.endsWith('/links')) { link = JSON.parse(o.body); return J({ url: 'https://checkout.infinitepay.com.br/x' }); }
  if (u.endsWith('/payment_check')) { checou = JSON.parse(o.body); return J({ success: true, paid: pago, amount: valor, paid_amount: valor }); }
  if (u.includes('resend')) { if (resend === 200) cartas.push({ auth: o.headers.Authorization, id: o.headers['Idempotency-Key'], l: JSON.parse(o.body) }); return J({}, resend); }
  throw new Error('rede ' + u); };
Object.assign(process.env, { BLOB_READ_WRITE_TOKEN: 'y', RESEND_API_KEY: 'chave-vitrinezap', AVISO_EMAIL: 'eu@x.com' });
const lib = await import('../api/_lib.js'), vl = await import('../api/_venda-loja.js'), rota = (await import('../api/assinar.js')).default, aviso = (await import('../api/infinitepay.js')).default;
const chama = (f, method, x = {}, q = {}, h = {}) => new Promise((ok, no) => { let s; const res = { setHeader() { return res; }, status(c) { s = c; return res; }, end(t) { ok({ s, j: t ? JSON.parse(t) : null }); } }; f({ method, headers: h, body: x, query: q }, res).catch(no); });
const T = 'thayanycosta', R = { rota: 'compra', a: T }, eu = { a: T, id: 'planner-2027', nome: 'Ana <b>', email: 'Ana@X.com' };
const preco = async (v) => { const d = await lib.dadosInternos(T); d.produtos.find((x) => x.id === 'planner-2027').preco = v; await lib.salvaDados(T, d); };
test('preço escrito de vários jeitos', () => { for (const [a, b] of [['47', 4700], ['47,00', 4700], ['R$ 47,90', 4790], ['1.047,90', 104790], ['1.047', 104700], ['19.90', 1990], ['', 0], ['a combinar', 0], ['0,50', 0], ['4,700', 0]]) assert.equal(vl.centavos(a), b, a); });
test('desligado até ter tudo, e diz o que falta', async () => {
  assert.equal((await chama(rota, 'GET', {}, R)).j.ligado, false); assert.equal((await chama(rota, 'POST', eu, R)).s, 400); assert.equal(link, null);
  assert.deepEqual((await chama(rota, 'GET', {}, { rota: 'compra', a: 'constructor' })).j, { ligado: false });
  const c = await chama(rota, 'GET', {}, { rota: 'correio' }, { authorization: 'Bearer ' + lib.criaToken(T) }); assert.equal(c.j.venda.faltas.length, 4);
  Object.assign(process.env, { INFINITETAG_THAYANYCOSTA: '$tagdela', MATERIAL_THAYANYCOSTA_PLANNER_2027: 'https://arquivo.com/segredo', RESEND_API_KEY_THAYANYCOSTA: 'chave-dela', EMAIL_THAYANYCOSTA: 'dona@x.com' });
  assert.equal((await vl.vendaDaLoja(T)).ligado, false); await preco('47,00');
  const g = await chama(rota, 'GET', {}, R); assert.deepEqual(g.j, { produto: 'planner-2027', ligado: true });
});
let nsu;
test('compra: conta dela, preço do cadastro, dados cifrados', async () => {
  for (const [k, v] of [['nome', ''], ['email', 'x'], ['id', 'retrospectiva']]) assert.equal((await chama(rota, 'POST', { ...eu, [k]: v }, R)).s, 400, k);
  const r = await chama(rota, 'POST', { ...eu, cents: 1, preco: '1' }, R); assert.equal(r.s, 200); nsu = link.order_nsu;
  assert.equal(link.handle, 'tagdela'); assert.equal(link.items[0].price, 4700); assert.equal(link.redirect_url, 'https://psithayanycosta.com.br/obrigado/'); assert.equal(link.webhook_url, 'https://psithayanycosta.com.br/api/infinitepay/'); assert.match(nsu, vl.VENDA);
  const g = [...blobs].filter(([k]) => k.startsWith('vendas/')); assert.equal(g.length, 1); assert.ok(!/ana|x\.com|segredo/i.test(g[0][1].replace(/[A-Za-z0-9+/=]{40,}/, '')));
});
test('só entrega com pagamento conferido, no valor, e uma vez só', async () => {
  const w = { order_nsu: nsu, transaction_nsu: 't1', invoice_slug: 's' }, q = { order_nsu: nsu, transaction_nsu: 't1', slug: 's' };
  assert.equal((await chama(aviso, 'POST', w)).s, 400); let g = await chama(aviso, 'GET', {}, q); assert.equal(g.j.ok, false); assert.ok(!JSON.stringify(g.j).includes('segredo'));
  pago = true; valor = 100; assert.equal((await chama(aviso, 'POST', w)).s, 400); assert.equal(cartas.length, 0);
  valor = 4700; resend = 500; const f = await chama(aviso, 'POST', w); assert.equal(f.s, 400); g = await chama(aviso, 'GET', {}, q); assert.equal(g.j.ok, true); assert.equal(g.j.enviado, false); assert.equal(g.j.link, 'https://arquivo.com/segredo');
  resend = 200; const o = await chama(aviso, 'POST', w); assert.equal(o.s, 200); assert.deepEqual(o.j, { ok: true });
  assert.equal(checou.handle, 'tagdela'); assert.equal(cartas.length, 1); assert.equal(cartas[0].auth, 'Bearer chave-dela'); assert.deepEqual(cartas[0].l.map((m) => m.to[0]), ['ana@x.com', 'dona@x.com']); assert.ok(cartas[0].l[0].html.includes('https://arquivo.com/segredo')); assert.ok(!cartas[0].l[1].html.includes('segredo'));
  await chama(aviso, 'POST', w); g = await chama(aviso, 'GET', {}, q); assert.equal(cartas.length, 1); assert.equal(g.j.email, 'an•••@x.com');
  assert.equal((await chama(aviso, 'POST', { ...w, order_nsu: 'lj-thayanycosta-' + '0'.repeat(32) })).s, 200); // não é nossa: sem reenvio
});
