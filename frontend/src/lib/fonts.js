// Fontes que a barbearia escolhe em Painel > Marca e regras (Google Fonts).
// Só as escolhidas são baixadas pelo navegador.
export const FONTES_TITULO = {
  playfair: { label: "Playfair Display", estilo: "Clássica elegante", css: "'Playfair Display', Georgia, serif", g: "Playfair+Display:wght@400;500;600;700" },
  bebas: { label: "Bebas Neue", estilo: "Letreiro alto", css: "'Bebas Neue', Impact, sans-serif", g: "Bebas+Neue" },
  oswald: { label: "Oswald", estilo: "Moderna condensada", css: "'Oswald', 'Arial Narrow', sans-serif", g: "Oswald:wght@400;500;600;700" },
  montserrat: { label: "Montserrat", estilo: "Geométrica limpa", css: "'Montserrat', Arial, sans-serif", g: "Montserrat:wght@400;500;600;700" },
  cinzel: { label: "Cinzel", estilo: "Romana premium", css: "'Cinzel', Georgia, serif", g: "Cinzel:wght@400;500;600;700" },
  anton: { label: "Anton", estilo: "Impacto forte", css: "'Anton', Impact, sans-serif", g: "Anton" },
  rye: { label: "Rye", estilo: "Barbearia vintage", css: "'Rye', Georgia, serif", g: "Rye" },
  abril: { label: "Abril Fatface", estilo: "Revista", css: "'Abril Fatface', Georgia, serif", g: "Abril+Fatface" },
  unbounded: { label: "Unbounded", estilo: "Arrojada", css: "'Unbounded', Arial, sans-serif", g: "Unbounded:wght@400;500;600;700" },
  poppins: { label: "Poppins", estilo: "Amigável", css: "'Poppins', Arial, sans-serif", g: "Poppins:wght@400;500;600;700" },
  dmserif: { label: "DM Serif Display", estilo: "Serifada moderna", css: "'DM Serif Display', Georgia, serif", g: "DM+Serif+Display" },
  archivo: { label: "Archivo Black", estilo: "Bloco pesado", css: "'Archivo Black', Arial, sans-serif", g: "Archivo+Black" },
  sora: { label: "Sora", estilo: "Tecnológica (Vitrinezap)", css: "'Sora', Arial, sans-serif", g: "Sora:wght@400;500;600;700" },
};

export const FONTES_TEXTO = {
  outfit: { label: "Outfit", css: "'Outfit', system-ui, sans-serif", g: "Outfit:wght@300;400;500;600;700" },
  inter: { label: "Inter", css: "'Inter', system-ui, sans-serif", g: "Inter:wght@300;400;500;600;700" },
  poppins: { label: "Poppins", css: "'Poppins', system-ui, sans-serif", g: "Poppins:wght@300;400;500;600;700" },
  montserrat: { label: "Montserrat", css: "'Montserrat', system-ui, sans-serif", g: "Montserrat:wght@300;400;500;600;700" },
  lato: { label: "Lato", css: "'Lato', system-ui, sans-serif", g: "Lato:wght@300;400;700" },
  roboto: { label: "Roboto", css: "'Roboto', system-ui, sans-serif", g: "Roboto:wght@300;400;500;700" },
  nunito: { label: "Nunito", css: "'Nunito', system-ui, sans-serif", g: "Nunito:wght@300;400;600;700" },
  barlow: { label: "Barlow", css: "'Barlow', system-ui, sans-serif", g: "Barlow:wght@300;400;500;600;700" },
  manrope: { label: "Manrope", css: "'Manrope', system-ui, sans-serif", g: "Manrope:wght@300;400;500;600;700" },
  dmsans: { label: "DM Sans", css: "'DM Sans', system-ui, sans-serif", g: "DM+Sans:wght@300;400;500;600;700" },
  geist: { label: "Geist", css: "'Geist', system-ui, sans-serif", g: "Geist:wght@300;400;500;600;700" },
};

const carregadas = new Set(["playfair", "outfit"]);   // já vêm no index.css

function carregar(key, f) {
  if (!f || carregadas.has(key)) return;
  carregadas.add(key);
  const l = document.createElement("link");
  l.rel = "stylesheet";
  l.href = `https://fonts.googleapis.com/css2?family=${f.g}&display=swap`;
  document.head.appendChild(l);
}

// Garante que a fonte foi baixada (para a prévia das opções)
export function preloadFont(tipo, key) {
  const f = (tipo === "titulo" ? FONTES_TITULO : FONTES_TEXTO)[key];
  carregar(`${tipo}:${key}`, f);
  return f;
}

export function applyFonts(display, body) {
  const d = FONTES_TITULO[display] || FONTES_TITULO.playfair;
  const b = FONTES_TEXTO[body] || FONTES_TEXTO.outfit;
  carregar(`titulo:${display}`, display === "playfair" ? null : d);
  carregar(`texto:${body}`, body === "outfit" ? null : b);
  const root = document.documentElement.style;
  root.setProperty("--font-display", d.css);
  root.setProperty("--font-body", b.css);
}
