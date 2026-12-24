// Planos, cupons e a conta de todo valor cobrado pela Vitrinezap (site, painel do administrador e renovação).
// Mudou preço ou cupom em site/index.html? Mude aqui também (site/testes/assinar.test.js confere os dois).
export const PLANOS = {
  'Só o site': { m: 79, prazo: 'No ar em 3 dias úteis' },
  'Site para Google Ads': { m: 129, prazo: 'No ar em 3 dias úteis' },
  Agenda: { m: 139, prazo: 'No ar em 7 a 10 dias úteis' },
  'Catálogo': { m: 159, prazo: 'No ar em 7 a 10 dias úteis' },
  Completo: { m: 239, prazo: 'No ar em 7 a 10 dias úteis' },
  Profissional: { m: 289, prazo: 'Prazo combinado com você' },
};
export const DESCONTO_ANUAL = 20;
export const CUPONS = {
  PSITHAY10: { p: 10, t: 'indicação da psicóloga Thayany Costa', link: 'thay' },
  PSITHAYANY10: { p: 10, t: 'indicação da psicóloga Thayany Costa' },
  NASCEABELLA10: { p: 10, t: 'indicação da @nasceabella', link: 'nasceabella' },
  NASCEABELA10: { p: 10, t: 'indicação da @nasceabella' },
};

export const limpaCupom = (s) => String(s || '').replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 20);
export const achaCupom = (s) => { const c = limpaCupom(s); return Object.hasOwn(CUPONS, c) ? c : ''; };
export const numero = (v) => { const s = String(v ?? '').replace(/[^\d.,]/g, ''); return Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s) || 0; };

// Desconto dado à mão: {tipo:'p' (%) ou 'v' (reais), valor, motivo, uma (só na próxima cobrança)}.
export function limpaDesconto(d) {
  const valor = Math.round(numero(d && d.valor) * 100) / 100;
  if (!d || !(valor > 0)) return null;
  const motivo = String(d.motivo || '').replace(/[\s<>]+/g, ' ').trim().slice(0, 60);
  if (!motivo) throw new Error('Escreva o motivo do desconto.');
  if (d.tipo !== 'v' && valor > 90) throw new Error('O desconto vai até 90%. Para não cobrar, marque Cortesia.');
  return { tipo: d.tipo === 'v' ? 'v' : 'p', valor, motivo, uma: !!d.uma };
}

// Tudo em centavos. base = preço do plano por mês, em reais.
// cheio: sem desconto. agora: próxima cobrança. depois: as seguintes. O cupom só vale no mensal.
export function calcula({ base, per, cupom, desconto }) {
  const meses = per === 'a' ? 12 : 1, mes = Math.round(base * 100), cp = per === 'a' ? '' : achaCupom(cupom);
  const t = Math.round(mes * (100 - (per === 'a' ? DESCONTO_ANUAL : cp ? CUPONS[cp].p : 0)) / 100) * meses;
  const com = !desconto ? t : Math.max(0, desconto.tipo === 'v' ? t - Math.round(desconto.valor * 100) : Math.round(t * (100 - desconto.valor) / 100));
  return { meses, cupom: cp, cheio: mes * meses, agora: com, depois: desconto && desconto.uma ? t : com };
}

// Explica o desconto em poucas palavras, para o cliente.
export function explica({ per, cupom, desconto }) {
  const cp = per === 'a' ? '' : achaCupom(cupom), l = [];
  if (per === 'a') l.push(DESCONTO_ANUAL + '% do plano anual');
  if (cp) l.push(CUPONS[cp].p + '% do cupom ' + cp);
  if (desconto) l.push((desconto.tipo === 'v' ? 'R$ ' + desconto.valor.toFixed(2).replace('.', ',').replace(',00', '') : String(desconto.valor).replace('.', ',') + '%') + ' de desconto: ' + desconto.motivo);
  return l.join(' + ');
}

// per: 'm' (mensal) ou 'a' (anual, pago de uma vez).
export function cota(nome, per, cupom, desconto = null) {
  const p = Object.hasOwn(PLANOS, nome) ? PLANOS[nome] : null;
  if (!p || (per !== 'm' && per !== 'a')) return null;
  const k = calcula({ base: p.m, per, cupom, desconto });
  return { plano: nome, prazo: p.prazo, per, base: p.m, cupom: k.cupom, desconto, cheio: k.cheio, cents: k.agora, depois: k.depois };
}
