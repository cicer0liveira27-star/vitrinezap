import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { formatApiError } from "../lib/api";
import { toast } from "sonner";
import BlockScreen from "../components/BlockScreen";
import LoginWelcome from "../components/LoginWelcome";
import { isMainHost, trialHref } from "../lib/gbHost";

export default function Login() {
  const { login, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState(() => new URLSearchParams(location.search).get("email") || "");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [block, setBlock] = useState(null);
  const [welcome, setWelcome] = useState(null); // { name, to } depois do login: mostra a animação e segue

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

  if (welcome) return <LoginWelcome name={welcome.name} onDone={() => navigate(welcome.to, { replace: true })} />;
  if (block) return <BlockScreen block={block} onExit={() => setBlock(null)} exitLabel="Voltar" />;

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-6 py-16">
      <div data-testid="login-card" className="gb-rise w-full max-w-md border border-white/5 bg-[#1D1F23] p-10">
        <div className="label-eyebrow mb-3">Área do Cliente</div>
        <h1 className="font-display text-3xl mb-2">Entrar</h1>
        <p className="text-sm text-neutral-400 mb-8">Acesse sua conta para agendar e ver seus horários.</p>
        <form onSubmit={submit} className="space-y-5">
          <div>
            <label className="label-eyebrow text-neutral-400">E-mail</label>
            <input
              data-testid="login-email"
              required type="email" value={email} onChange={(e) => setEmail(e.target.value)}
              className="input-dark w-full mt-2 px-4 py-3 rounded"
            />
          </div>
          <div>
            <label className="label-eyebrow text-neutral-400">Senha</label>
            <input
              data-testid="login-password"
              required type="password" value={password} onChange={(e) => setPassword(e.target.value)}
              className="input-dark w-full mt-2 px-4 py-3 rounded"
            />
          </div>
          <div className="text-right -mt-2">
            <Link to="/esqueci-senha" data-testid="login-forgot" className="text-xs text-brand hover:underline">Esqueci minha senha</Link>
          </div>
          <button data-testid="login-submit" disabled={loading}
            className="btn-gold w-full py-3 rounded text-sm disabled:opacity-60">
            {loading ? "Entrando..." : "Entrar"}
          </button>
        </form>
        <div className="mt-6 text-sm text-neutral-400">
          Novo por aqui? <Link to="/register" state={location.state} data-testid="login-to-register" className="text-brand hover:underline">Criar conta</Link>
        </div>
      </div>
    </div>
  );
}
