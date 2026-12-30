// node --test --experimental-test-module-mocks testes/agenda.test.js
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

process.env.BLOB_READ_WRITE_TOKEN = 'teste'; process.env.VERCEL_ENV = 'production'; process.env.RESEND_API_KEY = 'x'; process.env.AVISO_EMAIL = 'eu@x.com';
const B = new Map(), tag = (b) => '"' + crypto.createHash('md5').update(b).digest('hex') + '"', dorme = () => new Promise((r) => setTimeout(r, Math.random() * 12));
mock.module('blob-novo', { namedExports: {
  async get(p) { await dorme(); const b = B.get(p); return b ? { statusCode: 200, stream: new Blob([b]).stream(), blob: { etag: tag(b) } } : null; },
  async put(p, b, o) { await dorme(); const t = B.get(p); if (o.ifMatch ? !t || tag(t) !== o.ifMatch : t && !o.allowOverwrite) throw Object.assign(new Error(o.ifMatch ? 'ETag mismatch' : 'This blob already exists'), { name: 'BlobPreconditionFailedError' }); B.set(p, Buffer.from(b)); },
} });
mock.module('@vercel/blob', { namedExports: { put() {}, head() {}, list() { return { blobs: [] }; }, del() {} } });
const mail = [], pago = new Map(); let linkRuim = false;
globalThis.fetch = async (u, o) => {
  u = String(u); const b = JSON.parse(o.body);
  if (u.includes('resend')) { mail.push(...b); return new Response('{}'); }
  if (u.endsWith('/links')) return linkRuim ? new Response('{}', { status: 400 }) : Response.json({ url: 'https://checkout/' + b.order_nsu });
  return Response.json(pago.has(b.order_nsu) ? { success: true, paid: true, amount: pago.get(b.order_nsu) } : { success: true, paid: false });
};
const { default: api } = await import('../api/_rota-agenda.js'), { criaToken } = await import('../api/_lib.js'), { hoje, soma, altera } = await import('../api/_agenda.js');
let ip = 0;
async function pede(r, body, { method = body ? 'POST' : 'GET', login = '', q = {}, a = 'hosanaraquel' } = {}) {
  const s = { h: {}, status(n) { this.st = n; return this; }, setHeader(k, v) { this.h[k] = v; return this; }, end(t) { this.j = t ? JSON.parse(t) : null; } };
  await api({ method, body, query: { a, r, ...q }, headers: { 'x-forwarded-for': '1.1.1.' + ++ip, ...(login ? { authorization: 'Bearer ' + login } : {}) } }, s); return { st: s.st, ...s };
}
const eu = criaToken('hosanaraquel'), d1 = soma(hoje(), 3), d2 = soma(hoje(), 4), todo = [[540, 720], [780, 1080]];
const base = (await pede('painel', undefined, { login: eu })).j.config, conf = (x) => pede('painel', { ...base, semana: Array(7).fill(todo), email: 'hosana@x.com', aberta: true, ...x }, { method: 'PUT', login: eu });
const cli = (x) => ({ servico_id: 's0', data: d1, hora: '09:00', nome: 'Ana Souza', whatsapp: '11 99999-000' + (x && x.n != null ? x.n : 1), email: 'ana@x.com', ...x });

