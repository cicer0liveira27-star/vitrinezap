// Rodar: node --experimental-test-module-mocks --test site/testes/correio-loja.test.js   (Resend simulado; nada é enviado)
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
mock.module('@vercel/blob', { namedExports: { put: async () => ({}), list: async () => ({ blobs: [] }), head: async () => { throw new Error('404'); }, del: async () => {} } });
let env = [], status = 200;
globalThis.fetch = async (u, o) => { assert.equal(u, 'https://api.resend.com/emails/batch'); env.push({ auth: o.headers.Authorization, id: o.headers['Idempotency-Key'], l: JSON.parse(o.body) }); return new Response('{}', { status }); };
process.env.BLOB_READ_WRITE_TOKEN = 'y'; process.env.RESEND_API_KEY = 'chave-vitrinezap'; process.env.AVISO_EMAIL = 'eu@x.com';
const lib = await import('../api/_lib.js'), cl = await import('../api/_correio-loja.js'), rota = (await import('../api/assinar.js')).default;
const chama = (method, a) => new Promise((ok, no) => { let s; const res = { setHeader() { return res; }, status(c) { s = c; return res; }, end(t) { ok({ s, j: t ? JSON.parse(t) : null }); } }; rota({ method, headers: a ? { authorization: 'Bearer ' + lib.criaToken(a) } : {}, query: { rota: 'correio' }, body: {} }, res).catch(no); });
const T = 'thayanycosta';
test('sem a chave dela nada sai, nem pela chave da Vitrinezap', async () => {
  assert.equal((await chama('GET')).s, 401);
  assert.deepEqual((await chama('GET', 'ejemodafitness')).j, { tem: false }); assert.deepEqual((await chama('POST', 'constructor')).j, { tem: false });
  assert.equal((await chama('GET', T)).j.ligado, false); assert.equal((await chama('POST', T)).s, 400);
  await assert.rejects(cl.mandaDaLoja(T, [{ para: 'a@b.com' }], 'x')); assert.equal(env.length, 0);
});
test('com a chave: dois remetentes, resposta só no contato, nada da chave na resposta', async () => {
  process.env.RESEND_API_KEY_THAYANYCOSTA = 'chave-dela'; process.env.EMAIL_THAYANYCOSTA = 'dona@x.com';
  const g = await chama('GET', T); assert.equal(g.j.ligado, true); assert.ok(!JSON.stringify(g.j).includes('chave-dela'));
  assert.equal((await chama('POST', T)).s, 200);
  const [e] = env; assert.equal(e.auth, 'Bearer chave-dela'); assert.deepEqual(e.l.map((m) => m.from), ['Thayany Costa <contato@psithayanycosta.com.br>', 'Thayany Costa <naoresponda@psithayanycosta.com.br>']);
  assert.deepEqual(e.l.map((m) => m.to[0]), ['dona@x.com', 'dona@x.com']); assert.equal(e.l[0].reply_to, 'dona@x.com'); assert.ok(!('reply_to' in e.l[1]));
  status = 403; const r = await chama('POST', T); assert.equal(r.s, 502); assert.match(r.j.erro, /domínio/); status = 200;
});
test('modelos: texto do comprador não vira código, e link estranho é recusado', () => {
  const m = cl.cartaMaterial(T, { para: 'c@d.com', nome: '<b>Ana\r\nBcc: x', produto: 'Kit "Alta"', link: 'https://x.com/a?b=1&c=2', pedido: 'P1' });
  assert.equal(m.de, 'contato'); assert.ok(!m.html.includes('<b>Ana')); assert.ok(m.html.includes('b=1&#38;c=2')); assert.throws(() => cl.cartaMaterial(T, { link: 'javascript:1' }));
  const v = cl.cartaVenda(T, { produto: 'Kit', valor: 'R$ 47,00', nome: 'Ana', email: 'c@d.com' }); assert.equal(v.para, 'dona@x.com'); assert.equal(v.de, 'naoresponda'); assert.match(v.assunto, /R\$ 47,00/);
});
