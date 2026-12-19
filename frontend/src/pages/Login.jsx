import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { formatApiError } from "../lib/api";
import { toast } from "sonner";
import BlockScreen from "../components/BlockScreen";
import EntradaMarca from "../components/EntradaMarca";
import { useTenant } from "../contexts/TenantContext";
import { isAdminHost, isMainHost, trialHref } from "../lib/gbHost";

export default function Login() {
  const { login, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState(() => new URLSearchParams(location.search).get("email") || "");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [block, setBlock] = useState(null);
  const [welcome, setWelcome] = useState(null); // { name, to } depois do login: mostra a animação e segue

  const { tenant } = useTenant();
  // No endereço do Master aparece a marca do sistema; nos outros, a logo da barbearia (ou as iniciais dela).
  const entrada = isAdminHost()
    ? { logo: "/icon-admin-192.png", nome: "Gestor", destaque: "Barber", frase: "Clientes, testes e assinaturas do sistema.", cor: "#8f97a6" }
    : { logo: tenant.logo, sigla: (tenant.name || "").split(/\s+/).filter(p => p.length > 2).slice(0, 2).map(p => p[0]).join(""), nome: tenant.name, frase: tenant.slogan };
  useEffect(() => {
    if (!welcome) return undefined;
    const t = setTimeout(() => navigate(welcome.to, { replace: true }), window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 500 : 1700);
    return () => clearTimeout(t);
  }, [welcome, navigate]);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const data = await login(email, password);
      if (data?.go_to) { window.location.href = data.go_to; return; }   // barbearia de teste própria ou painel Master
      if (data?.trial && isMainHost()) {   // conta de teste entra pela área de teste (não mistura com o Master)
        await logout();
        toast.info("Sua conta de teste fica na área de teste. Abrindo…");
        window.location.href = trialHref(`/login?email=${encodeURIComponent(email)}`);
        return;
      }
      const to = location.state?.from || (data?.trial || data?.super ? "/admin" : "/");
      setWelcome({ name: data?.name, to });
    } catch (err) {
      if (err.response?.status === 402 && err.response.data?.acesso_bloqueado) { setBlock(err.response.data.acesso_bloqueado); return; }
      toast.error(formatApiError(err.response?.data?.detail) || "Falha ao entrar");
    } finally {
      setLoading(false);
    }
  };

  if (block) return <BlockScreen block={block} onExit={() => setBlock(null)} exitLabel="Voltar" />;

  const primeiro = (welcome?.name || "").trim().split(/\s+/)[0];
  return (
    <EntradaMarca {...entrada} aberta={!!email && !loading && !welcome && new URLSearchParams(location.search).has("email")}
      fase={welcome ? "feito" : loading ? "entrando" : "solta"} ola={welcome ? (primeiro ? `Bem-vindo, ${primeiro}!` : "Bem-vindo de volta!") : ""}
      onCriar={() => navigate("/register", { state: location.state })}
      topo={<Link to="/" className="inline-flex items-center min-h-[44px] px-3 text-sm font-semibold text-white/90 hover:text-white">Voltar ao site</Link>}>
      <div data-testid="login-card">
        <h1 className="font-display text-4xl mb-2">Entrar</h1>
        <p className="text-neutral-400">Use o e-mail e a senha da sua conta.</p>
        <form onSubmit={submit} className="space-y-5 mt-7">
          <div>
            <label htmlFor="login-e" className="block text-sm font-medium text-neutral-300">E-mail</label>
            <input
              id="login-e" autoComplete="username" data-testid="login-email"
              required type="email" value={email} onChange={(e) => setEmail(e.target.value)}
              className="input-dark w-full mt-2 px-4 min-h-[52px] rounded-2xl text-base"
            />
          </div>
          <div>
            <label htmlFor="login-s" className="block text-sm font-medium text-neutral-300">Senha</label>
            <input
              id="login-s" autoComplete="current-password" data-testid="login-password"
              required type="password" value={password} onChange={(e) => setPassword(e.target.value)}
              className="input-dark w-full mt-2 px-4 min-h-[52px] rounded-2xl text-base"
            />
          </div>
          <div className="text-right -mt-2">
            <Link to="/esqueci-senha" data-testid="login-forgot" className="inline-flex items-center min-h-[44px] text-sm font-semibold text-brand hover:underline">Esqueci minha senha</Link>
          </div>
          <button data-testid="login-submit" disabled={loading || !!welcome}
            className="btn-gold w-full min-h-[54px] rounded-full text-base disabled:opacity-60">
            {loading ? "Entrando..." : "Entrar"}
          </button>
        </form>
        <p className="mt-6 text-sm text-neutral-400">
          Novo por aqui? <Link to="/register" state={location.state} data-testid="login-to-register" className="inline-flex items-center min-h-[44px] font-semibold text-brand hover:underline">Criar conta</Link>
        </p>
      </div>
    </EntradaMarca>
  );
}
