// Rodar: node --experimental-test-module-mocks --test site/testes/assinar.test.js   (InfinitePay e Blob simulados; nada é cobrado)
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const blobs = new Map(); let n = 0, pagoCents = 0, pago = true, ultimo = null, checou = null, resendFora = false; const cartas = [];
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
  if (u === 'https://api.resend.com/emails/batch') { cartas.push(...JSON.parse(o.body)); return J({ id: 'e' }, resendFora ? 500 : 200); }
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
  const CUP = new Function(h.match(/var CUPONS=[^\n]*?;(?= \/\*)/)[0] + 'return CUPONS')();
  assert.deepEqual(Object.fromEntries(Object.entries(CUP).map(([k, v]) => [k, v.p + v.t])), Object.fromEntries(Object.entries(CUPONS).map(([k, v]) => [k, v.p + v.t])));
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
  const c = (await clientes()).acaidoze; assert.equal(c.vence, lib.somaMes(lib.hojeISO(), 12)); assert.equal(c.mensal, 103.2); assert.equal(c.plano, 'Site para Google Ads');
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
const H = () => ({ authorization: 'Bearer ' + lib.criaTokenAdmin() });
const salva = (dados) => chama(admin, 'POST', { acao: 'salvar', a: 'velha', dados: { nome: 'Velha', plano: 'Catálogo', base: '159', ciclo: 'mensal', vence: '2027-03-10', ...dados } }, H());
const cobra = async () => (await chama(admin, 'POST', { acao: 'cobrar', tipo: 'mensal', a: 'velha' }, H())).j.cobranca;

