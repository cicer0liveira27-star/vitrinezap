// Domínio próprio de cliente com site só dele.
// No domínio dele, a capa, /bio/ e /painel/ precisam abrir as páginas dele, e não as da Vitrinezap,
// que ficam nesses mesmos caminhos. Os outros arquivos (fotos, fontes, estilos) seguem pelas regras do vercel.json.
// Vale para qualquer final (.com.br, .com, .psc.br) e com ou sem www.
const DOMINIOS = [[/^(www\.)?psithayanycosta\./, '/clientes/thayanycosta']];

export const config = { matcher: ['/', '/bio/:caminho*', '/painel/:caminho*'] };

export default function middleware(req) {
  const u = new URL(req.url), host = (req.headers.get('host') || u.host).toLowerCase();
  const dono = DOMINIOS.find((d) => d[0].test(host));
  if (!dono) return new Response(null, { headers: { 'x-middleware-next': '1' } });
  u.pathname = dono[1] + (u.pathname === '/' ? '/' : u.pathname);
  return new Response(null, { headers: { 'x-middleware-rewrite': u.toString() } });
}
