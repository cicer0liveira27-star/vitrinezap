import React, { useEffect, useRef } from "react";
import "../lib/entrada3d";

// Entrada em dois tempos: a logo em 3D sozinha na tela e, ao tocar em Entrar, o botão cresce até virar o painel.
// A animação fica em src/lib/entrada3d.js (elemento <entrada-3d>), igual em todos os projetos.
export default function EntradaMarca({ logo, sigla, nome, destaque, frase, fase = "solta", ola, aberta, cor, onCriar, topo, children }) {
  const ref = useRef(null), criar = useRef(onCriar);
  criar.current = onCriar;
  useEffect(() => {
    const el = ref.current, f = () => criar.current?.();
    el.addEventListener("entrada-criar", f);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";   // a entrada cobre a tela e tem rolagem própria
    return () => { el.removeEventListener("entrada-criar", f); document.body.style.overflow = antes; };
  }, []);
  return (
    <entrada-3d ref={ref} fixa="" aberta={aberta ? "" : undefined} logo={logo || undefined} sigla={sigla || undefined}
      nome={nome} destaque={destaque || undefined} frase={frase} criar={onCriar ? "Criar conta" : undefined} fase={fase} ola={ola || undefined}
      style={{
        "--e-cor": cor || "rgb(var(--brand-rgb))", "--e-destaque": cor ? "#b9bec8" : "rgb(var(--brand-rgb))", "--e-fundo": "#0b0c0e", "--e-folha": "#1d1f23", "--e-folha-texto": "#edeef0",
        "--e-luz1": cor ? undefined : "rgb(var(--brand-rgb) / .5)", "--e-luz2": cor ? undefined : "rgb(var(--brand-rgb) / .22)", "--e-z": 60,
      }}>
      {topo && <div slot="topo">{topo}</div>}
      <div>{children}</div>
    </entrada-3d>
  );
}
