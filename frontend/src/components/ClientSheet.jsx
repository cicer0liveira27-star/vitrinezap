import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";
import { toast } from "sonner";
import { X, User, Crown, AlertCircle, KeyRound, CreditCard, Mail, Wallet, Save, Link2, MessageCircle } from "lucide-react";
import { BRL } from "./PixBox";
import { waChargeLink, waNumber, firstName } from "../lib/whatsapp";
import PayChoiceModal from "./PayChoiceModal";
import { tenantNow, siteHost, useTenant } from "../contexts/TenantContext";

export const STATUS_STYLE = {
  regular: "border-emerald-500/40 text-emerald-400",
  atrasado: "border-red-500/50 text-red-400",
  pendente: "border-amber-500/40 text-amber-400",
  cancelado: "border-white/10 text-neutral-500",
};
export const STATUS_LABEL = { regular: "Regular", atrasado: "Atrasado", pendente: "Pendente", cancelado: "Cancelado" };
export const dateBR = (d) => (d && d.length >= 10 ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "-");

const todayISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
function addMonthISO(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  const last = new Date(ny, nm, 0).getDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}
// Mesma regra do servidor: em dia mantém o ciclo; atrasado/pendente conta da data do pagamento.
export function nextDue(sub) {
  const today = todayISO();
  const ok = sub && sub.status === "regular" && sub.due_date && sub.due_date >= today;
  return addMonthISO(ok ? sub.due_date : today);
}

export function StatusBadge({ status }) {
  return (
    <span className={`text-xs px-2 py-1 border ${STATUS_STYLE[status] || STATUS_STYLE.cancelado}`}>
      {STATUS_LABEL[status] || status}
    </span>
  );
}

const BILLING = ["Manual", "Site-Pix", "Site-Crédito"];
const METHODS = [{ v: "pix", l: "PIX" }, { v: "dinheiro", l: "Dinheiro" }, { v: "credito", l: "Crédito" }, { v: "debito", l: "Débito" }];

function Section({ icon: Icon, title, children, right }) {
  return (
    <div className="border border-white/5 bg-[#1D1F23] p-5">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2 text-brand"><Icon size={14} /><span className="label-eyebrow">{title}</span></div>
        {right}
      </div>
      {children}
    </div>
  );
}

const inp = "input-dark w-full px-3 py-2 rounded text-sm";

