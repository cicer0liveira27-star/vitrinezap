import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { Sparkles, Send, X, Clock, Lock, MessageCircle, CreditCard, BadgeCheck, Repeat, Check, AlertTriangle, ShieldCheck } from "lucide-react";
import { api, formatApiError } from "../lib/api";
import { useTenant, waLink } from "../contexts/TenantContext";
import { useAuth } from "../contexts/AuthContext";

// Faixa do teste grátis (plano, dias restantes) e pedidos ao suporte GestorBarber.
export function RequestModal({ feature, onClose }) {
  const [labels, setLabels] = useState({});
  const { tenant } = useTenant();
  const [f, setF] = useState(feature || "");
  const [msg, setMsg] = useState("");
  const [sending, setSending] = useState(false);
  useEffect(() => { api.get("/gb/plans").then(r => setLabels(r.data.feature_labels || {})).catch(() => {}); }, []);
  const locked = Object.keys(labels).filter(k => !(tenant.features || []).includes(k));

  const send = async (e) => {
    e.preventDefault();
    setSending(true);
    try {
      await api.post("/gb/requests", { feature: f || null, message: msg });
      toast.success("Pedido enviado! Avisamos você por e-mail quando for respondido.");
      onClose(true);
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setSending(false); }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-4" onClick={() => onClose(false)}>
      <form onSubmit={send} onClick={e => e.stopPropagation()} className="w-full max-w-lg bg-[#1D1F23] border border-white/10 rounded-lg p-7 space-y-5" data-testid="trial-request-modal">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-2xl">Solicitar ao GestorBarber</h3>
          <button type="button" onClick={() => onClose(false)} aria-label="Fechar" className="text-neutral-400 hover:text-white"><X size={18} /></button>
        </div>
        <div>
          <label className="label-eyebrow text-neutral-400">Recurso (opcional)</label>
          <select value={f} onChange={e => setF(e.target.value)} className="input-dark w-full mt-2 px-4 py-3 rounded">
            <option value="">Outro pedido / dúvida</option>
            {locked.map(k => <option key={k} value={k}>Liberar: {labels[k]}</option>)}
          </select>
        </div>
        <div>
          <label className="label-eyebrow text-neutral-400">Mensagem</label>
          <textarea value={msg} onChange={e => setMsg(e.target.value)} rows={4} maxLength={800} required={!f}
            placeholder="Ex.: quero testar com 2 unidades, ou preciso importar meus clientes da planilha."
            className="input-dark w-full mt-2 px-4 py-3 rounded" />
        </div>
        <button disabled={sending} className="btn-gold w-full py-3 rounded-full text-sm flex items-center justify-center gap-2 disabled:opacity-60">
          <Send size={14} /> {sending ? "Enviando..." : "Enviar pedido"}
        </button>
      </form>
    </div>
  );
}


const PLANOS_PADRAO = [["essential", "Essential", 89.9], ["professional", "Professional", 149.9], ["premium", "Premium", 249.9]];
const reais = (v) => Number(v || 0).toFixed(2).replace(".", ",");
const MESES = [1, 3, 6, 12];

