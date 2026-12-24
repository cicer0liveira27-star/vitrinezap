// Preços cobrados no checkout dos planos. O navegador só manda o nome: o valor sai daqui.
// Mudou preço ou cupom em site/index.html? Mude aqui também (site/testes/assinar.test.js confere os dois).
export const PLANOS = {
  'Só o site': { m: 79, prazo: 'No ar em 3 dias úteis' },
  'Site para Google Ads': { m: 129, prazo: 'No ar em 3 dias úteis', admin: 'Google Ads' },
  Agenda: { m: 139, prazo: 'No ar em 7 a 10 dias úteis' },
  'Catálogo': { m: 159, prazo: 'No ar em 7 a 10 dias úteis' },
  Completo: { m: 239, prazo: 'No ar em 7 a 10 dias úteis' },
  Profissional: { m: 289, prazo: 'Prazo combinado com você' },
};
export const DESCONTO_ANUAL = 20;
export const CUPONS = { PSITHAY10: 10, PSITHAYANY10: 10 };

export const limpaCupom = (s) => String(s || '').replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 20);

// per: 'm' (mensal) ou 'a' (anual, pago de uma vez). O cupom só vale no mensal.
export function cota(nome, per, cupom) {
  const p = Object.hasOwn(PLANOS, nome) ? PLANOS[nome] : null;
  if (!p || (per !== 'm' && per !== 'a')) return null;
  const cp = limpaCupom(cupom), pc = per === 'm' && Object.hasOwn(CUPONS, cp) ? CUPONS[cp] : 0;
  const mensalCents = Math.round(p.m * (100 - (per === 'a' ? DESCONTO_ANUAL : pc)));
  return { plano: nome, admin: p.admin || nome, prazo: p.prazo, per, cupom: pc ? cp : '', mensalCents, cents: per === 'a' ? mensalCents * 12 : mensalCents };
}
