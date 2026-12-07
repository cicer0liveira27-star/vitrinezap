import React, { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useTenant, ShopLogo } from "../contexts/TenantContext";
import { Menu, X } from "lucide-react";
import TrialLink from "./TrialLink";
import { isAdminHost } from "../lib/gbHost";

export default function Navbar() {
  const { user, logout } = useAuth();
  const { tenant, has } = useTenant();
  const planos = has("planos_assinatura");
  const nUnits = (tenant.units || []).length;
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  // Fecha o menu do celular ao trocar de página ou ao entrar/sair da conta
  const { pathname, search } = useLocation();
  const uid = user ? user.id : null;
  useEffect(() => { setOpen(false); }, [pathname, search, uid]);

  // admin.gestorbarber.app.br: painel do Master GestorBarber, sem o menu de barbearia
  if (isAdminHost()) return (
    <header className="sticky top-0 z-50 glass-dark border-b border-white/5">
      <div className="max-w-7xl mx-auto px-6 lg:px-10 flex items-center justify-between h-20">
        <Link to="/admin?aba=gbmaster" className="flex items-center gap-3" data-testid="navbar-logo">
          <img src="/gestorbarber-admin.png" alt="GestorBarber Admin" className="h-10 md:h-11 w-auto" />
        </Link>
        {user ? (
          <div className="flex items-center gap-4">
            <span className="hidden sm:inline text-xs text-neutral-400">Olá, {user.name.split(" ")[0]}</span>
            <button data-testid="navbar-logout-btn" onClick={async () => { await logout(); navigate("/login"); }} className="btn-ghost-gold px-4 py-2 rounded-full text-sm">Sair</button>
          </div>
        ) : <Link to="/login" className="btn-ghost-gold px-4 py-2 rounded-full text-sm">Entrar</Link>}
      </div>
    </header>
  );

  // Barbeiro e recepção não agendam nem vendem plano pelo site (a recepção vende em Recepção > Planos)
  const staff = user && (user.role === "barbeiro" || user.role === "recepcionista");
  const filaLabel = staff ? "Fila do dia" : "Fila";

  const navItem = (to, label, testId) => (
    <NavLink to={to} data-testid={testId}
      className={({ isActive }) =>
        `text-sm tracking-wide transition-colors duration-200 ${isActive ? "text-brand" : "text-neutral-300 hover:text-brandlight"}`
      }
      onClick={() => setOpen(false)}>
      {label}
    </NavLink>
  );
  // Atalho direto para uma aba do painel (o barbeiro vê só as abas que ele pode usar)
  const abaItem = (aba, label, testId) => {
    const ativo = pathname === "/admin" && new URLSearchParams(search).get("aba") === aba;
    return (
      <Link to={`/admin?aba=${aba}`} data-testid={testId} onClick={() => setOpen(false)}
        className={`text-sm tracking-wide transition-colors duration-200 ${ativo ? "text-brand" : "text-neutral-300 hover:text-brandlight"}`}>
        {label}
      </Link>
    );
  };

  return (
    <header className="sticky top-0 z-50 glass-dark border-b border-white/5">
      <div className="max-w-7xl mx-auto px-6 lg:px-10 flex items-center justify-between h-20">
        <Link to="/" data-testid="navbar-logo" className="flex items-center gap-3 group" aria-label={`${tenant.name}, início`}>
          {tenant.logo ? <ShopLogo className="h-11 md:h-12 w-auto max-w-[160px] group-hover:opacity-90 transition-opacity" /> : <ShopLogo className="h-11 w-11" />}
          {!tenant.logo && <span className="font-display text-lg leading-tight">{tenant.name}</span>}
          {(nUnits > 1 || tenant.city) && <div className="hidden sm:block text-xs text-neutral-400 leading-tight border-l border-white/10 pl-3">{nUnits > 1 ? <>{nUnits} unidades<br /></> : null}{tenant.city}</div>}
        </Link>

        <nav className="hidden md:flex items-center gap-8">
          {navItem("/", "Início", "nav-home")}
          {!staff && navItem("/agendar", "Agendar", "nav-schedule")}
          {navItem("/fila", filaLabel, "nav-queue")}
          {!staff && planos && navItem("/planos", "Planos", "nav-plans")}
          {user && user.role === "master" && navItem("/admin", "Gestão", "nav-admin")}
          {user && user.role === "barbeiro" && abaItem("appts", "Minha agenda", "nav-agenda")}
          {user && user.role === "barbeiro" && abaItem("minhas-metas", "Minhas metas", "nav-metas")}
          {user && user.role === "recepcionista" && navItem("/admin", "Balcão", "nav-recep")}
          {user && (user.role === "cliente" || !user.role) && navItem("/meus-agendamentos", "Meus horários", "nav-mine")}
          {user && (user.role === "cliente" || !user.role) && navItem("/meu-historico", "Meu histórico", "nav-history")}
        </nav>

        <div className="hidden md:flex items-center gap-4">
          {user ? (
            <>
              <Link to="/alterar-senha" title="Alterar senha" className="text-xs text-neutral-400 hover:text-brandlight transition-colors" data-testid="navbar-user-name">Olá, {user.name.split(" ")[0]}</Link>
              <button data-testid="navbar-logout-btn" onClick={async () => { await logout(); navigate("/"); }}
                className="btn-ghost-gold px-4 py-2 rounded-full text-sm">
                Sair
              </button>
            </>
          ) : (
            <>
              <Link to="/login" data-testid="navbar-login-btn" className="text-sm text-neutral-300 hover:text-brandlight transition-colors">Entrar</Link>
              {tenant.demo_signup && <TrialLink data-testid="navbar-trial" className="btn-ghost-gold px-5 py-2 rounded-full text-sm">Teste grátis</TrialLink>}
              <Link to="/agendar" data-testid="navbar-cta-schedule" className="btn-gold px-5 py-2 rounded-full text-sm">
                Agendar
              </Link>
            </>
          )}
        </div>

        <button data-testid="navbar-menu-toggle" className="md:hidden text-neutral-200" onClick={() => setOpen(!open)}>
          {open ? <X /> : <Menu />}
        </button>
      </div>

      {open && (
        <div className="md:hidden border-t border-white/5 bg-[#141518] px-6 py-6 flex flex-col gap-5">
          {navItem("/", "Início", "nav-home-m")}
          {!staff && navItem("/agendar", "Agendar", "nav-schedule-m")}
          {navItem("/fila", filaLabel, "nav-queue-m")}
          {!staff && planos && navItem("/planos", "Planos", "nav-plans-m")}
          {user && (user.role === "cliente" || !user.role) && navItem("/meus-agendamentos", "Meus horários", "nav-mine-m")}
          {user && (user.role === "cliente" || !user.role) && navItem("/meu-historico", "Meu histórico", "nav-history-m")}
          {user && user.role === "master" && navItem("/admin", "Gestão", "nav-admin-m")}
          {user && user.role === "barbeiro" && abaItem("appts", "Minha agenda", "nav-agenda-m")}
          {user && user.role === "barbeiro" && abaItem("minhas-metas", "Minhas metas", "nav-metas-m")}
          {user && user.role === "recepcionista" && navItem("/admin", "Balcão", "nav-recep-m")}
          {user && navItem("/alterar-senha", "Alterar senha", "nav-password-m")}
          {user ? (
            <button data-testid="navbar-logout-m" onClick={async () => { await logout(); setOpen(false); navigate("/"); }} className="btn-ghost-gold px-4 py-2 rounded-full text-sm self-start">
              Sair
            </button>
          ) : (
            <div className="flex gap-3">
              <Link to="/login" data-testid="navbar-login-m" className="btn-ghost-gold px-4 py-2 rounded-full text-sm">Entrar</Link>
              {tenant.demo_signup
                ? <TrialLink data-testid="navbar-register-m" onClick={() => setOpen(false)} className="btn-gold px-4 py-2 rounded-full text-sm">Teste grátis</TrialLink>
                : <Link to="/register" data-testid="navbar-register-m" onClick={() => setOpen(false)} className="btn-gold px-4 py-2 rounded-full text-sm">Cadastrar</Link>}
            </div>
          )}
        </div>
      )}
    </header>
  );
}
