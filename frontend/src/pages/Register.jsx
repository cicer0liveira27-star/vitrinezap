import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { formatApiError } from "../lib/api";
import { toast } from "sonner";
import ClientDataFields, { EMPTY_CLIENT } from "../components/ClientDataFields";

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ ...EMPTY_CLIENT, email: "", password: "" });
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await register(form);
      toast.success("Conta criada!");
      navigate("/agendar", { replace: true });
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || "Falha no cadastro");
    } finally { setLoading(false); }
  };

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-6 py-16">
      <div data-testid="register-card" className="w-full max-w-2xl border border-white/5 bg-[#1D1F23] p-10">
        <div className="label-eyebrow mb-3">Cadastre-se</div>
        <h1 className="font-display text-3xl mb-2">Criar Conta</h1>
        <p className="text-sm text-neutral-400 mb-8">Preencha seus dados para agendar e participar dos planos. Campos com * são obrigatórios.</p>
        <form onSubmit={submit} className="space-y-5">
          <ClientDataFields value={form} onChange={setForm} inputClass="input-dark w-full mt-1 px-4 py-3 rounded" />
          <div>
            <label className="label-eyebrow text-neutral-400">E-mail *</label>
            <input data-testid="register-email" type="email" required value={form.email} onChange={set("email")}
              className="input-dark w-full mt-2 px-4 py-3 rounded" />
          </div>
          <div>
            <label className="label-eyebrow text-neutral-400">Senha * (mínimo 8 caracteres)</label>
            <input data-testid="register-password" type="password" required minLength={8} value={form.password} onChange={set("password")}
              className="input-dark w-full mt-2 px-4 py-3 rounded" />
          </div>
          <button data-testid="register-submit" disabled={loading}
            className="btn-gold w-full py-3 rounded text-sm disabled:opacity-60">
            {loading ? "Criando..." : "Criar Conta"}
          </button>
        </form>
        <div className="mt-6 text-sm text-neutral-400">
          Já tem conta? <Link to="/login" data-testid="register-to-login" className="text-brand hover:underline">Entrar</Link>
        </div>
      </div>
    </div>
  );
}