test('fechada não aceita reserva e não mostra horários', async () => {
  const r = await pede(''); assert.equal(r.j.aberta, false); assert.deepEqual(r.j.livres, {});
  assert.equal((await pede('reservar', cli())).st, 400);
  assert.equal((await pede('', undefined, { a: 'barata' })).st, 404); assert.equal((await pede('', undefined, { a: '../x' })).st, 404);
});
test('painel só com o login dela', async () => {
  for (const l of ['', 'x.y.z', criaToken('anaraquel')]) for (const r of ['painel', 'painel/cancelar']) assert.equal((await pede(r, r === 'painel' ? undefined : { id: 'x' }, { login: l })).st, 401);
  assert.equal((await conf({ email: '' })).st, 400); assert.equal((await conf({ semana: [] })).st, 400); assert.equal((await conf({ pagaSite: true, tag: '' })).st, 400);
  assert.equal((await conf()).st, 200);
});
test('dez pessoas no mesmo horário: só uma fica', async () => {
  const l = await Promise.all(Array.from({ length: 10 }, (_, n) => pede('reservar', cli({ n }))));
  assert.equal(l.filter((x) => x.st === 200).length, 1); assert.ok(l.every((x) => [200, 409, 503].includes(x.st)));
  assert.equal(l.find((x) => x.st === 200).j.estado, 'confirmado'); assert.equal(mail.length, 2);
  assert.deepEqual((await pede('')).j.livres[d1], [[600, 720], [780, 1080]]);
  assert.equal((await pede('reservar', cli({ n: 5, hora: '08:30' }))).st, 409); // fora do expediente
  assert.equal((await pede('reservar', cli({ n: 5, hora: '11:30' }))).st, 409); // entraria no intervalo
  assert.equal((await pede('reservar', cli({ n: 5, data: soma(hoje(), 90) }))).st, 409);
});
test('horários diferentes ao mesmo tempo: todas ficam', async () => {
  const l = await Promise.all(['10:00', '11:00', '13:00'].map((hora, n) => pede('reservar', cli({ n: n + 20 - 20 + 6 - 6 + n, hora, whatsapp: '1198888000' + n }))));
  assert.deepEqual(l.map((x) => x.st), [200, 200, 200]);
});
test('o arquivo fica cifrado e o link não mostra dados pessoais', async () => {
  const b = B.get('agenda/hosanaraquel/agenda.bin'); assert.ok(!b.includes('Ana') && !b.includes('99999'));
  const r = await pede('reservar', cli({ hora: '14:00', whatsapp: '11977770001', obs: 'alergia' })), v = await pede('h/' + r.j.token);
  assert.equal(v.st, 200); const t = JSON.stringify(v.j); assert.ok(!t.includes('7777') && !t.includes('ana@') && !t.includes('alergia') && !t.includes('Souza'));
  assert.equal((await pede('h/' + 'x'.repeat(32))).st, 404);
  assert.equal((await pede('h/' + r.j.token + '/vou', {})).j.vou, true);
  const m = await pede('h/' + r.j.token + '/remarcar', { data: d2, hora: '09:00' }); assert.equal(m.j.data, d2); assert.equal(m.j.vou, false);
  assert.ok((await pede('')).j.livres[d1].some(([i, f]) => i <= 840 && f >= 900)); // o horário antigo voltou
});
test('bloqueio, marcação e cancelamento pelo painel', async () => {
  const b = await pede('painel/bloquear', { data: d2, ini: '13:00', fim: '18:00' }, { login: eu }); assert.equal(b.st, 200);
  assert.equal((await pede('reservar', cli({ data: d2, hora: '14:00', whatsapp: '11966660001' }))).st, 409);
  await pede('painel/liberar', { id: b.j.bloqueios[0].id }, { login: eu });
  assert.equal((await pede('painel/marcar', { servico_id: 's0', nome: 'Bia', data: d2, hora: '09:30' }, { login: eu })).st, 409);
  const m = await pede('painel/marcar', { servico_id: 's0', nome: 'Bia', data: d2, hora: '20:00' }, { login: eu }); assert.equal(m.st, 200);
  const x = m.j.horarios.find((y) => y.nome === 'Bia'); assert.ok(x.link && !('token' in x));
  const c = await pede('painel/cancelar', { id: x.id, avisar: true }, { login: eu }); assert.equal(c.j.horarios.find((y) => y.id === x.id).st, 'cancelado');
});
test('pagamento pelo site: prazo, conferência e valor', async () => {
  assert.equal((await conf({ pagaSite: true, tag: '$hosana' })).j.config.tag, 'hosana');
  const r = await pede('reservar', cli({ data: d2, hora: '13:00', whatsapp: '11955550001' })); assert.equal(r.j.estado, 'aguardando_pagamento'); const nsu = r.j.pagar_url.split('/').pop();
  assert.equal((await pede('reservar', cli({ data: d2, hora: '13:00', whatsapp: '11955550002' }))).st, 409);
  const p = { order_nsu: nsu, transaction_nsu: 't1', slug: 's1' };
  assert.equal((await pede('confirmar', p)).j.estado, 'aguardando_pagamento'); assert.equal((await pede('aviso', p)).st, 400);
  pago.set(nsu, 100); assert.equal((await pede('confirmar', p)).j.pago, false); // pagou menos
  pago.set(nsu, 4000); const n = mail.length, l = await Promise.all([pede('confirmar', p), pede('aviso', p)]); assert.equal(l[0].j.estado, 'confirmado'); assert.equal(l[1].st, 200); assert.equal(mail.length, n + 2);
  linkRuim = true; assert.equal((await pede('reservar', cli({ data: d2, hora: '15:00', whatsapp: '11955550003' }))).st, 502); linkRuim = false;
  assert.ok((await pede('')).j.livres[d2].some(([i, f]) => i <= 900 && f >= 960));
});
test('pagou depois do prazo e o horário já era de outra: escolhe um novo', async () => {
  const r = await pede('reservar', cli({ data: d2, hora: '15:00', whatsapp: '11944440001' })), nsu = r.j.pagar_url.split('/').pop();
  await altera('hosanaraquel', base, (d) => { d.horarios.find((x) => x.token === r.j.token).ate = new Date(0 + Date.now() - 1000).toISOString(); });
  assert.equal((await pede('h/' + r.j.token)).j.estado, 'expirado');
  assert.equal((await pede('painel/marcar', { servico_id: 's0', nome: 'Caio', data: d2, hora: '15:00' }, { login: eu })).st, 200);
  pago.set(nsu, 4000); assert.equal((await pede('confirmar', { order_nsu: nsu, transaction_nsu: 't', slug: 's' })).j.estado, 'pago_sem_horario');
  assert.equal((await pede('h/' + r.j.token + '/remarcar', { data: d2, hora: '16:00' })).j.estado, 'confirmado');
});