// Contratar: paga a mensalidade do GestorBarber no checkout do Mercado Pago (Pix, cartão ou boleto)
export function CheckoutModal({ trial, onClose, payToken = null, email = "" }) {
  const [plan, setPlan] = useState(trial.paid_plan || trial.plan || "professional");
  const [meses, setMeses] = useState(1);
  const [modo, setModo] = useState("auto");   // auto = cartão todo mês · avulso = Pix/cartão/boleto por período
  const [mpEmail, setMpEmail] = useState(email);
  const [going, setGoing] = useState(false);
  const [PLANOS, setPlanos] = useState(PLANOS_PADRAO);
  useEffect(() => { api.get("/gb/plans").then(r => setPlanos((r.data.plans || []).map(p => [p.id, p.name, p.price]))).catch(() => {}); }, []);
  const preco = PLANOS.find(p => p[0] === plan)?.[2] || 0;
  const pagar = async () => {
    setGoing(true);
    try {
      const { data } = modo === "auto"
        ? (payToken ? await api.post("/gb/subscribe/blocked", { pay_token: payToken, plan, payer_email: mpEmail })
                    : await api.post("/gb/subscribe", { plan, payer_email: mpEmail }))
        : (payToken ? await api.post("/gb/checkout/blocked", { pay_token: payToken, plan, meses })
                    : await api.post("/gb/checkout", { plan, meses }));
      if (!data.url) throw new Error();
      window.location.href = data.url;
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || "Não foi possível abrir o pagamento");
      setGoing(false);
    }
  };
  return (
    <div className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-4" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} className="w-full max-w-lg bg-[#1D1F23] border border-white/10 rounded-lg p-7 space-y-5" data-testid="gb-checkout">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-2xl">Contratar o GestorBarber</h3>
          <button type="button" onClick={onClose} aria-label="Fechar" className="text-neutral-400 hover:text-white"><X size={18} /></button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {PLANOS.map(([id, nome, v]) => (
            <button key={id} type="button" onClick={() => setPlan(id)} aria-pressed={plan === id}
              className={`p-3 rounded border text-left ${plan === id ? "border-brand bg-brand/[0.08]" : "border-white/10 hover:border-white/25"}`}>
              <div className="text-sm font-semibold">{nome}</div><div className="text-xs text-neutral-400">R$ {reais(v)}/mês</div>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Forma de pagamento">
          {[["auto", "Cartão automático", "Cobra sozinho todo mês"], ["avulso", "Pix ou avulso", "Você paga quando vencer"]].map(([k, t, d]) => (
            <button key={k} type="button" role="radio" aria-checked={modo === k} onClick={() => setModo(k)} data-testid={`gb-modo-${k}`}
              className={`p-3 rounded border text-left ${modo === k ? "border-brand bg-brand/[0.08]" : "border-white/10 hover:border-white/25"}`}>
              <div className="text-sm font-semibold">{t}</div><div className="text-xs text-neutral-400">{d}</div>
            </button>
          ))}
        </div>
        {modo === "auto" ? (
          <label className="block">
            <span className="label-eyebrow text-neutral-400">E-mail da sua conta Mercado Pago</span>
            <input type="email" value={mpEmail} onChange={e => setMpEmail(e.target.value)} placeholder="o e-mail que você usa no Mercado Pago"
              className="input-dark w-full mt-2 px-4 py-3 rounded" data-testid="gb-mp-email" />
            <span className="block text-[11px] text-neutral-500 mt-1">Use o mesmo e-mail da conta em que vai cadastrar o cartão.</span>
          </label>
        ) : (
        <div>
          <div className="label-eyebrow text-neutral-400 mb-2">Pagar quantos meses</div>
          <div className="flex gap-2">
            {MESES.map(m => (
              <button key={m} type="button" onClick={() => setMeses(m)} aria-pressed={meses === m}
                className={`flex-1 py-2 rounded border text-sm ${meses === m ? "border-brand text-brand" : "border-white/10 text-neutral-300"}`}>{m} {m === 1 ? "mês" : "meses"}</button>
            ))}
          </div>
        </div>
        )}
        <div className="flex items-baseline justify-between border-t border-white/5 pt-4">
          <span className="text-sm text-neutral-400">{modo === "auto" ? "Por mês" : "Total"}</span>
          <span className="font-display text-3xl">R$ {(preco * (modo === "auto" ? 1 : meses)).toLocaleString("pt-BR")}</span>
        </div>
        <button onClick={pagar} disabled={going} className="btn-gold w-full py-3 rounded-full text-sm flex items-center justify-center gap-2 disabled:opacity-60">
          <CreditCard size={14} /> {going ? "Abrindo o Mercado Pago..." : modo === "auto" ? "Assinar com cartão" : "Pagar com Mercado Pago"}
        </button>
        <p className="text-xs text-neutral-500 text-center">{modo === "auto"
          ? "Cartão de crédito ou saldo Mercado Pago, cobrado todo mês. Cancele quando quiser. Sem taxa de implantação."
          : "Pix, cartão de crédito ou boleto. Sem taxa de implantação. A confirmação é automática."}</p>
      </div>
    </div>
  );
}

// Trocar de plano durante o teste (escolheu errado no cadastro, ou quer ver outro)
export function ChangePlanModal({ trial, onClose }) {
  const { reload } = useTenant();
  const [plans, setPlans] = useState([]);
  const [plan, setPlan] = useState(trial.plan);
  const [saving, setSaving] = useState(false);
  useEffect(() => { api.get("/gb/plans").then(r => setPlans(r.data.plans || [])).catch(() => {}); }, []);
  const salvar = async () => {
    setSaving(true);
    try {
      await api.put("/gb/plan", { plan });
      await reload();
      toast.success("Plano alterado!");
      onClose();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); setSaving(false); }
  };
  return (
    <div className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-4 overflow-y-auto" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} className="w-full max-w-5xl bg-[#1D1F23] border border-white/10 rounded-lg p-7 space-y-5 my-8" data-testid="gb-change-plan">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-2xl">Alterar plano</h3>
          <button type="button" onClick={onClose} aria-label="Fechar" className="text-neutral-400 hover:text-white"><X size={18} /></button>
        </div>
        <div className="grid md:grid-cols-3 gap-3">
          {plans.map(p => (
            <button key={p.id} type="button" onClick={() => setPlan(p.id)} aria-pressed={plan === p.id}
              className={`text-left p-5 rounded border flex flex-col gap-2 ${plan === p.id ? "border-brand bg-brand/[0.08]" : "border-white/10 hover:border-white/25"}`}>
              <div className="flex items-center justify-between"><span className="font-display text-xl">{p.name}</span>{trial.plan === p.id && <span className="text-xs text-neutral-400">Atual</span>}</div>
              <div><span className="font-display text-2xl">R$ {reais(p.price)}</span><span className="text-xs text-neutral-400"> /mês</span></div>
              <ul className="space-y-1 mt-1">
                {p.features.map(f => <li key={f.id} className="flex gap-1.5 text-xs text-neutral-300"><Check size={12} className="text-brand mt-0.5 shrink-0" />{f.label}</li>)}
              </ul>
            </button>
          ))}
        </div>
        <button onClick={salvar} disabled={saving || plan === trial.plan} className="btn-gold w-full py-3 rounded-full text-sm disabled:opacity-50">
          {saving ? "Salvando..." : plan === trial.plan ? "Escolha outro plano" : `Mudar para o ${plans.find(p => p.id === plan)?.name || "plano"}`}
        </button>
      </div>
    </div>
  );
}

/** Aviso fixo da demonstração: todas as contas de teste usam o mesmo banco (clientes, agenda, fila, caixa e TV).
 *  Quem já pagou continua aqui até a implantação do sistema próprio da barbearia. */
export function DemoNotice({ trial }) {
  if (!trial) return null;
  const pago = trial.status === "assinante";
  return (
    <div className={`mb-6 rounded-lg border p-4 flex gap-3 text-sm ${pago ? "border-emerald-400/40 bg-emerald-500/[0.07]" : "border-amber-400/40 bg-amber-500/[0.08]"}`} data-testid="demo-notice">
      {pago ? <ShieldCheck size={18} className="text-emerald-300 shrink-0 mt-0.5" /> : <AlertTriangle size={18} className="text-amber-300 shrink-0 mt-0.5" />}
      <p className="text-neutral-200 leading-relaxed">
        {pago
          ? (trial.shop_url
              ? <><b>Sua barbearia está pronta!</b> O sistema exclusivo, com banco de dados e TV só seus, está em <b className="break-all">{trial.shop_url.replace("https://", "")}</b>. Entre lá com o mesmo e-mail e senha. Esta área aqui é só a demonstração.</>
              : <><b>Pagamento confirmado!</b> O sistema exclusivo da sua barbearia está sendo criado e o endereço chega no seu e-mail em instantes.</>)
          : trial.teste_url && window.location.origin === trial.teste_url
          ? <><b>Esta é a sua barbearia de teste.</b> Só você e a sua equipe veem o que é cadastrado aqui: cadastre barbeiros, serviços e clientes à vontade. Quando você contratar, ela muda para o endereço definitivo <b className="break-all">{trial.teste_url.replace("https://", "").replace("-teste.", ".")}</b> com tudo o que você já fez.</>
          : <><b>Ambiente de demonstração compartilhado.</b> Use <b>só dados de exemplo</b>: clientes, agenda, fila, caixa e TV daqui são vistos por todas as barbearias em teste. Quando você contratar, o sistema exclusivo da sua barbearia, com endereço, banco de dados e TV só seus, é criado na hora.</>}
      </p>
      {pago && trial.shop_url && <a href={`${trial.shop_url}/login`} className="btn-gold px-4 py-2 rounded-full text-xs self-center shrink-0 ml-auto" data-testid="open-shop">Abrir minha barbearia</a>}
    </div>
  );
}

export default function TrialBar({ trial, onRequest }) {
  const { user } = useAuth();
  const [reqs, setReqs] = useState([]);
  useEffect(() => { api.get("/gb/me").then(r => setReqs(r.data.requests || [])).catch(() => {}); }, []);
  if (!trial) return null;
  const [pay, setPay] = useState(false);
  const [trocar, setTrocar] = useState(false);
  const pend = reqs.filter(r => r.status === "pendente").length;
  const assinante = trial.status === "assinante";
  const pagoAte = trial.paid_until ? new Date(trial.paid_until).toLocaleDateString("pt-BR") : "";
  const respondidos = reqs.filter(r => r.status !== "pendente").slice(0, 3);
  const ativo = trial.status === "ativo" || trial.status === "assinante";
  const wa = waLink(trial.suporte_whatsapp, `Olá! Estou testando o GestorBarber (${trial.shop_name || ""}) e quero continuar.`);
  return (
    <div className={`mb-8 rounded-lg border p-5 ${ativo ? "border-brand/40 bg-brand/[0.06]" : "border-red-400/40 bg-red-500/10"}`} data-testid="trial-bar">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-2">
          {assinante ? <BadgeCheck size={16} className="text-emerald-300" /> : ativo ? <Sparkles size={16} className="text-brand" /> : <Lock size={16} className="text-red-300" />}
          <span className="text-sm">
            {assinante ? <>Assinante · plano <b>{trial.plan_name}</b> · pago até <b>{pagoAte}</b></>
             : ativo ? <>Teste grátis · plano <b>{trial.plan_name}</b> (R$ {reais(trial.price)}/mês)</>
                   : trial.status === "bloqueado" ? <>Seu teste foi pausado pelo suporte.</> : <>Seu período de teste terminou.</>}
          </span>
        </div>
        {ativo && !assinante && <span className="flex items-center gap-1.5 text-sm text-neutral-300"><Clock size={14} /> {trial.dias_restantes} {trial.dias_restantes === 1 ? "dia restante" : "dias restantes"}</span>}
        <div className="flex flex-wrap gap-2 ml-auto">
          {trial.status === "ativo" && <button onClick={() => setTrocar(true)} data-testid="gb-change-plan-btn" className="btn-ghost-gold px-4 py-2 rounded-full text-xs flex items-center gap-1.5">
            <Repeat size={12} /> Alterar plano
          </button>}
          <button onClick={() => onRequest("")} className="btn-ghost-gold px-4 py-2 rounded-full text-xs flex items-center gap-1.5" data-testid="trial-request-btn">
            <Send size={12} /> Solicitar {pend ? `(${pend} aguardando)` : ""}
          </button>
          {wa && <a href={wa} target="_blank" rel="noreferrer" className="btn-ghost-gold px-4 py-2 rounded-full text-xs flex items-center gap-1.5">
            <MessageCircle size={12} /> WhatsApp
          </a>}
          {trial.checkout && <button onClick={() => setPay(true)} data-testid="gb-contratar" className="btn-gold px-4 py-2 rounded-full text-xs flex items-center gap-1.5">
            <CreditCard size={12} /> {assinante ? "Renovar" : "Contratar"}
          </button>}
        </div>
      </div>
      {pay && <CheckoutModal trial={trial} email={user?.email || ""} onClose={() => setPay(false)} />}
      {trocar && <ChangePlanModal trial={trial} onClose={() => setTrocar(false)} />}
      {respondidos.length > 0 && (
        <ul className="mt-4 space-y-1 text-xs text-neutral-300 border-t border-white/5 pt-3">
          {respondidos.map(r => (
            <li key={r.id}><b className={r.status === "atendido" ? "text-emerald-300" : "text-neutral-400"}>{r.status === "atendido" ? "Atendido" : "Recusado"}:</b> {r.feature_label || r.message}{r.reply ? ` — ${r.reply}` : ""}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