test('desconto fixo com motivo, cupom e cobrança única por vencimento', async () => {
  assert.match((await salva({ desconto: { tipo: 'p', valor: '10' } })).j.erro, /motivo/);
  assert.match((await salva({ cupom: 'NADA' })).j.erro, /Cupom/);
  assert.equal((await salva({ desconto: { tipo: 'p', valor: '95', motivo: 'x' } })).s, 400);
  assert.equal((await salva({})).s, 200); assert.equal((await cobra()).valor, 159);
  const r = await salva({ cupom: 'nasceabella10', desconto: { tipo: 'v', valor: '20,00', motivo: 'Indicou amiga' } });
  assert.equal(r.j.loja.cobranca.mensal, 123.1);
  const k = await cobra(); assert.equal(k.valor, 123.1); assert.equal(k.cheio, 159); assert.match(k.motivo, /NASCEABELLA10 \+ R\$ 20 de desconto: Indicou amiga/);
  assert.equal((await clientes()).velha.cobrancas.filter((x) => x.status === 'aberta').length, 1);
  assert.equal((await cobra()).nsu, k.nsu);
});
test('desconto de uma vez só some depois de pago e volta ao desfazer', async () => {
  await salva({ desconto: { tipo: 'p', valor: '50', motivo: 'Atraso na entrega', uma: true } });
  const k = await cobra(); assert.equal(k.valor, 79.5); assert.equal((await clientes()).velha.mensal, 159); pagoCents = 7950;
  await chama(aviso, 'POST', { order_nsu: k.nsu, transaction_nsu: 't9', slug: 's' });
  let c = (await clientes()).velha; assert.equal(c.vence, '2027-04-10'); assert.equal(c.desconto, null); assert.equal(lib.valorDoCiclo(c), 159);
  await chama(admin, 'POST', { acao: 'desfazer', a: 'velha' }, H()); c = (await clientes()).velha; assert.equal(c.vence, '2027-03-10'); assert.equal(lib.valorDoCiclo(c), 79.5);
});
test('link de venda: valor vem assinado, não dá para mudar, e a pessoa entra com o desconto', async () => {
  assert.equal((await chama(admin, 'POST', { acao: 'link', dados: {} })).s, 401);
  const l = await chama(admin, 'POST', { acao: 'link', dados: { plano: 'Agenda', per: 'm', cupom: 'PSITHAY10', negocio: 'Studio Lua', nome: 'Bia', desconto: { tipo: 'p', valor: '20', motivo: 'Primeira cliente', uma: true } } }, H());
  assert.equal(l.s, 200); assert.equal(l.j.agora, 100.08); assert.equal(l.j.depois, 125.1);
  const o = new URL(l.j.url).searchParams.get('o'), g = await chama(assinar, 'GET', { o });
  assert.equal(g.j.oferta.cents, 10008); assert.equal(g.j.oferta.negocio, 'Studio Lua');
  const [t, sig] = o.split('.'), falso = Buffer.from(Buffer.from(t, 'base64url').toString().replace('"valor":20', '"valor":80')).toString('base64url');
  assert.equal((await chama(assinar, 'GET', { o: falso + '.' + sig })).s, 410); assert.equal((await chama(assinar, 'POST', { ...eu, o: falso + '.' + sig })).s, 400);
  const r = await chama(assinar, 'POST', { ...eu, plano: 'Só o site', negocio: 'Studio Lua', o }); assert.equal(ultimo.items[0].price, 10008); pagoCents = 10008;
  await chama(aviso, 'POST', { order_nsu: r.j.pedido, transaction_nsu: 't10', slug: 's' });
  const c = (await clientes()).studiolua; assert.equal(c.plano, 'Agenda'); assert.equal(c.mensal, 125.1); assert.equal(c.desconto, null); assert.equal(lib.valorDoCiclo(c), 125.1);
});
test('links curtos de indicação', async () => {
  const m = (await import('../middleware.js')).default, vai = (h, p) => m(new Request('https://' + h + p, { headers: { host: h } })).headers.get('location');
  for (const p of ['/nasceabella', '/NasceAbella/', '/nasceabela']) assert.equal(vai('vitrinezaphub.com.br', p), '/?cupom=NASCEABELLA10#planos');
  assert.equal(vai('vitrinezaphub.com.br', '/thay'), '/?cupom=PSITHAY10#planos'); assert.equal(vai('psithayanycosta.com.br', '/nasceabella'), null);
});
test('pagamento teste de R$ 1 confirma sem criar cliente', async () => {
  assert.equal((await chama(admin, 'POST', { acao: 'teste' })).s, 401);
  const antes = Object.keys(await clientes()).length, r = await chama(admin, 'POST', { acao: 'teste' }, H());
  assert.equal(r.s, 200); assert.equal(ultimo.items[0].price, 100); assert.equal(ultimo.handle, 'ciemtechpay'); pagoCents = 100;
  const g = await chama(aviso, 'GET', { order_nsu: r.j.pedido, transaction_nsu: 't11', slug: 's' });
  assert.equal(g.j.teste, true); assert.equal(Object.keys(await clientes()).length, antes);
});
test('logo do painel: troca e volta sem mexer no cadastro da loja', async () => {
  const nada = JSON.stringify([...blobs.keys()].filter((k) => k.startsWith('lojas/'))), jpg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString('base64');
  const vai = (imagem, h = H()) => chama(admin, 'POST', { acao: 'logo', a: 'ejemodafitness', imagem }, h);
  assert.equal((await vai(jpg, {})).s, 401); assert.equal((await vai('data:image/svg+xml;base64,PHN2Zz4=')).s, 400); assert.equal((await vai('data:image/jpeg;base64,AAAA')).s, 400);
  const r = await vai(jpg); assert.equal(r.j.loja.logoPainel, true); assert.match(r.j.loja.logo, /admin\/logos\/ejemodafitness/);
  assert.equal((await lib.dadosInternos('ejemodafitness')).logo, 'fotos/logo.svg');
  await vai(jpg); assert.equal([...blobs.keys()].filter((k) => k.startsWith('admin/logos/')).length, 1);
  const v = await vai(null); assert.equal(v.j.loja.logoPainel, false); assert.equal(v.j.loja.logo, '/clientes/ejemodafitness/fotos/logo.svg');
  assert.equal([...blobs.keys()].some((k) => k.startsWith('admin/logos/')), false);
  assert.equal(JSON.stringify([...blobs.keys()].filter((k) => k.startsWith('lojas/'))), nada);
});
test('feedback: link por cliente, estrelas, permissão e painel', async () => {
  const fb = (q, s) => assinar(Object.assign(q, { query: { ...q.query, rota: 'feedback' } }), s), adm = async () => (await chama(admin, 'GET', {}, H())).j, pub = async () => (await chama(fb, 'GET')).j;
  assert.deepEqual(await pub(), { total: 0, media: 0, itens: [] });
  const link = async (a) => new URL((await adm()).lojas.find((l) => l.a === a).linkFeedback).searchParams.get('c'), c = await link('ejemodafitness');
  assert.equal((await chama(fb, 'GET', { c: 'thayanycosta.' + c.split('.')[1] })).s, 404); assert.equal((await chama(fb, 'POST', { c: 'x.y' })).s, 404);
  const g = await chama(fb, 'GET', { c }); assert.equal(g.j.nome, 'Eje Moda Fitness'); assert.equal(g.j.resposta, null);
  const n = { atendimento: 5, praticidade: 4, visual: 5, resultado: 4 }, manda = (x) => chama(fb, 'POST', { c, notas: n, comentario: ' Amei  demais ', publicar: true, ...x });
  for (const x of [{ notas: { ...n, visual: 6 } }, { notas: { atendimento: 5 } }, { publicar: undefined }]) assert.equal((await manda(x)).s, 400);
  assert.equal((await manda({})).s, 200); let p = await pub(); assert.equal(p.media, 4.5); assert.equal(p.itens[0].comentario, 'Amei demais'); assert.equal(p.itens[0].logo, '/clientes/ejemodafitness/fotos/logo.svg');
  const c2 = await link('thayanycosta'); await chama(fb, 'POST', { c: c2, notas: { atendimento: 1, praticidade: 1, visual: 1, resultado: 1 }, comentario: 'Só para vocês', publicar: false });
  p = await pub(); assert.equal(p.itens.length, 1); assert.equal(p.total, 2); assert.equal(p.media, 2.75); assert.ok(!JSON.stringify(p).includes('Só para vocês'));
  assert.equal((await adm()).feedbacks.thayanycosta.comentario, 'Só para vocês');
  await chama(admin, 'POST', { acao: 'feedback', a: 'ejemodafitness', oculto: true }, H()); assert.equal((await pub()).itens.length, 0);
  await manda({ comentario: 'Mudei' }); assert.equal((await pub()).itens.length, 0);
  await chama(admin, 'POST', { acao: 'feedback', a: 'ejemodafitness', oculto: false }, H()); p = await pub(); assert.equal(p.itens[0].comentario, 'Mudei'); assert.equal(p.total, 2);
  assert.equal([...blobs.keys()].filter((k) => k.startsWith('feedbacks/ejemodafitness/')).length, 1);
  await chama(admin, 'POST', { acao: 'feedback', a: 'thayanycosta', apagar: true }, H()); assert.equal((await pub()).total, 1);
  assert.equal((await chama(admin, 'POST', { acao: 'feedback', a: 'ejemodafitness', oculto: true })).s, 401);
  await chama(admin, 'POST', { acao: 'pediu-feedback', a: 'anaraquel' }, H()); assert.ok((await clientes()).anaraquel.pediuFeedback);
});
test('link do Google: só do Google, vale para todos e não se perde', async () => {
  const g = (link) => chama(admin, 'POST', { acao: 'google', link }, H());
  assert.equal((await g('https://exemplo.com/x')).s, 400); assert.equal((await g('https://google.com.golpe.net/x')).s, 400);
  assert.equal((await g('https://g.page/r/abc/review')).s, 200);
  await chama(admin, 'POST', { acao: 'pediu-feedback', a: 'anaraquel' }, H());
  const j = (await chama(admin, 'GET', {}, H())).j; assert.equal(j.google, 'https://g.page/r/abc/review');
  const c = new URL(j.lojas.find((l) => l.a === 'anaraquel').linkFeedback).searchParams.get('c');
  assert.equal((await chama(assinar, 'GET', { c, rota: 'feedback' })).j.google, 'https://g.page/r/abc/review');
});
test('cabe no limite de 12 funções da Vercel, contando o middleware', async () => {
  const { readdir } = await import('node:fs/promises');
  assert.ok((await readdir(new URL('../api/', import.meta.url))).filter((f) => /^[^_].*\.js$/.test(f)).length + 1 <= 12);
});

