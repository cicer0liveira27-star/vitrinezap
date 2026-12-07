import React, { useEffect, useRef } from "react";
import { ShopLogo, useTenant } from "../contexts/TenantContext";

// Tela de boas-vindas depois do login: a logo gira em 3D, passa um brilho metálico,
// um anel se espalha e aparece o nome da pessoa. Depois de ~1,7s segue para o painel.
// Quem pede menos movimento no aparelho (acessibilidade) vê só um fade rápido.
export default function LoginWelcome({ name, onDone }) {
  const { tenant } = useTenant();
  const first = (name || "").trim().split(/\s+/)[0];

  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(() => done.current(), reduce ? 500 : 1700);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="gb-welcome" role="status" aria-live="polite" data-testid="login-welcome">
      <div className="gb-welcome-stage">
        <span className="gb-welcome-ring" />
        <span className="gb-welcome-ring gb-welcome-ring-2" />
        <div className="gb-welcome-badge">
          <ShopLogo className="h-20 w-20" textClass="text-2xl" />
          <span className="gb-welcome-shine" />
        </div>
      </div>
      <div className="gb-welcome-text">
        <div className="label-eyebrow">{tenant.name}</div>
        <div className="font-display text-3xl md:text-4xl text-white mt-3">
          {first ? `Bem-vindo, ${first}!` : "Bem-vindo de volta!"}
        </div>
      </div>
    </div>
  );
}
