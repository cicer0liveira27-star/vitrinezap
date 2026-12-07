import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, formatApiError } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";
import { toast } from "sonner";
import { Check, Crown, Sparkles, Star, CreditCard } from "lucide-react";
import { BRL } from "../components/PixBox";
import OnlineCheckout from "../components/OnlineCheckout";
import PayOnlineButton from "../components/PayOnlineButton";
import { useOnlinePay } from "../lib/infinitepay";
import { StatusBadge, dateBR } from "../components/ClientSheet";
import { useTenant } from "../contexts/TenantContext";

const ICONS = { essencial: Sparkles, premium: Star, vip: Crown };

export default function Plans() {
  const { tenant } = useTenant();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [plans, setPlans] = useState([]);
  const [mine, setMine] = useState(null);
  const [busy, setBusy] = useState("");

  const loadMine = async () => {
    if (!user) { setMine(null); return; }
    try { const { data } = await api.get("/me/subscription"); setMine(data); } catch { setMine(null); }
  };

  const [payCfg, setPayCfg] = useState(null);
  const onlinePay = useOnlinePay(user);
  useEffect(() => {
    (async () => { try { const { data } = await api.get("/plans"); setPlans(data); } catch {} })();
  }, []);
  useEffect(() => {
    if (!user) { setPayCfg(null); return; }
    api.get("/me/payments/config").then(r => setPayCfg(r.data)).catch(() => setPayCfg(null));
  }, [user]);
  const [cardForm, setCardForm] = useState(false);
  const removeCard = async () => {
    if (!window.confirm("Remover o cartão salvo?")) return;
    try { await api.delete("/me/cards"); toast.success("Cartão removido"); loadMine(); }
    catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };
  const online = payCfg?.enabled && payCfg.methods?.length;
  useEffect(() => { loadMine(); /* eslint-disable-next-line */ }, [user]);

  const sub = mine?.subscription;
  const active = sub && (sub.status === "regular" || sub.status === "atrasado");

  const subscribe = async (plan) => {
    if (!user) { navigate("/login", { state: { from: "/planos" } }); return; }
    setBusy(plan.id);
    try {
      const { data } = await api.post("/me/subscription", { plan_id: plan.id });
      setMine(data);
      toast.success("Plano escolhido! Faça o pagamento abaixo para ativar.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail) || "Erro"); }
    finally { setBusy(""); }
  };

  return (
    <div className="max-w-6xl mx-auto px-6 lg:px-10 py-16" data-testid="plans-page">
      <div className="label-eyebrow mb-3">Clube {tenant.name}</div>
      <h1 className="font-display text-4xl sm:text-5xl mb-4">
        Planos <em className="text-brand not-italic">mensais</em>.
      </h1>
      <p className="text-neutral-400 max-w-xl mb-12">Mantenha o visual sempre em dia pagando um valor fixo por mês.</p>

      {sub && (
        <div className={`border p-6 mb-12 ${sub.status === "atrasado" ? "border-red-500/50 bg-red-500/5" : "border-brand/40 bg-brand/5"}`} data-testid="my-plan">
          <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
            <div>
              <div className="label-eyebrow text-brand mb-1">Seu plano</div>
              <div className="font-display text-3xl">{sub.plan_name} <span className="text-brand">{BRL(sub.price)}</span><span className="text-sm text-neutral-500">/mês</span></div>
              <div className="text-sm text-neutral-400 mt-1">
                {sub.status === "pendente" ? "Aguardando o primeiro pagamento." : <>Próximo vencimento: <strong className="text-neutral-200">{dateBR(sub.due_date)}</strong></>}
              </div>
            </div>
            <StatusBadge status={sub.status} />
          </div>
          {sub.status === "atrasado" && (
            <div className="text-sm text-red-300 mb-5">
              Seu plano está em atraso. Enquanto não for pago, não é possível agendar nem entrar na fila.
            </div>
          )}
          {(() => {
            const payBlock = (<>
              {onlinePay && (
                <div className="mb-6">
                  <div className="label-eyebrow mb-3">Pagamento online</div>
                  <PayOnlineButton kind="subscription" label={`Pagar ${BRL(sub.price)} (PIX ou cartão)`} className="px-6 py-3" />
                  <div className="text-xs text-neutral-500 mt-2">Página segura da InfinitePay. A confirmação é automática e o plano fica em dia na hora.</div>
                </div>
              )}
              {!onlinePay && (<>
                <div className="label-eyebrow mb-3">Pagamento</div>
                <div className="text-sm text-neutral-400">Pague na recepção da barbearia (maquininha ou dinheiro). A recepção confirma e seu plano fica em dia.</div>
              </>)}
              {online && !onlinePay && (
                <div className="mt-6">
                  <div className="label-eyebrow mb-3">Cartão de crédito ou débito</div>
                  <OnlineCheckout config={payCfg} amount={Number(sub.price)} profile={mine.profile} savedCard={mine.saved_card} onPaid={loadMine} />
                </div>
              )}
            </>);
            return sub.status !== "regular" ? payBlock : (
              <details className="text-sm text-neutral-400">
                <summary className="cursor-pointer">Pagar a próxima mensalidade</summary>
                <div className="mt-4">{payBlock}</div>
              </details>
            );
          })()}
          {online && (
            <div className="border-t border-white/5 mt-6 pt-5" data-testid="my-card">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm flex items-center gap-2">
                  <CreditCard size={15} className="text-brand" />
                  {mine.saved_card
                    ? <>Cartão salvo <span className="">{mine.saved_card.brand}</span> •••• {mine.saved_card.last4}
                        {mine.saved_card.exp_month && <span className="text-neutral-500"> · {String(mine.saved_card.exp_month).padStart(2, "0")}/{mine.saved_card.exp_year}</span>}</>
                    : "Nenhum cartão salvo"}
                </div>
                <div className="flex gap-3">
                  {mine.saved_card && <button onClick={removeCard} className="text-xs text-neutral-500 hover:text-red-400">Remover</button>}
                  <button onClick={() => setCardForm(!cardForm)} data-testid="card-toggle" className="btn-ghost-gold px-4 py-2 rounded-full text-sm">
                    {cardForm ? "Fechar" : mine.saved_card ? "Trocar cartão" : "Cadastrar cartão"}
                  </button>
                </div>
              </div>
              {cardForm && (
                <div className="mt-4">
                  <OnlineCheckout mode="save" config={payCfg} profile={mine.profile}
                    onPaid={() => { setCardForm(false); loadMine(); }} />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-6">
        {plans.map((p, i) => {
          const Icon = ICONS[p.id] || Sparkles;
          const popular = p.id === "premium";
          const isMine = active && sub.plan_id === p.id;
          return (
            <div key={p.id} data-testid={`plan-${p.id}`}
              className={`relative border p-8 flex flex-col hover-lift
                ${popular ? "border-brand bg-gradient-to-b from-brand/10 to-transparent" : "border-white/5 bg-[#1D1F23]"}`}>
              {popular && <div className="absolute -top-3 left-6 bg-brand text-black px-3 py-1 text-xs font-semibold">Mais popular</div>}
              <div className="flex items-center justify-between">
                <Icon className="text-brand" size={22} />
                <span className="label-eyebrow">{String(i + 1).padStart(2, "0")}</span>
              </div>
              <h3 className="font-display text-3xl mt-6">{p.name}</h3>
              <div className="mt-4 flex items-baseline gap-2">
                <span className="font-display text-4xl text-brand">{BRL(p.price)}</span>
                <span className="text-xs text-neutral-500">/mês</span>
              </div>
              <ul className="mt-8 space-y-3 text-sm text-neutral-300 flex-1">
                {(p.benefits || []).map(f => (
                  <li key={f} className="flex items-start gap-2"><Check size={14} className="text-brand mt-0.5" /> <span>{f}</span></li>
                ))}
                {p.dias_texto && p.dias_texto !== "todos os dias" && (
                  <li className="flex items-start gap-2 text-amber-200" data-testid={`dias-${p.id}`}><Check size={14} className="text-brand mt-0.5" />
                    <span>Uso do plano: {p.dias_texto}</span></li>
                )}
              </ul>
              <button data-testid={`subscribe-${p.id}`} onClick={() => subscribe(p)} disabled={busy === p.id || active}
                className={`mt-8 py-3 rounded-full text-xs ${popular ? "btn-gold" : "btn-ghost-gold"} disabled:opacity-50`}>
                {isMine ? "Seu plano atual" : active ? "Você já tem um plano" : busy === p.id ? "Aguarde…" : "Assinar"}
              </button>
            </div>
          );
        })}
      </div>

      <div className="mt-12 text-xs text-neutral-500 border-t border-white/5 pt-6">
        {online ? "Pagamento por PIX ou cartão no próprio site." : tenant.pix_enabled ? "Pagamento por PIX (chave e QR Code na hora de pagar)." : "Pagamento na barbearia."} Para trocar de plano, fale com a barbearia.
      </div>
    </div>
  );
}

// Retorno do Stripe depois de cadastrar o cartão
export function CardOk() {
  const [sp] = useSearchParams();
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get(`/payments/card-setup/${sp.get("session_id")}`);
        setState({ loading: false, ...data });
      } catch { setState({ loading: false, ok: false }); }
    })();
  }, [sp]);
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-6">
      <div className="border border-white/5 bg-[#1D1F23] p-10 max-w-md text-center">
        <CreditCard className="mx-auto text-brand" />
        <h1 className="font-display text-3xl mt-4">
          {state.loading ? "Confirmando…" : state.ok ? "Cartão cadastrado!" : "Não foi possível confirmar"}
        </h1>
        {state.ok && <p className="text-sm text-neutral-400 mt-3"><span className="">{state.card.brand}</span> •••• {state.card.last4}</p>}
        <Link to="/planos" className="btn-gold inline-block mt-8 px-6 py-3 rounded-full text-sm">Voltar</Link>
      </div>
    </div>
  );
}
