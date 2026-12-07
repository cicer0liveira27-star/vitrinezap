import React, { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Check, ArrowRight, ArrowLeft, Crown, Scissors, Store } from "lucide-react";
import { api, formatApiError } from "../lib/api";
import { fmtFone } from "../lib/fone";
import { useAuth } from "../contexts/AuthContext";
import { isMainHost, trialHref } from "../lib/gbHost";

// Teste grátis do GestorBarber: 1) cria a conta do dono  2) escolhe o plano  3) entra no painel.
// Cada cadastro avisa o Master GestorBarber por e-mail.
const ICONS = { essential: Scissors, professional: Store, premium: Crown };
const BRL = (v) => `R$ ${Number(v || 0).toLocaleString("pt-BR")}`;

export default function TrialSignup() {
  const { user, registerTrial } = useAuth();
  const navigate = useNavigate();
  const [info, setInfo] = useState(null);
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ name: "", cpf: "", shop_name: "", city: "", email: "", phone: "", password: "" });
  const [plan, setPlan] = useState("professional");
  const [loading, setLoading] = useState(false);

  useEffect(() => { api.get("/gb/plans").then(r => setInfo(r.data)).catch(() => setInfo({ demo: false, plans: [] })); }, []);

  // no sistema principal o teste abre no endereço próprio (sessão separada da do Master)
  if (isMainHost()) { window.location.replace(trialHref("/teste-gratis")); return null; }
  if (user && user.role) return <Navigate to={user.role === "cliente" ? "/" : "/admin"} replace />;
  if (info && !info.demo) return <Navigate to="/register" replace />;

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const next = (e) => {
    e.preventDefault();
    if (form.cpf.replace(/\D/g, "").length !== 11) return toast.error("Informe o CPF completo");
    if (form.password.length < 8) return toast.error("A senha precisa ter pelo menos 8 caracteres");
    setStep(2);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const start = async () => {
    setLoading(true);
    try {
      const data = await registerTrial({ ...form, plan });
      if (data?.go_to) { window.location.href = data.go_to; return; }   // entra na barbearia de teste dele
      toast.success("Pronto! Seu teste começou.");
      navigate("/admin", { replace: true });
    } catch (err) {
      const msg = formatApiError(err.response?.data?.detail);
      toast.error(msg);
      if (/e-mail|nome|whatsapp|senha|barbearia|cpf/i.test(msg)) setStep(1);
    } finally { setLoading(false); }
  };

  const plans = info?.plans || [];
  const field = "input-dark w-full mt-2 px-4 py-3 rounded";

  return (
    <div className="max-w-6xl mx-auto px-6 lg:px-10 py-16" data-testid="trial-page">
      <div className="label-eyebrow mb-3">GestorBarber · Teste grátis{info?.trial_days ? ` por ${info.trial_days} dias` : ""}</div>
      <h1 className="font-display text-4xl sm:text-5xl mb-3">
        {step === 1 ? <>Crie a conta da sua <em className="text-brand not-italic">barbearia</em>.</> : <>Escolha o seu <em className="text-brand not-italic">plano</em>.</>}
      </h1>
      <p className="text-neutral-400 mb-8 max-w-2xl">
        {step === 1 ? "Sem cartão e sem taxa de implantação. Você entra no painel e testa com uma barbearia de demonstração, compartilhada com outros testes: use só dados de exemplo. Ao contratar, sua barbearia ganha um sistema exclusivo."
                    : "Você testa com os recursos do plano escolhido. Dá para pedir outro plano ou um recurso a qualquer momento."}
      </p>

      <ol className="flex items-center gap-3 mb-10 text-xs">
        {["Sua conta", "Plano", "Painel"].map((t, i) => (
          <li key={t} className={`flex items-center gap-2 ${step >= i + 1 ? "text-brand" : "text-neutral-500"}`}>
            <span className={`h-6 w-6 rounded-full border flex items-center justify-center ${step > i + 1 ? "bg-brand text-black border-brand" : "border-current"}`}>
              {step > i + 1 ? <Check size={12} /> : i + 1}
            </span>{t}{i < 2 && <span className="w-8 h-px bg-white/10 ml-1" />}
          </li>
        ))}
      </ol>

      {step === 1 && (
        <form onSubmit={next} className="max-w-2xl border border-white/5 bg-[#1D1F23] p-8 sm:p-10 grid sm:grid-cols-2 gap-5" data-testid="trial-form">
          <div>
            <label className="label-eyebrow text-neutral-400">Seu nome *</label>
            <input required minLength={3} value={form.name} onChange={set("name")} className={field} autoComplete="name" />
          </div>
          <div>
            <label className="label-eyebrow text-neutral-400">CPF *</label>
            <input required inputMode="numeric" value={form.cpf} placeholder="000.000.000-00" className={field} data-testid="trial-cpf"
              onChange={e => { const d = e.target.value.replace(/\D/g, "").slice(0, 11);
                setForm({ ...form, cpf: d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2") }); }} />
          </div>
          <div>
            <label className="label-eyebrow text-neutral-400">Nome da barbearia *</label>
            <input required minLength={2} value={form.shop_name} onChange={set("shop_name")} className={field} autoComplete="organization" />
          </div>
          <div>
            <label className="label-eyebrow text-neutral-400">Cidade</label>
            <input value={form.city} onChange={set("city")} className={field} placeholder="Ex.: Recife - PE" autoComplete="address-level2" />
          </div>
          <div>
            <label className="label-eyebrow text-neutral-400">E-mail *</label>
            <input required type="email" value={form.email} onChange={set("email")} className={field} autoComplete="email" />
          </div>
          <div>
            <label className="label-eyebrow text-neutral-400">WhatsApp com DDD *</label>
            <input required inputMode="tel" maxLength={15} value={form.phone} onChange={e => setForm({ ...form, phone: fmtFone(e.target.value) })} className={field} placeholder="(81) 99999-9999" autoComplete="tel" />
          </div>
          <div className="sm:col-span-2">
            <label className="label-eyebrow text-neutral-400">Crie uma senha * (mínimo 8 caracteres)</label>
            <input required type="password" minLength={8} value={form.password} onChange={set("password")} className={field} autoComplete="new-password" />
          </div>
          <button className="sm:col-span-2 btn-gold w-full py-3 rounded text-sm flex items-center justify-center gap-2" data-testid="trial-next">
            Continuar <ArrowRight size={14} />
          </button>
          <div className="sm:col-span-2 text-sm text-neutral-400">
            Já tem conta? <Link to="/login" className="text-brand hover:underline">Entrar</Link>
          </div>
        </form>
      )}

      {step === 2 && (
        <>
          <div className="grid md:grid-cols-3 gap-5" data-testid="trial-plans">
            {plans.map(p => {
              const Icon = ICONS[p.id] || Crown;
              const sel = plan === p.id;
              return (
                <button type="button" key={p.id} onClick={() => setPlan(p.id)} aria-pressed={sel} data-testid={`trial-plan-${p.id}`}
                  className={`text-left p-7 border rounded-lg transition-colors flex flex-col gap-4 ${sel ? "border-brand bg-brand/[0.07]" : "border-white/10 bg-[#1D1F23] hover:border-white/25"}`}>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 font-display text-2xl"><Icon size={18} className="text-brand" /> {p.name}</span>
                    {p.id === "professional" && <span className="text-xs border border-brand/50 text-brand rounded-full px-2 py-1">Mais escolhido</span>}
                  </div>
                  <div><span className="font-display text-4xl">{BRL(p.price)}</span><span className="text-neutral-400 text-sm"> /mês</span></div>
                  <p className="text-sm text-neutral-400 min-h-[40px]">{p.pitch}</p>
                  <div className="text-xs text-neutral-300 border-t border-white/5 pt-4">
                    {p.barbeiros ? `Até ${p.barbeiros} barbeiros` : "Barbeiros ilimitados"} · {p.unidades ? `${p.unidades} unidade` : "unidades ilimitadas"}
                  </div>
                  <ul className="space-y-2">
                    {p.features.map(f => (
                      <li key={f.id} className="flex items-start gap-2 text-sm text-neutral-200"><Check size={15} className="text-brand mt-0.5 shrink-0" />{f.label}</li>
                    ))}
                  </ul>
                  <span className={`mt-auto text-center py-2.5 rounded-full text-xs ${sel ? "btn-gold" : "btn-ghost-gold"}`}>
                    {sel ? "Selecionado" : "Escolher"}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => setStep(1)} className="btn-ghost-gold px-6 py-3 rounded-full text-sm flex items-center gap-2">
              <ArrowLeft size={14} /> Voltar
            </button>
            <button type="button" disabled={loading} onClick={start} data-testid="trial-start"
              className="btn-gold px-8 py-3 rounded-full text-sm flex items-center gap-2 disabled:opacity-60">
              {loading ? "Criando seu teste..." : <>Começar teste com o {plans.find(p => p.id === plan)?.name || "plano"} <ArrowRight size={14} /></>}
            </button>
            <span className="text-xs text-neutral-500">Sem taxa de implantação. Você só paga se quiser continuar.</span>
          </div>
        </>
      )}
    </div>
  );
}
