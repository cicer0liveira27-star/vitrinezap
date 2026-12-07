import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Mail, KeyRound } from "lucide-react";

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await api.post("/auth/forgot-password", { email, origin: window.location.origin }); setSent(true); }
    catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setBusy(false); }
  };
  return (
    <div className="min-h-[70vh] flex items-center justify-center px-6 py-16">
      <div className="w-full max-w-md border border-white/5 bg-[#1D1F23] p-10" data-testid="forgot-card">
        <Mail className="text-brand" />
        <h1 className="font-display text-3xl mt-4 mb-2">Esqueci minha senha</h1>
        {sent ? (<>
          <p className="text-sm text-neutral-300">Se <strong>{email}</strong> estiver cadastrado, enviamos um link para você criar uma nova senha. O link vale por 1 hora.</p>
          <p className="text-xs text-neutral-500 mt-4">Não chegou? Olhe a caixa de spam ou promoções. Se mesmo assim não achar, fale com a recepção da barbearia, que gera uma senha provisória para você.</p>
          <Link to="/login" className="btn-gold inline-block mt-8 px-6 py-3 rounded-full text-sm">Voltar para entrar</Link>
        </>) : (
          <form onSubmit={submit} className="space-y-5 mt-6">
            <p className="text-sm text-neutral-400">Digite o e-mail do seu cadastro. Vamos mandar um link para criar uma senha nova.</p>
            <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="seu@email.com"
              className="input-dark w-full px-4 py-3 rounded" data-testid="forgot-email" />
            <button disabled={busy} className="btn-gold w-full py-3 rounded text-sm disabled:opacity-60" data-testid="forgot-submit">
              {busy ? "Enviando…" : "Enviar link"}
            </button>
            <Link to="/login" className="block text-sm text-neutral-400 hover:text-white">Voltar</Link>
          </form>
        )}
      </div>
    </div>
  );
}

export function ResetPassword() {
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const [pwd, setPwd] = useState("");
  const [pwd2, setPwd2] = useState("");
  const [busy, setBusy] = useState(false);
  const token = sp.get("token") || "";
  const submit = async (e) => {
    e.preventDefault();
    if (pwd !== pwd2) { toast.error("As senhas não conferem"); return; }
    setBusy(true);
    try {
      await api.post("/auth/reset-password", { token, new_password: pwd });
      toast.success("Senha criada! Entre com seu e-mail e a nova senha.");
      navigate("/login", { replace: true });
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setBusy(false); }
  };
  return (
    <div className="min-h-[70vh] flex items-center justify-center px-6 py-16">
      <div className="w-full max-w-md border border-white/5 bg-[#1D1F23] p-10" data-testid="reset-card">
        <KeyRound className="text-brand" />
        <h1 className="font-display text-3xl mt-4 mb-6">Criar nova senha</h1>
        {!token ? <p className="text-sm text-red-300">Link incompleto. Peça um novo em <Link to="/esqueci-senha" className="underline">Esqueci minha senha</Link>.</p> : (
          <form onSubmit={submit} className="space-y-5">
            <input type="password" required minLength={8} value={pwd} onChange={e => setPwd(e.target.value)} placeholder="Nova senha (mínimo 8 caracteres)"
              className="input-dark w-full px-4 py-3 rounded" data-testid="reset-pwd" />
            <input type="password" required minLength={8} value={pwd2} onChange={e => setPwd2(e.target.value)} placeholder="Repita a nova senha"
              className="input-dark w-full px-4 py-3 rounded" data-testid="reset-pwd2" />
            <button disabled={busy} className="btn-gold w-full py-3 rounded text-sm disabled:opacity-60" data-testid="reset-submit">
              {busy ? "Salvando…" : "Salvar nova senha"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
