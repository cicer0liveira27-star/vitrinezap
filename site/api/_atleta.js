// Dados da bio de jogador (tipo "atleta"): por enquanto, os cupons das parcerias. O Cícero muda no painel /barata/painel/.
const txt = (v, max = 300) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, max));
const link = (v) => { const s = txt(v, 500); return /^https:\/\/[^\s'"<>\\]+$/.test(s) ? s : ''; };
const logo = (v) => { const s = txt(v, 600); return /^https:\/\/[^\s'"()<>\\]+$/.test(s) || /^img\/[\w.-]+$/.test(s) ? s : ''; };
const dia = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');

export function limpaAtleta(n, antigo) {
  const d = { ...antigo, tipo: 'atleta' };
  if (Array.isArray(n.cupons)) d.cupons = n.cupons.filter((x) => x && typeof x === 'object').slice(0, 40)
    .map((x) => ({ marca: txt(x.marca, 50), beneficio: txt(x.beneficio, 80), codigo: txt(x.codigo, 40), link: link(x.link), validade: dia(x.validade), logo: logo(x.logo), ativo: x.ativo !== false })).filter((x) => x.marca);
  d.atualizado = new Date().toISOString();
  return d;
}

// Aparece no site: ligado, com marca e desconto, com código ou link, e dentro da validade (horário de Brasília).
export const valeCupom = (c, hoje = new Date(Date.now() - 108e5).toISOString().slice(0, 10)) =>
  !!(c && c.ativo !== false && c.marca && c.beneficio && (c.codigo || c.link) && (!c.validade || c.validade >= hoje));

// O cupom da Vitrinezap sem logo enviada usa a nossa.
export const comLogo = (d) => (d && d.tipo === 'atleta' ? { ...d, cupons: (d.cupons || []).map((c) => (!c.logo && /^vitrine\s*zap$/i.test(c.marca) ? { ...c, logo: 'img/p-vitrinezap.webp' } : c)) } : d);

// O que o público recebe: rascunho e cupom vencido ficam só no painel.
export const vitrineAtleta = (d) => (d && d.tipo === 'atleta' ? { ...d, cupons: comLogo(d).cupons.filter((c) => valeCupom(c)) } : d);