test('com o Resend: confirma para o cliente, avisa o Cícero e uma falha não derruba a venda', async () => {
  Object.assign(process.env, { RESEND_API_KEY: 'k', AVISO_EMAIL: 'eu@x.com' });
  try {
    pago = true; pagoCents = 15900;
    const compra = async (negocio, t) => { const r = await chama(assinar, 'POST', { ...eu, negocio }); const v = { order_nsu: r.j.pedido, transaction_nsu: t, invoice_slug: 's' }; assert.equal((await chama(aviso, 'POST', v)).s, 200); return v; };
    const v = await compra('Loja <b>', 'r1');
    assert.deepEqual(cartas.map((c) => [c.to[0], c.reply_to]), [['ana@x.com', lib.CONTATO], ['eu@x.com', 'ana@x.com']]);
    assert.ok(cartas.every((c) => c.from.endsWith('@vitrinezaphub.com.br>') && !c.html.includes('Loja <b>')));
    await chama(aviso, 'POST', v); assert.equal(cartas.length, 2); // aviso repetido não manda de novo
    resendFora = true; await compra('Outra Loja', 'r2');
  } finally { delete process.env.RESEND_API_KEY; delete process.env.AVISO_EMAIL; }
});
test('e-mail de teste: só com login, só para o Cícero e sem criar cliente', async () => {
  const vai = (h) => chama(admin, 'POST', { acao: 'teste-email' }, h), antes = Object.keys(await clientes()).length;
  assert.equal((await vai({})).s, 401); assert.equal((await vai(H())).s, 502); // sem a chave, explica o que falta
  Object.assign(process.env, { RESEND_API_KEY: 'k', AVISO_EMAIL: 'eu@x.com' }); resendFora = false; cartas.length = 0;
  try {
    const r = await vai(H()); assert.equal(r.s, 200); assert.equal(r.j.para, 'eu@x.com');
    assert.equal(cartas.length, 6); assert.ok(cartas.every((c) => c.to[0] === 'eu@x.com' && c.subject.startsWith('[TESTE]')));
    cartas.length = 0; const dois = (para) => chama(admin, 'POST', { acao: 'teste-email', para }, H());
    assert.equal((await dois('eu@x.com, Ela@x.com')).j.para, 'eu@x.com e ela@x.com'); assert.equal(cartas.filter((c) => c.to[0] === 'ela@x.com').length, 5); assert.equal(cartas.length, 11);
    assert.equal((await dois('a@x.com b@x.com c@x.com d@x.com')).s, 400); assert.equal((await dois('errado')).s, 400); assert.equal(cartas.length, 11);
    resendFora = true; assert.match((await vai(H())).j.erro, /Resend 500/);
  } finally { delete process.env.RESEND_API_KEY; delete process.env.AVISO_EMAIL; resendFora = false; }
  assert.equal(Object.keys(await clientes()).length, antes);
});
const comResend = async (f) => { Object.assign(process.env, { RESEND_API_KEY: 'k', AVISO_EMAIL: 'eu@x.com' }); resendFora = false; cartas.length = 0; try { await f(); } finally { delete process.env.RESEND_API_KEY; delete process.env.AVISO_EMAIL; resendFora = false; } };
test('cobrança por e-mail leva o link da InfinitePay e o pagamento manda o "aprovado" uma vez só', () => comResend(async () => {
  const dados = { nome: 'Loja E-mail', contato: 'bia lima', email: '', plano: 'Catálogo', base: '159', ciclo: 'mensal', cupom: 'PSITHAY10', vence: lib.hojeISO() };
  const vai = (b) => chama(admin, 'POST', { a: 'loja-email', ...b }, H());
  assert.equal((await vai({ acao: 'salvar', dados })).s, 200);
  const nsu = (await vai({ acao: 'cobrar', tipo: 'mensal' })).j.cobranca.nsu;
  assert.match((await vai({ acao: 'cobrar-email', nsu })).j.erro, /e-mail do cliente/); assert.equal(cartas.length, 0);
  await vai({ acao: 'salvar', dados: { ...dados, email: 'bia@x.com' } });
  assert.equal((await chama(admin, 'POST', { acao: 'cobrar-email', a: 'loja-email', nsu })).s, 401);
  assert.equal((await vai({ acao: 'cobrar-email', nsu })).s, 200);
  assert.equal(cartas[0].to[0], 'bia@x.com'); assert.match(cartas[0].subject, /R\$ 143,10, vence hoje/);
  for (const x of ['https://checkout.infinitepay.io/x', 'Bia, sua mensalidade chegou', 'R$ 159', 'PSITHAY10']) assert.ok(cartas[0].html.includes(x), x);
  assert.ok((await clientes())['loja-email'].cobrancas[0].email);
  pago = true; pagoCents = 14310; const v = { order_nsu: nsu, transaction_nsu: 'e1', slug: 's' };
  await chama(aviso, 'POST', v); await chama(aviso, 'POST', v);
  assert.equal(cartas.length, 2); assert.match(cartas[1].subject, /Pagamento aprovado! Curta a sua assinatura, Bia/);
  assert.equal((await vai({ acao: 'cobrar-email', nsu })).s, 400); // já paga
}));
test('promoção: prévia, teste e envio; quem sai da lista não recebe mais', () => comResend(async () => {
  const dados = { ...lib.promoAnual(), titulo: 'Oi <b>' }, vai = (modo, x = {}) => chama(admin, 'POST', { acao: 'promo', modo, dados, ...x }, H());
  const ver = (await vai('ver')).j; assert.ok(ver.quantos >= 1 && !ver.html.includes('Oi <b>')); assert.equal(cartas.length, 0);
  assert.equal((await vai('ver', { dados: { ...dados, link: 'javascript:alert(1)' } })).s, 400); assert.equal((await vai('ver', { dados: { ...dados, cupom: 'NAOEXISTE' } })).s, 400);
  await vai('teste'); assert.deepEqual(cartas.map((c) => c.to[0]), ['eu@x.com']); cartas.length = 0;
  assert.equal((await vai('enviar', { quantos: 999 })).s, 400); assert.equal(cartas.length, 0);
  assert.equal((await vai('enviar', { quantos: ver.quantos })).j.enviados, ver.quantos);
  assert.equal(new Set(cartas.map((c) => c.to[0])).size, ver.quantos);
  const bia = cartas.find((c) => c.to[0] === 'bia@x.com'), sair = bia.headers['List-Unsubscribe'].slice(1, -1), c = new URL(sair).searchParams.get('c');
  const abre = (method, q) => new Promise((ok) => { let s; const res = { setHeader() { return res; }, status(n) { s = n; return res; }, end(t) { ok({ s, t }); } }; assinar({ method, query: { rota: 'sair', c: q }, headers: {} }, res); });
  assert.equal((await abre('POST', c + 'x')).s, 404);
  assert.match((await abre('GET', c)).t, /<form method="post">/); assert.ok(!(await clientes())['loja-email'].semPromo); // abrir não tira
  await abre('POST', c); assert.equal((await clientes())['loja-email'].semPromo, true);
  assert.equal((await vai('ver')).j.quantos, ver.quantos - 1);
}));
