// Cupons das parcerias na bio de jogador. Rodar: cd site && node --test testes/atleta.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { limpaAtleta, valeCupom, vitrineAtleta, comLogo } from '../api/_atleta.js';
const base = { tipo: 'atleta', apelido: 'barata', nome: 'Barata Jr', cupons: [] }, ok = { marca: 'X', beneficio: '10%', codigo: 'A', link: 'https://x.com/a', ativo: true };
test('só entra link https e o resto da ficha não muda', () => {
  const d = limpaAtleta({ nome: 'Outro', tipo: 'psi', cupons: [ok, { ...ok, link: 'javascript:alert(1)' }, { marca: '' }, null] }, base);
  assert.equal(d.nome, 'Barata Jr'); assert.equal(d.tipo, 'atleta'); assert.deepEqual(d.cupons.map((c) => c.link), ['https://x.com/a', '']);
  assert.deepEqual(limpaAtleta({}, { ...base, cupons: [ok] }).cupons, [ok]);
});
test('rascunho, desligado e vencido não aparecem', () => {
  assert.ok(valeCupom(ok)); assert.ok(valeCupom({ ...ok, validade: '2026-12-30' }, '2026-12-30')); assert.ok(!valeCupom({ ...ok, validade: '2026-12-29' }, '2026-12-30'));
  assert.ok(!valeCupom({ ...ok, ativo: false })); assert.ok(!valeCupom({ ...ok, beneficio: '' })); assert.ok(!valeCupom({ ...ok, codigo: '', link: '' }));
  assert.equal(vitrineAtleta({ ...base, cupons: [ok, { ...ok, ativo: false }] }).cupons.length, 1);
});
test('cupom da Vitrinezap ganha a logo, sem trocar a que foi enviada', () => {
  const v = { ...ok, marca: 'Vitrinezap' }, l = (c) => vitrineAtleta({ ...base, cupons: [c] }).cupons[0].logo;
  assert.equal(l(v), 'img/p-vitrinezap.webp'); assert.equal(l({ ...v, logo: 'https://x.com/l.png' }), 'https://x.com/l.png'); assert.equal(l(ok), undefined);
  assert.equal(comLogo({ tipo: 'psi', nome: 'A' }).nome, 'A');
});
