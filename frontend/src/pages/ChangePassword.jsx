import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";

export default function ChangePassword() {
  const navigate = useNavigate();
  const { user, setUser } = useAuth();
  const firstAccess = !!user?.must_change_password;
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (next !== confirm) {
      toast.error("As senhas novas não são iguais");
      return;
    }
    setLoading(true);
    try {
      await api.post("/auth/change-password", { current_password: current, new_password: next });
      toast.success("Senha alterada!");
      setUser({ ...user, must_change_password: false });
      navigate(firstAccess ? "/" : -1, { replace: firstAccess });
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || "Não foi possível alterar a senha");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-6 py-16">
      <div data-testid="change-password-card" className="w-full max-w-md border border-white/5 bg-[#1D1F23] p-10">
        <div className="label-eyebrow mb-3">{firstAccess ? "Primeiro acesso" : "Minha Conta"}</div>
        <h1 className="font-display text-3xl mb-2">{firstAccess ? "Crie sua senha" : "Alterar senha"}</h1>
        <p className="text-sm text-neutral-400 mb-8">
          {firstAccess
            ? "Bem-vindo ao novo site! Para sua segurança, troque a senha provisória que você recebeu. Use pelo menos 8 caracteres."
            : "Use pelo menos 8 caracteres."}
        </p>
        <form onSubmit={submit} className="space-y-5">
          <div>
            <label className="label-eyebrow text-neutral-400">{firstAccess ? "Senha provisória" : "Senha atual"}</label>
            <input data-testid="cp-current" required type="password" autoComplete="current-password"
              value={current} onChange={(e) => setCurrent(e.target.value)}
              className="input-dark w-full mt-2 px-4 py-3 rounded" />
          </div>
          <div>
            <label className="label-eyebrow text-neutral-400">Nova senha</label>
            <input data-testid="cp-new" required minLength={8} type="password" autoComplete="new-password"
              value={next} onChange={(e) => setNext(e.target.value)}
              className="input-dark w-full mt-2 px-4 py-3 rounded" />
          </div>
          <div>
            <label className="label-eyebrow text-neutral-400">Repita a nova senha</label>
            <input data-testid="cp-confirm" required minLength={8} type="password" autoComplete="new-password"
              value={confirm} onChange={(e) => setConfirm(e.target.value)}
              className="input-dark w-full mt-2 px-4 py-3 rounded" />
          </div>
          <button data-testid="cp-submit" disabled={loading}
            className="btn-gold w-full py-3 rounded text-sm disabled:opacity-60">
            {loading ? "Salvando..." : "Salvar nova senha"}
          </button>
        </form>
      </div>
    </div>
  );
}
