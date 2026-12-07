import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import ChargeAllButton from "../components/ChargeAllButton";
import { UserPlus, Crown, Wallet, CheckCircle2, Circle, ArrowLeft, Copy, MessageCircle } from "lucide-react";
import ClientDataFields, { EMPTY_CLIENT } from "../components/ClientDataFields";
import { dBR } from "../lib/dates";
import { tenantNow, siteHost } from "../contexts/TenantContext";


const BRL = (v) => `R$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;
const only = (v) => (v || "").replace(/\D/g, "");
const METHODS = [
  ["pix", "Pix maquininha"],
  ["credito", "Crédito maquininha"],
  ["debito", "Débito maquininha"],
  ["dinheiro", "Dinheiro"],
];
const EMPTY = { ...EMPTY_CLIENT, email: "" };

// Recepção > Planos: cadastrar novo cliente → escolher o plano → receber na maquininha/dinheiro → cliente Regular.
export default function RecepPlans() {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState(EMPTY);
  const [plans, setPlans] = useState([]);
  const [planId, setPlanId] = useState("");
  const [method, setMethod] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  useEffect(() => { api.get("/plans").then(r => setPlans(r.data)).catch(() => {}); }, []);

  const a = form.address;
  const checklist = [
    ["Nome completo", form.name.trim().split(/\s+/).length >= 2],
    [form.sem_cpf ? "Sem CPF (identificação fictícia)" : "CPF", form.sem_cpf || only(form.cpf).length === 11],
    ["Telefone com DDD", only(form.phone).length >= 10],
    ["E-mail", /^\S+@\S+\.\S+$/.test(form.email)],
    ["Data de nascimento", !!form.birth_date],
    ["Endereço completo", only(a.cep).length === 8 && a.street && a.number && a.district && a.city && a.state.length === 2],
  ];
  const dataOk = checklist.every(([, ok]) => ok);
  const plan = plans.find(p => p.id === planId);

  const finish = async () => {
    if (!plan || !method) return;
    if (!window.confirm(`Confirmar que ${form.name.split(" ")[0]} pagou ${BRL(plan.price)} (${METHODS.find(m => m[0] === method)[1]})?`)) return;
    setBusy(true);
    try {
      const { data } = await api.post("/front/clients", { ...form, plan_id: planId, method });
      setDone(data); setStep(4);
      toast.success("Cliente cadastrado e plano ativo");
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail) || "Erro ao cadastrar"); }
    finally { setBusy(false); }
  };

  const restart = () => { setForm(EMPTY); setPlanId(""); setMethod(""); setDone(null); setStep(1); };

  const msg = done ? `Olá, ${done.name.split(" ")[0]}! Seu plano ${done.plan} na ${tenantNow().name} está ativo até ${dBR(done.due_date)}.\n` +
    `Acesse ${siteHost()}\nE-mail: ${done.email}\nSenha provisória: ${done.temp_password}\n(você troca a senha no primeiro acesso)` : "";
  const wa = done ? `https://wa.me/55${only(done.phone)}?text=${encodeURIComponent(msg)}` : "";

  const Steps = (
    <div className="flex gap-2 mb-8 text-xs">
      {[["1", "Cadastro", UserPlus], ["2", "Plano", Crown], ["3", "Pagamento", Wallet]].map(([n, l, I]) => (
        <div key={n} className={`flex-1 border-b-2 pb-2 flex items-center gap-2 ${String(step) >= n ? "border-brand text-brand" : "border-white/10 text-neutral-500"}`}>
          <I size={13} /> {n}. {l}
        </div>
      ))}
    </div>
  );

  return (
    <div data-testid="recep-plans" className="max-w-4xl">
      <div className="flex justify-end mb-4"><ChargeAllButton /></div>
      <div className="flex items-center gap-2 mb-2 text-brand"><UserPlus size={16} /><span className="label-eyebrow">Planos · Cadastrar novo cliente</span></div>
      <p className="text-sm text-neutral-400 mb-6">Faça o cadastro completo, escolha o plano e confirme o pagamento. O cliente já entra como <strong className="text-emerald-400">Regular</strong>.</p>
      {step < 4 && Steps}

      {step === 1 && (
        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 border border-white/5 bg-[#1D1F23] p-6 space-y-4">
            <ClientDataFields value={form} onChange={setForm} inputClass="input-dark w-full mt-1 px-3 py-2.5 rounded" />
            <label className="text-xs text-neutral-400 block">E-mail *
              <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} data-testid="rp-email"
                className="input-dark w-full mt-1 px-3 py-2.5 rounded" />
            </label>
          </div>
          <div className="border border-white/5 bg-[#1D1F23] p-6 h-fit">
            <div className="label-eyebrow mb-4">Checklist do cadastro</div>
            <ul className="space-y-2 text-sm">
              {checklist.map(([l, ok]) => (
                <li key={l} className={`flex items-center gap-2 ${ok ? "text-emerald-400" : "text-neutral-500"}`}>
                  {ok ? <CheckCircle2 size={15} /> : <Circle size={15} />} {l}
                </li>
              ))}
            </ul>
            <button disabled={!dataOk} onClick={() => setStep(2)} data-testid="rp-next1"
              className="btn-gold w-full mt-6 py-3 rounded-full text-sm disabled:opacity-40">
              Continuar: escolher plano
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div>
          <div className="text-sm text-neutral-300 mb-4">Qual plano <strong>{form.name.split(" ")[0]}</strong> vai assinar?</div>
          <div className="grid md:grid-cols-3 gap-4">
            {plans.map(p => (
              <button key={p.id} type="button" onClick={() => setPlanId(p.id)} data-testid={`rp-plan-${p.id}`}
                className={`text-left border p-5 transition-colors ${planId === p.id ? "border-brand bg-brand/5" : "border-white/10 bg-[#1D1F23] hover:border-white/30"}`}>
                <div className="font-display text-2xl">{p.name}</div>
                <div className="font-display text-3xl text-brand mt-1">{BRL(p.price)}<span className="text-xs text-neutral-500">/mês</span></div>
                <ul className="mt-3 space-y-1 text-xs text-neutral-400">
                  {(p.benefits || []).map(b => <li key={b}>• {b}</li>)}
                </ul>
              </button>
            ))}
          </div>
          <div className="flex gap-3 mt-6">
            <button onClick={() => setStep(1)} className="btn-ghost-gold px-5 py-3 rounded-full text-sm inline-flex items-center gap-2"><ArrowLeft size={13} /> Voltar</button>
            <button disabled={!planId} onClick={() => setStep(3)} data-testid="rp-next2"
              className="btn-gold flex-1 py-3 rounded-full text-sm disabled:opacity-40">Continuar: pagamento</button>
          </div>
        </div>
      )}

      {step === 3 && plan && (
        <div className="max-w-md border border-white/10 bg-[#141518] p-6 space-y-5">
          <div className="flex items-baseline justify-between border-b border-white/5 pb-3">
            <div>
              <div className="text-sm text-neutral-400">{form.name}</div>
              <div className="font-display text-xl">Plano {plan.name}</div>
            </div>
            <div className="font-display text-3xl text-brand">{BRL(plan.price)}</div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {METHODS.map(([v, l]) => (
              <button key={v} type="button" onClick={() => setMethod(v)} data-testid={`rp-method-${v}`}
                className={`py-3 rounded text-xs border ${method === v ? "border-brand text-brand bg-brand/10" : "border-white/10 text-neutral-300"}`}>
                {l}
              </button>
            ))}
          </div>
          <div className="text-xs text-neutral-500">Passe na maquininha (ou receba o dinheiro) e só depois confirme. O valor entra no caixa da sua unidade.</div>
          <div className="flex gap-3">
            <button onClick={() => setStep(2)} className="btn-ghost-gold px-5 py-3 rounded-full text-sm"><ArrowLeft size={13} /></button>
            <button disabled={!method || busy} onClick={finish} data-testid="rp-confirm"
              className="btn-gold flex-1 py-3 rounded-full text-sm disabled:opacity-40">
              {busy ? "Salvando…" : "Confirmar pagamento"}
            </button>
          </div>
        </div>
      )}

      {step === 4 && done && (
        <div data-testid="rp-done" className="max-w-lg border border-emerald-500/40 bg-emerald-500/5 p-6 space-y-4">
          <div className="flex items-center gap-2 text-emerald-400"><CheckCircle2 size={18} /><span className="font-display text-2xl">Plano ativo</span></div>
          <div className="text-sm text-neutral-300 space-y-1">
            <div><strong>{done.name}</strong> · Plano {done.plan} · {BRL(done.amount)}</div>
            <div>Status: <span className="text-emerald-400">Regular</span> · Próximo vencimento: <strong>{dBR(done.due_date)}</strong></div>
          </div>
          <div className="border border-white/10 bg-[#141518] p-4 text-sm space-y-1">
            <div className="text-xs text-neutral-400 mb-1">Acesso do cliente ao site</div>
            <div>E-mail: <strong>{done.email}</strong></div>
            <div>Senha provisória: <strong className="text-brand">{done.temp_password}</strong></div>
            <div className="text-[11px] text-neutral-500">Ele troca a senha no primeiro acesso. Esta senha só aparece agora.</div>
          </div>
          <div className="flex flex-wrap gap-3">
            <a href={wa} target="_blank" rel="noreferrer" className="btn-gold px-5 py-2 rounded-full text-sm inline-flex items-center gap-2">
              <MessageCircle size={14} /> Enviar no WhatsApp
            </a>
            <button onClick={() => { navigator.clipboard?.writeText(msg); toast.success("Copiado"); }}
              className="btn-ghost-gold px-5 py-2 rounded-full text-sm inline-flex items-center gap-2"><Copy size={14} /> Copiar</button>
            <button onClick={restart} data-testid="rp-new" className="btn-ghost-gold px-5 py-2 rounded-full text-sm">Novo cadastro</button>
          </div>
        </div>
      )}
    </div>
  );
}