export default function ClientSheet({ uid, onClose, onChanged }) {
  const { has } = useTenant();
  const { user } = useAuth();
  const emTeste = !!user?.trial;   // cobrança por e-mail fica escondida para contas em teste
  const comPlano = has("planos_assinatura");
  const [data, setData] = useState(null);
  const [plans, setPlans] = useState([]);
  const [profile, setProfile] = useState({});
  const [sub, setSub] = useState({ plan_id: "", price: "", due_date: "", billing_type: "Manual", status: "regular" });
  const [pay, setPay] = useState({ method: "pix", amount: "" });
  const [busy, setBusy] = useState("");
  const [receiving, setReceiving] = useState(null);

  const load = async () => {
    try {
      const [c, p] = await Promise.all([api.get(`/clients/${uid}`), api.get("/plans")]);
      setData(c.data); setPlans(p.data);
      const u = c.data.user;
      setProfile({ name: u.name || "", email: u.email || "", phone: u.phone || "", cpf: u.cpf || "", sem_cpf: !!u.sem_cpf, birth_date: u.birth_date || "",
                   address: { street: "", number: "", district: "", city: "", state: "", ...(u.address || {}) } });
      const s = c.data.subscription;
      setSub(s ? { plan_id: s.plan_id, price: s.price ?? "", due_date: s.due_date || "", billing_type: s.billing_type || "Manual", status: s.status }
               : { plan_id: p.data[0]?.id || "", price: p.data[0]?.price ?? "", due_date: "", billing_type: "Manual", status: "regular" });
      setPay({ method: "pix", amount: s?.price ?? "" });
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [uid]);

  const run = async (key, fn, ok) => {
    setBusy(key);
    try { await fn(); if (ok) toast.success(ok); await load(); onChanged && onChanged(); }
    catch (err) { toast.error(formatApiError(err.response?.data?.detail) || "Erro"); }
    finally { setBusy(""); }
  };

  const saveProfile = () => run("profile", () => api.put(`/clients/${uid}`, profile), "Dados salvos");
  const saveSub = () => run("sub", () => api.put(`/clients/${uid}/subscription`, {
    ...sub, price: sub.price === "" ? null : Number(sub.price), due_date: sub.due_date || null,
  }), "Plano salvo");
  const [saindo, setSaindo] = useState(false);
  const [motivo, setMotivo] = useState("");
  const cancelSub = () => run("cancel", async () => {
    const { data: r } = await api.delete(`/clients/${uid}/subscription`, { params: { motivo: motivo.trim() || undefined } });
    toast.success(`Cliente descadastrado do plano. Agora paga avulso.${r?.agendamentos_avulsos ? ` ${r.agendamentos_avulsos} agendamento(s) futuro(s) passam a ser cobrados.` : ""}`);
    setSaindo(false); setMotivo("");
  });
  const [payUnits, setPayUnits] = useState([]);
  useEffect(() => { api.get("/units").then(r => setPayUnits(r.data)).catch(() => {}); }, []);
  const registerPay = () => {
    if (!pay.unit_id) { toast.error("Escolha a unidade onde o pagamento entrou (para aparecer no Caixa do Dia)"); return; }
    return run("pay", () => api.post(`/clients/${uid}/subscription/pay`, {
      method: pay.method, amount: pay.amount === "" ? null : Number(pay.amount), unit_id: pay.unit_id,
    }), "Pagamento registrado. Próximo vencimento atualizado.");
  };
  const [tempPwd, setTempPwd] = useState(null);
  const [novaSenha, setNovaSenha] = useState("");
  const resetPwd = async () => {
    const escolhida = novaSenha.trim();
    if (escolhida && escolhida.length < 6) { toast.error("A senha precisa ter pelo menos 6 caracteres"); return; }
    if (!window.confirm(`${escolhida ? "Definir esta senha provisória" : "Gerar uma senha provisória"} para o cliente? A senha atual dele deixa de funcionar.`)) return;
    try {
      const { data } = await api.post(`/clients/${uid}/reset-password`, escolhida ? { password: escolhida } : {});
      setTempPwd(data); setNovaSenha("");
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };
  const sendEmail = () => run("email", () => api.post(`/clients/${uid}/charge-email`), "E-mail de cobrança enviado");

  const receive = async (method) => {
    const r = receiving;
    await run("charge", () => api.post(`/charges/${r.kind}/${r.id}/pay`, { method }), "Pagamento recebido");
    setReceiving(null);
  };
  const pending = data?.pending || [];

  const u = data?.user; const s = data?.subscription;
  const setP = (k) => (e) => setProfile({ ...profile, [k]: e.target.value });
  const setA = (k) => (e) => setProfile({ ...profile, address: { ...profile.address, [k]: e.target.value } });
  const setS = (k) => (e) => {
    const v = e.target.value;
    if (k === "plan_id") { const pl = plans.find(p => p.id === v); setSub({ ...sub, plan_id: v, price: s ? sub.price : pl?.price ?? "" }); }
    else setSub({ ...sub, [k]: v });
  };

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-black/70" onClick={onClose} data-testid="client-sheet">
      <div className="w-full max-w-2xl h-full overflow-y-auto bg-[#141518] border-l border-white/10 p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="label-eyebrow mb-1">Cadastro do cliente</div>
            <h2 className="font-display text-3xl">{u?.name || "…"}</h2>
            <div className="text-sm text-neutral-400 mt-1">{u?.email} {u?.phone && <>· {u.phone}</>}</div>
            {u && <div className="text-xs text-neutral-500 mt-1">
              {u.cpf && <>CPF {u.cpf} · </>}
              {!u.cpf && u.cpf_ficticio && <>Sem CPF · ID {u.cpf_ficticio} · </>}
              {u.birth_date && <>Nascimento {dateBR(u.birth_date)} · </>}
              Cliente desde {dateBR(u.registered_at || u.created_at)}
              {u.last_visit && <> · Última visita {dateBR(u.last_visit)}</>}
              {u.saved_card && <> · Cartão <span className="">{u.saved_card.brand}</span> •••• {u.saved_card.last4}</>}
            </div>}
            {u?.must_change_password && <div className="text-xs text-amber-400 mt-1">Ainda não fez o primeiro acesso (senha padrão)</div>}
          </div>
          <div className="flex items-center gap-3">
            {s && <StatusBadge status={s.status} />}
            <button onClick={onClose} className="text-neutral-400 hover:text-white" aria-label="Fechar"><X /></button>
          </div>
        </div>

        {!data ? <div className="text-sm text-neutral-500">Carregando…</div> : (<>
          {comPlano && <Section icon={Crown} title="Plano assinado"
            right={s && !saindo && <button onClick={() => setSaindo(true)} data-testid="cs-unsubscribe"
              className="text-xs px-3 py-1.5 rounded-full border border-red-500/40 text-red-400 hover:bg-red-500/10">Descadastrar do plano</button>}>
            {s && saindo && (
              <div className="border border-red-500/30 bg-red-500/5 p-4 mb-4" data-testid="cs-unsubscribe-box">
                <div className="text-sm text-neutral-200">Tirar <b>{u?.name?.split(" ")[0]}</b> do plano <b>{s.plan_name || s.plan_id}</b>?</div>
                <div className="text-xs text-neutral-400 mt-1">Ele continua cliente e passa a pagar cada corte avulso. Os agendamentos futuros que estavam inclusos no plano passam a ser cobrados pelo valor normal. Não gera nenhuma cobrança nova.</div>
                <input value={motivo} onChange={e => setMotivo(e.target.value)} maxLength={300} placeholder="Motivo (opcional): ex.: pediu para sair, vai cortar avulso"
                  className={inp + " mt-3"} data-testid="cs-unsubscribe-reason" />
                <div className="flex gap-2 mt-3">
                  <button onClick={cancelSub} disabled={busy === "cancel"} data-testid="cs-unsubscribe-confirm"
                    className="px-4 py-2 rounded-full text-xs bg-red-500/80 hover:bg-red-500 text-white disabled:opacity-50">
                    {busy === "cancel" ? "Descadastrando…" : "Confirmar descadastro"}</button>
                  <button onClick={() => { setSaindo(false); setMotivo(""); }} className="px-4 py-2 rounded-full text-xs border border-white/10 text-neutral-400">Voltar</button>
                </div>
              </div>
            )}
            {!s && data?.plano_anterior && (
              <div className="text-xs text-neutral-400 border border-white/10 px-3 py-2 mb-4">
                Saiu do plano <b>{data.plano_anterior.plan_name}</b>
                {data.plano_anterior.cancelled_at && <> em {dateBR(String(data.plano_anterior.cancelled_at).slice(0, 10))}</>}
                {data.plano_anterior.cancelled_by && <> por {data.plano_anterior.cancelled_by}</>}
                {data.plano_anterior.motivo && <> · motivo: {data.plano_anterior.motivo}</>}
                <span className="block text-neutral-500 mt-0.5">Hoje paga avulso. Para voltar a um plano, escolha abaixo e clique em Ativar plano.</span>
              </div>
            )}
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="text-xs text-neutral-400">Plano
                <select value={sub.plan_id} onChange={setS("plan_id")} className={inp + " mt-1"} data-testid="cs-plan">
                  {plans.map(p => <option key={p.id} value={p.id}>{p.name} · {BRL(p.price)}</option>)}
                </select>
              </label>
              <label className="text-xs text-neutral-400">Valor que o cliente paga (R$)
                <input type="number" step="0.01" min="0" value={sub.price} onChange={setS("price")} className={inp + " mt-1"} />
              </label>
              <label className="text-xs text-neutral-400">Próximo vencimento
                <input type="date" value={sub.due_date} onChange={setS("due_date")} className={inp + " mt-1"} />
              </label>
              <label className="text-xs text-neutral-400">Situação
                <select value={sub.status} onChange={setS("status")} className={inp + " mt-1"}>
                  {Object.entries(STATUS_LABEL).filter(([k]) => k !== "cancelado").map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <label className="text-xs text-neutral-400">Tipo de cobrança
                <select value={sub.billing_type} onChange={setS("billing_type")} className={inp + " mt-1"}>
                  {BILLING.map(b => <option key={b}>{b}</option>)}
                </select>
              </label>
              {s && <div className="text-xs text-neutral-500 self-end pb-2">
                Benefícios: {s.benefits?.join(" · ") || "-"}
                {s.legacy_plan && <div className="mt-1">Site antigo: {s.legacy_plan}
                  {s.legacy_due_date && <> · vencimento {dateBR(s.legacy_due_date)}</>}
                  {s.legacy_status && <> · {s.legacy_status}</>}</div>}
              </div>}
            </div>
            <button onClick={saveSub} disabled={busy === "sub"} className="btn-gold mt-4 px-5 py-2 rounded-full text-sm inline-flex items-center gap-2">
              <Save size={13} /> {s ? "Salvar plano" : "Ativar plano"}
            </button>
          </Section>}

          {s && comPlano && (
            <Section icon={Wallet} title="Cobrança">
              <div className="grid sm:grid-cols-4 gap-3 items-end">
                <label className="text-xs text-neutral-400">Forma
                  <select value={pay.method} onChange={e => setPay({ ...pay, method: e.target.value })} className={inp + " mt-1"}>
                    {METHODS.map(m => <option key={m.v} value={m.v}>{m.l}</option>)}
                  </select>
                </label>
                <label className="text-xs text-neutral-400">Unidade (caixa)
                  <select value={pay.unit_id || ""} onChange={e => setPay({ ...pay, unit_id: e.target.value })} className={inp + " mt-1"} data-testid="cs-pay-unit">
                    <option value="">Escolha…</option>
                    {payUnits.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </label>
                <label className="text-xs text-neutral-400">Valor recebido (R$)
                  <input type="number" step="0.01" min="0" value={pay.amount} onChange={e => setPay({ ...pay, amount: e.target.value })} className={inp + " mt-1"} />
                </label>
                <button onClick={registerPay} disabled={busy === "pay"} data-testid="cs-pay"
                  className="btn-gold py-2 rounded-full text-sm">Registrar pagamento</button>
              </div>
              <div className="text-xs text-neutral-500 mt-2">
                Ao registrar, o cliente fica Regular e o próximo vencimento passa a ser <strong className="text-neutral-200">{dateBR(nextDue(s))}</strong>
                {(s.status === "regular" && s.due_date >= todayISO()) ? " (mantém o dia do ciclo)." : " (1 mês a partir de hoje, dia do pagamento)."}
              </div>
              <div className="flex flex-wrap gap-3 mt-4">
                {!emTeste && <button onClick={sendEmail} disabled={busy === "email"} data-testid="cs-email"
                  className="btn-ghost-gold px-4 py-2 rounded-full text-sm inline-flex items-center gap-2">
                  <Mail size={13} /> {busy === "email" ? "Enviando…" : "Enviar cobrança por e-mail"}
                </button>}
                {waChargeLink(u?.phone, u?.name) ? (
                  <a href={waChargeLink(u.phone, u.name)} target="_blank" rel="noopener noreferrer" data-testid="cs-whatsapp"
                    className="px-4 py-2 rounded-full text-xs inline-flex items-center gap-2 border border-emerald-500/50 text-emerald-400 hover:bg-emerald-500/10">
                    <MessageCircle size={13} /> Cobrar no WhatsApp
                  </a>
                ) : <span className="text-xs text-neutral-500 self-center">Sem telefone para WhatsApp</span>}
              </div>
            </Section>
          )}

          <Section icon={AlertCircle} title={`Pendências${pending.length ? ` (${pending.length})` : ""}`}
            right={pending.length > 0 && <span className="text-sm text-amber-300">{BRL(pending.reduce((t, p) => t + Number(p.amount || 0), 0))}</span>}>
            {pending.length === 0 ? (
              <div className="text-sm text-neutral-500">Nenhum atendimento em aberto.</div>
            ) : (
              <div className="space-y-2" data-testid="cs-pending">
                {pending.map(p => (
                  <div key={`${p.kind}-${p.id}`} className="flex flex-wrap items-center justify-between gap-3 border-t border-white/5 pt-2 first:border-0 first:pt-0 text-sm">
                    <div>
                      <div>{p.description}</div>
                      <div className="text-xs text-neutral-500">{dateBR(p.date)}{p.time ? ` · ${p.time}` : ""}{p.unit_name ? ` · ${p.unit_name}` : ""}
                        {p.status === "confirmed" && " · ainda não atendido"}
                        {p.payment_status === "informed" && " · cliente informou que pagou"}</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-display text-lg text-brand">{BRL(p.amount)}</span>
                      <button onClick={() => setReceiving(p)} className="btn-ghost-gold px-3 py-1.5 rounded-full text-xs">Receber</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>

          <Section icon={KeyRound} title="Acesso ao site"
>
            <div className="text-sm text-neutral-400">Login: <span className="text-neutral-200">{u?.email}</span>. Se o cliente esqueceu a senha, ele pode usar "Esqueci minha senha" na tela de entrar, ou você define uma senha provisória aqui.</div>
            <div className="flex flex-wrap gap-2 mt-3">
              <input value={novaSenha} onChange={e => setNovaSenha(e.target.value)} placeholder="Senha provisória (mín. 6) — em branco gera uma"
                autoComplete="new-password" data-testid="cs-temp-pwd" className={inp + " flex-1 min-w-[14rem]"} />
              <button onClick={resetPwd} className="btn-ghost-gold px-4 py-2 rounded-full text-xs" data-testid="cs-reset-pwd">
                {novaSenha.trim() ? "Definir senha" : "Gerar senha"}
              </button>
            </div>
            {tempPwd && (
              <div className="mt-3 border border-brand/40 bg-brand/5 p-4 text-sm space-y-2">
                <div>Senha provisória: <strong className="font-mono text-lg text-brand select-all">{tempPwd.temp_password}</strong></div>
                <div className="text-xs text-neutral-400">No primeiro acesso, o site pede para ele criar uma senha nova.</div>
                {waNumber(tempPwd.phone) && (
                  <a target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-emerald-400 underline text-xs"
                    href={`https://wa.me/${waNumber(tempPwd.phone)}?text=${encodeURIComponent(`Olá, ${firstName(tempPwd.name) || ""}! Seu acesso ao site da ${tenantNow().name} (${siteHost()}):\nE-mail: ${tempPwd.email}\nSenha provisória: ${tempPwd.temp_password}\nNo primeiro acesso você cria sua senha nova.`)}`}>
                    Enviar pelo WhatsApp
                  </a>
                )}
              </div>
            )}
          </Section>

          <Section icon={User} title="Dados pessoais">
            <div className="grid sm:grid-cols-2 gap-3">
              <input value={profile.name} onChange={setP("name")} placeholder="Nome" className={inp} />
              <input value={profile.phone} onChange={setP("phone")} placeholder="Telefone" className={inp} />
              <input type="email" value={profile.email} onChange={setP("email")} placeholder="E-mail (login do site)" className={inp + " sm:col-span-2"} data-testid="cs-email" />
              <div>
                <input value={profile.sem_cpf ? "" : profile.cpf} disabled={profile.sem_cpf} onChange={setP("cpf")} placeholder={profile.sem_cpf ? "Sem CPF" : "CPF"} className={inp} />
                <label className="flex items-center gap-2 mt-1 text-[11px] text-neutral-400">
                  <input type="checkbox" checked={!!profile.sem_cpf} onChange={e => setProfile({ ...profile, sem_cpf: e.target.checked, cpf: e.target.checked ? "" : profile.cpf })} />
                  Não possui CPF
                </label>
              </div>
              <input type="date" value={profile.birth_date} onChange={setP("birth_date")} className={inp} />
              <input value={profile.address?.cep || ""} onChange={setA("cep")} placeholder="CEP" className={inp} />
              <input value={profile.address?.street} onChange={setA("street")} placeholder="Rua" className={inp} />
              <input value={profile.address?.number} onChange={setA("number")} placeholder="Número" className={inp} />
              <input value={profile.address?.complement || ""} onChange={setA("complement")} placeholder="Complemento" className={inp} />
              <input value={profile.address?.district} onChange={setA("district")} placeholder="Bairro" className={inp} />
              <div className="grid grid-cols-3 gap-3">
                <input value={profile.address?.city} onChange={setA("city")} placeholder="Cidade" className={inp + " col-span-2"} />
                <input value={profile.address?.state} onChange={setA("state")} placeholder="UF" className={inp} />
              </div>
            </div>
            <button onClick={saveProfile} disabled={busy === "profile"} className="btn-ghost-gold mt-4 px-4 py-2 rounded-full text-sm inline-flex items-center gap-2">
              <Save size={13} /> Salvar dados
            </button>
          </Section>
        </>)}
      </div>
      {receiving && (
        <PayChoiceModal title="Receber pagamento" subtitle={`${u?.name || ""} · ${receiving.description}`}
          amount={receiving.amount} allowLater={false}
          txid={`${receiving.kind === "queue" ? "FL" : "AG"}${receiving.id.replace(/-/g, "").slice(0, 10)}`}
          onClose={() => setReceiving(null)} onConfirm={receive} />
      )}
    </div>
  );
}
