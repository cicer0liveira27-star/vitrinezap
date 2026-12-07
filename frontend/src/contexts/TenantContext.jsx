import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../lib/api";
import { applyFonts } from "../lib/fonts";
import { tituloPlataforma, isAdminHost } from "../lib/gbHost";
import { configurarTermos, ativarVocabulario, termos } from "../lib/termos";

// Cadastro da barbearia (nome, logo, cor, unidades, regras e plano GestorBarber contratado).
// Vem de GET /api/tenant e é editado pelo dono em Painel > Marca e regras.
export const DEFAULT_TENANT = {
  name: "Minha Barbearia", slogan: "Corte, barba e estilo no seu tempo.", about: "", logo: "", hero_image: "",
  accent: "#FF5A1F", accent2: "#CFD2D7", font_display: "playfair", font_body: "outfit", whatsapp: "", instagram: "", city: "", hours: "Seg a Sáb · 08h às 20h",
  units: [], rules: { tolerancia_min: 15, plano_dias_semana: 2, desconto_plano_produtos: 5, comissao_produtos: 10, comissao_padrao: 40, lembrete_dias: 3 },
  plan_tier: "premium", plan_name: "Premium", features: [], limits: {}, pix_enabled: false,
};

// Para código fora do React (ex.: mensagens de WhatsApp em lib/whatsapp.js)
let current = DEFAULT_TENANT;
export const tenantNow = () => current;

const TenantContext = createContext({ tenant: DEFAULT_TENANT, reload: () => {}, has: () => true, ready: false });

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return [199, 202, 208];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const mix = (c, to, t) => c.map((v, i) => Math.round(v + (to[i] - v) * t));
function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return `${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

export function applySecondaryColor(hex) {
  const rgb = hexToRgb(hex || "#CFD2D7"), light = mix(rgb, [255, 255, 255], 0.55);
  const root = document.documentElement.style;
  root.setProperty("--brand2-rgb", rgb.join(" "));
  root.setProperty("--brand2-light-rgb", light.join(" "));
}

export function applyBrandColor(hex) {
  const rgb = hexToRgb(hex), light = mix(rgb, [255, 255, 255], 0.55), dark = mix(rgb, [0, 0, 0], 0.22);
  const root = document.documentElement.style;
  root.setProperty("--brand-rgb", rgb.join(" "));
  root.setProperty("--brand-light-rgb", light.join(" "));
  root.setProperty("--brand-dark-rgb", dark.join(" "));
  root.setProperty("--primary", rgbToHsl(rgb));
  root.setProperty("--accent", rgbToHsl(rgb));
  root.setProperty("--ring", rgbToHsl(rgb));
}

export function TenantProvider({ children }) {
  const [tenant, setTenant] = useState(DEFAULT_TENANT);
  const [ready, setReady] = useState(false);

  const apply = useCallback((t) => {
    const full = { ...DEFAULT_TENANT, ...t };
    current = full;
    // Vitrinezap: tema (cores e fontes da marca) e vocabulário do ramo
    configurarTermos(full);
    document.documentElement.classList.toggle("vz", full.plataforma === "vitrinezap");
    if (full.plataforma === "vitrinezap") ativarVocabulario();
    setTenant(full);
    applyBrandColor(full.accent);
    applySecondaryColor(full.accent2);
    applyFonts(full.font_display, full.font_body);
    if (!document.title.startsWith("Chamador")) document.title = termos(tituloPlataforma() || `${full.name} · Agende online`);
    const icon = document.querySelector("link[rel='icon']");
    if (icon && isAdminHost()) icon.href = "/icon-admin-192.png";
    else if (icon && full.logo) icon.href = full.logo;
  }, []);

  const reload = useCallback(async () => {
    try {
      const { data } = await api.get("/tenant");
      apply(data);
      return data;
    } catch {
      return null;
    } finally {
      setReady(true);
    }
  }, [apply]);

  useEffect(() => { reload(); }, [reload]);

  // Sem lista de recursos (backend antigo ou ainda carregando): libera tudo
  const has = useCallback((f) => !tenant.features?.length || tenant.features.includes(f), [tenant.features]);

  return <TenantContext.Provider value={{ tenant, reload, apply, has, ready }}>{children}</TenantContext.Provider>;
}

export const useTenant = () => useContext(TenantContext);

// Logo da barbearia; sem logo, monograma com as iniciais na cor da marca
export function ShopLogo({ className = "h-11 w-11", textClass = "text-base" }) {
  const { tenant } = useTenant();
  if (tenant.logo) return <img src={tenant.logo} alt={tenant.name} className={`${className} object-contain select-none`} draggable="false" />;
  const ini = (tenant.name || "GB").split(/\s+/).filter(w => w.length > 2 || /^[A-Z]/.test(w)).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "GB";
  return (
    <span className={`${className} ${textClass} inline-flex items-center justify-center rounded-full border border-brand/60 text-brand font-display font-semibold select-none`}>
      {ini}
    </span>
  );
}

export const waLink = (phone, text) => {
  let d = (phone || "").replace(/\D/g, "");
  if (!d) return "";
  if (!d.startsWith("55")) d = "55" + d;
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(termos(text))}` : ""}`;
};
export const siteHost = () => (typeof window !== "undefined" ? window.location.host : "");
