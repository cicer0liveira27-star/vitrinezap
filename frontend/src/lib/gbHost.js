// Área de teste grátis em endereço próprio (demo.gestorbarber.app.br): a sessão de quem testa fica
// separada da sua sessão de Master no sistema.gestorbarber.app.br, como a TV. Os dois usam o mesmo
// banco, então pagamentos, atividades e pedidos continuam aparecendo no seu Master.
// Vitrinezap usa o mesmo sistema em vitrinezaphub.com.br (nome.vitrinezaphub.com.br, demo., admin.)
export const GB_DOMAIN = (typeof window !== "undefined" && /(^|\.)vitrinezaphub\.com\.br$/.test(window.location.hostname))
  ? "vitrinezaphub.com.br" : "gestorbarber.app.br";
export const TRIAL_ORIGIN = `https://demo.${GB_DOMAIN}`;

export const ADMIN_ORIGIN = `https://admin.${GB_DOMAIN}`;
export const isAdminHost = () => window.location.hostname === `admin.${GB_DOMAIN}`;

export function isMainHost() {
  const h = window.location.hostname;
  return h === `sistema.${GB_DOMAIN}` || h.endsWith(".onrender.com");
}

// Link para a área de teste: no endereço principal vira o endereço completo da demo
export const trialHref = (path = "/teste-gratis") => (isMainHost() ? `${TRIAL_ORIGIN}${path}` : path);

// Título da aba do navegador nos endereços da plataforma (cada um é uma coisa)
export function tituloPlataforma() {
  const h = window.location.hostname;
  if (h === `admin.${GB_DOMAIN}`) return "GestorBarber Admin · Painel Master";
  if (h === `demo.${GB_DOMAIN}`) return "GestorBarber · Teste grátis";
  if (h === `sistema.${GB_DOMAIN}` || h === GB_DOMAIN) return "GestorBarber · Sistema para barbearias";
  return null;
}
