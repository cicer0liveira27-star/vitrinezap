// Domínio próprio de cliente com site só dele.
// No domínio dele, a capa, /bio/ e /painel/ precisam abrir as páginas dele, e não as da Vitrinezap,
// que ficam nesses mesmos caminhos. Os outros arquivos (fotos, fontes, estilos) seguem pelas regras do vercel.json.
// Vale para qualquer final (.com.br, .com, .psc.br) e com ou sem www.
const DOMINIOS = [[/^(www\.)?psithayanycosta\./, '/clientes/thayanycosta'], [/^(www\.)?psi(anaraquel|anamoreno)\./, '/clientes/anaraquel']];

// Fora do ar até o Cícero liberar (21/12/2026): Eje e Thayany abertas. Em 22/12 voltaram a página de vendas, a bio, o Começar e os modelos; as propostas seguem fechadas. Em 25/12 abriu só a da L3 Produções (/l3producoes/ e /propostas/l3/).
// ABERTO: caminhos que continuam no ar. O resto responde "Página indisponível" (404).
// Para liberar tudo de novo, troque LIBERADO para true, faça commit, push e publique.
const LIBERADO = false;
const ABERTO = ['/l3producoes/', '/propostas/l3/', '/bio/', '/comecar/', '/assinar/', '/feedback/', '/modelos/', '/thayanycosta/', '/clientes/thayanycosta/', '/anaraquel/', '/anamoreno/', '/clientes/anaraquel/', '/ejemodafitness/', '/clientes/ejemodafitness/', '/eje-bio/', '/clientes/eje-bio/', '/eje-painel/', '/clientes/eje-painel/', '/barata/', '/clientes/barata/', '/hosanaraquel/', '/clientes/hosanaraquel/', '/painel/', '/pago/', '/admin/', '/assets/', '/api/'];
const FORA_API = []; // dados que saem do ar também pela API

// Endereços antigos da Vercel saíram do ar em 25/12/2026: toda página leva ao mesmo lugar no domínio próprio.
// Só /api/ continua respondendo neles, para não perder avisos de pagamento de links já gerados.
const ANTIGO = /^vitrinezap-(hub|recife|ivory|cicerosilva|git-main-cicerosilva)\.vercel\.app$/;
const NOVOS = [[/^\/(clientes\/)?thayanycosta(?=\/|$)/, 'https://psithayanycosta.com.br'], [/^\/(clientes\/)?(anaraquel|anamoreno)(?=\/|$)/, 'https://vitrinezaphub.com.br/anamoreno'], [/^\/clientes(?=\/(ejemodafitness|eje-bio|eje-painel)(\/|$))/, 'https://vitrinezaphub.com.br']];
function enderecoNovo(u) {
  const n = NOVOS.find((x) => x[0].test(u.pathname));
  return (n ? n[1] + (u.pathname.replace(n[0], '') || '/') : 'https://vitrinezaphub.com.br' + u.pathname) + u.search;
}

export const config = { matcher: '/:caminho*' };

function fora(u, host) {
  if (LIBERADO) return false;
  const p = u.pathname.endsWith('/') || /\.[a-z0-9]+$/i.test(u.pathname) ? u.pathname : u.pathname + '/', q = u.searchParams;
  const dona = DOMINIOS.find((d) => d[0].test(host));
  if (dona) return !ABERTO.includes(dona[1] + '/'); // o domínio de cada cliente segue a liberação dela
  if (p.startsWith('/api/')) return FORA_API.some((a) => q.get('a') === a || q.get('loja') === a) || (FORA_API.includes('thayanycosta') && p.startsWith('/api/opiniao'));
  return p !== '/' && p !== '/index.html' && !ABERTO.some((x) => p.startsWith(x));
}
const FECHADO = '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Página indisponível</title><body style="font:16px system-ui;display:grid;place-items:center;min-height:90vh;color:#555">Página indisponível no momento.</body></html>';

export default function middleware(req) {
  const u = new URL(req.url), host = (req.headers.get('host') || u.host).toLowerCase();
  if (ANTIGO.test(host) && !u.pathname.startsWith('/api/')) return new Response(null, { status: 308, headers: { location: enderecoNovo(u), 'x-robots-tag': 'noindex' } });
  // Links curtos de indicação: caem nos preços com o cupom aplicado.
  const indica = { thay: 'PSITHAY10', nasceabella: 'NASCEABELLA10', nasceabela: 'NASCEABELLA10' }[u.pathname.toLowerCase().replace(/^\/|\/$/g, '')];
  if (indica && !DOMINIOS.some((d) => d[0].test(host))) return new Response(null, { status: 307, headers: { location: '/?cupom=' + indica + '#planos' } });
  if (fora(u, host)) return new Response(u.pathname.startsWith('/api/') ? '{"erro":"indisponível"}' : FECHADO, { status: 404, headers: { 'content-type': u.pathname.startsWith('/api/') ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  const dono = DOMINIOS.find((d) => d[0].test(host));
  // A bio e a página de vendas viraram uma só (22/12): /bio leva para a capa.
  if (!dono && /^\/bio\/?$/.test(u.pathname)) return new Response(null, { status: 307, headers: { location: '/' + u.search } });
  if (!dono || /^\/(api|clientes)\//.test(u.pathname)) return new Response(null, { headers: { 'x-middleware-next': '1' } });
  u.pathname = dono[1] + (u.pathname === '/' ? '/' : u.pathname);
  return new Response(null, { headers: { 'x-middleware-rewrite': u.toString() } });
}
