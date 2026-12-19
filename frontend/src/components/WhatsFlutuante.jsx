import React from "react";
import { useLocation } from "react-router-dom";
import { useTenant, waLink } from "../contexts/TenantContext";

// Vitrinezap: botão fixo que abre o WhatsApp do negócio com a mensagem já escrita.
// Só aparece nas páginas que o cliente final vê (fica fora do painel, da TV e dos links de profissional).
const FORA = ["/admin", "/tv", "/b/", "/presenca/", "/pesquisa/", "/alterar-senha", "/pagamento", "/payment", "/cartao"];

export function mensagemWhats(tenant, pathname) {
  const nome = tenant.name ? ` ${tenant.name}` : "";
  if (pathname.startsWith("/planos")) return `Olá! Vim pelo site${nome} e quero saber mais sobre os planos.`;
  if (pathname.startsWith("/fila")) return `Olá! Vim pelo site${nome} e quero saber como está a fila hoje.`;
  if (pathname.startsWith("/meus-agendamentos")) return `Olá! Vim pelo site${nome} e quero falar sobre o meu horário.`;
  return `Olá! Vim pelo site${nome} e quero agendar um horário.`;
}

export default function WhatsFlutuante() {
  const { tenant } = useTenant();
  const { pathname } = useLocation();
  if (tenant.plataforma !== "vitrinezap" || !tenant.whatsapp) return null;
  if (FORA.some(p => pathname.startsWith(p))) return null;
  const href = waLink(tenant.whatsapp, mensagemWhats(tenant, pathname));
  if (!href) return null;
  // No login ele sobe para o topo, na frente da entrada 3D: dá para pedir ajuda sem ter conta.
  const noLogin = pathname === "/login" ? { top: "calc(env(safe-area-inset-top, 0px) + 14px)", left: 16, right: "auto", bottom: "auto", zIndex: 65 } : undefined;
  return (
    <a className="vz-whats" style={noLogin} href={href} target="_blank" rel="noopener noreferrer" aria-label="Falar no WhatsApp" data-testid="vz-whats">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M21 12a8 8 0 0 1-12 7l-5 1 1-5a8 8 0 1 1 16-3z" />
      </svg>
      <span>Falar no WhatsApp</span>
    </a>
  );
}
