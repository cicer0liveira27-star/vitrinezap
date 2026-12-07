import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";
import { toast } from "sonner";
import { Receipt, X, Package, Scissors, RefreshCw, Star, Download, Search } from "lucide-react";
import SurveyModal from "../components/SurveyModal";
import ChangeBarber from "../components/ChangeBarber";
import ComandaDiscount from "../components/ComandaDiscount";
import ComandaEditor from "../components/ComandaEditor";
import { useTenant } from "../contexts/TenantContext";
import { BRL } from "../components/PixBox";
import { lockedUnit, scopeUnits } from "../lib/units";
import { dBR, METHOD_LABEL } from "../lib/dates";

const STATUS = {
  open: ["Em atendimento", "border-sky-400/40 text-sky-300"],
  awaiting_payment: ["Aguardando pagamento", "border-amber-500/40 text-amber-300"],
  paid: ["Pago", "border-emerald-500/40 text-emerald-400"],
  cancelled: ["Cancelada", "border-red-500/40 text-red-400"],
};
const FILTERS = [
  { k: "open,awaiting_payment", l: "Em aberto" },
  { k: "awaiting_payment", l: "Aguardando pagamento" }, { k: "open", l: "Em atendimento" },
  { k: "paid", l: "Pagas" }, { k: "", l: "Todas" },
];
const METHODS = [
  { k: "pix", l: "Pix maquininha" }, { k: "credito", l: "Crédito maquininha" },
  { k: "debito", l: "Débito maquininha" }, { k: "dinheiro", l: "Dinheiro" },
];
const PAY_LABEL = { ...METHOD_LABEL, pix: "Pix maquininha", credito: "Crédito maquininha", debito: "Débito maquininha", plano: "Plano" };
export const comandaKind = (c) => c.kind_label || (c.source === "queue" ? "Comanda Fila" : "Comanda Agendamento");
const STATUS_TXT = { open: "Em atendimento", awaiting_payment: "Aguardando pagamento", paid: "Pago", cancelled: "Cancelada" };

function exportCsv(list) {
  const money = (v) => Number(v || 0).toFixed(2).replace(".", ",");
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const head = ["Número", "Tipo", "Data", "Unidade", "Barbeiro", "Cliente", "Telefone", "Serviços", "Sem custo (plano)", "Produtos",
    "Total serviços", "Total produtos", "Total", "Status", "Forma de pagamento", "Recebido em"];
  const rows = list.map(c => {
    const serv = c.items.filter(i => i.kind === "service");
    const prod = c.items.filter(i => i.kind === "product");
    return [c.number, comandaKind(c), dBR(c.date), c.unit_name, c.barber_name, c.user_name, c.user_phone,
      serv.map(i => i.name).join(" + "), serv.filter(i => i.included).map(i => i.name).join(" + "),
      prod.map(i => `${i.qty}x ${i.name}`).join(", "),
      money(c.services_total), money(c.products_total), money(c.total), STATUS_TXT[c.status] || c.status,
      c.status === "paid" ? (c.payment_detail || PAY_LABEL[c.payment_method] || c.payment_method || "") : "",
      c.paid_at ? dBR(c.paid_at.slice(0, 10)) : ""];
  });
  const csv = "\ufeff" + [head, ...rows].map(r => r.map(esc).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = `comandas-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  URL.revokeObjectURL(url);
}
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export default function Comandas() {
  const { user } = useAuth();
  const isBarber = user?.role === "barbeiro";
  const { has } = useTenant();
  const [status, setStatus] = useState("open,awaiting_payment");
  // barbeiro: só em aberto / aguardando / em atendimento, sem valores
  const [date, setDate] = useState(today());
  const [units, setUnits] = useState([]);
  const [unit, setUnit] = useState(lockedUnit(user) || "");
  const [items, setItems] = useState([]);
  const [paying, setPaying] = useState(null);
  const [source, setSource] = useState("");
  const [barberId, setBarberId] = useState("");
  const [barbers, setBarbers] = useState([]);
  const [client, setClient] = useState("");
  const [survey, setSurvey] = useState(null);

  useEffect(() => { if (!isBarber) api.get("/units").then(r => setUnits(scopeUnits(r.data, user))).catch(() => {}); }, [isBarber, user]);
  useEffect(() => {
    if (isBarber) return;
    api.get("/barbers", { params: unit ? { unit_id: unit } : {} }).then(r => setBarbers(r.data)).catch(() => {});
  }, [isBarber, unit]);
  const load = async () => {
    try {
      const params = {}; if (status) params.status = status; if (date) params.date = date; if (unit) params.unit_id = unit;
      if (source) params.source = source; if (barberId) params.barber_id = barberId;
      const { data } = await api.get("/comandas", { params }); setItems(data);
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); /* eslint-disable-next-line */ }, [status, date, unit, source, barberId]);

  const norm = (t) => (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const shown = client.trim() ? items.filter(c => norm(c.user_name).includes(norm(client)) || (c.user_phone || "").replace(/\D/g, "").includes(client.replace(/\D/g, "") || "#")) : items;
  const sum = shown.filter(c => c.status === "awaiting_payment").reduce((t, c) => t + Number(c.due || 0), 0);

  return (
    <div data-testid="comandas" className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        {(isBarber ? FILTERS.filter(f => ["open,awaiting_payment", "awaiting_payment", "open"].includes(f.k)) : FILTERS).map(f => (
          <button key={f.k} onClick={() => setStatus(f.k)}
            className={`px-4 py-2 text-xs border ${status === f.k ? "border-brand text-brand" : "border-white/10 text-neutral-400"}`}>{f.l}</button>
        ))}
        <input type="date" value={date} onChange={e => setDate(e.target.value)} className="input-dark px-3 py-2 rounded text-xs" />
        <button onClick={() => setDate(date ? "" : today())} className="px-3 py-2 text-xs border border-white/10 text-neutral-400">{date ? "Todas as datas" : "Hoje"}</button>
        <select value={source} onChange={e => setSource(e.target.value)} data-testid="cmd-source" className="input-dark px-3 py-2 rounded text-xs">
          <option value="">Fila e Agendamento</option>
          <option value="queue">Comanda Fila</option>
          <option value="appointment">Comanda Agendamento</option>
        </select>
        {!isBarber && (
          <select value={barberId} onChange={e => setBarberId(e.target.value)} data-testid="cmd-barber" className="input-dark px-3 py-2 rounded text-xs">
            <option value="">Todos os barbeiros</option>
            {barbers.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
        <label className="relative">
          <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-neutral-500" />
          <input value={client} onChange={e => setClient(e.target.value)} placeholder="Cliente" data-testid="cmd-client" className="input-dark pl-7 pr-3 py-2 rounded text-xs w-36" />
        </label>
        {!isBarber && !lockedUnit(user) && (
          <select value={unit} onChange={e => setUnit(e.target.value)} className="input-dark px-3 py-2 rounded text-xs">
            <option value="">Todas unidades</option>
            {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        )}
        <button onClick={load} className="ml-auto text-xs text-neutral-400 hover:text-white inline-flex items-center gap-1"><RefreshCw size={12} /> Atualizar</button>
        {!isBarber && (
          <button onClick={() => shown.length ? exportCsv(shown) : toast.error("Nenhuma comanda para exportar")} data-testid="cmd-csv"
            className="btn-ghost-gold px-4 py-2 rounded-full text-xs inline-flex items-center gap-2"><Download size={13} /> Exportar CSV</button>
        )}
      </div>
      {!isBarber && sum > 0 && <div className="text-sm text-amber-300">A receber nesta lista: <strong>{BRL(sum)}</strong></div>}

      {shown.length === 0 && <div className="text-sm text-neutral-500 border border-dashed border-white/10 p-8 text-center">Nenhuma comanda.</div>}
      <div className="grid lg:grid-cols-2 gap-4">
        {shown.map(c => {
          const [label, cls] = STATUS[c.status] || [c.status, "border-white/10"];
          return (
            <div key={c.id} className="border border-white/5 bg-[#1D1F23] p-5 space-y-3" data-testid={`comanda-${c.id}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-neutral-400"><Receipt size={13} />
                    <span className={`  text-xs px-1.5 py-0.5 border ${c.source === "queue" ? "border-sky-400/40 text-sky-300" : "border-violet-400/40 text-violet-300"}`}>{comandaKind(c)}</span>
                    #{c.number} · {c.unit_name}{c.date ? ` · ${dBR(c.date)}` : ""}</div>
                  <div className="font-display text-2xl">{c.user_name}</div>
                  <div className="text-xs text-neutral-500">Barbeiro: {c.barber_name}{c.user_phone ? ` · ${c.user_phone}` : ""}</div>
                  {c.status !== "cancelled" && (!isBarber || c.status === "open") && (
                    <ChangeBarber kind="comanda" id={c.id} unitId={c.unit_id} current={c.barber_id} onDone={load} className="mt-1" />
                  )}
                </div>
                <span className={`text-xs px-2 py-1 border ${cls}`}>{label}</span>
              </div>
              <div className="space-y-1 text-sm">
                {c.items.map(i => (
                  <div key={i.id} className="flex justify-between gap-3">
                    <span className="flex items-center gap-2">{i.kind === "product" ? <Package size={12} className="text-neutral-500" /> : <Scissors size={12} className="text-neutral-500" />}
                      {i.qty > 1 ? `${i.qty}x ` : ""}{i.name}{i.discount_pct > 0 && <span className="text-[10px] text-emerald-400">-{i.discount_pct}% plano</span>}</span>
                    {!isBarber && <span>{i.included ? <span className="text-emerald-400 text-xs">Sem custo (plano)</span> : BRL(i.price * (i.qty || 1))}</span>}
                  </div>
                ))}
              </div>
              {!isBarber && <div className="border-t border-white/5 pt-2 text-sm space-y-0.5">
                {c.discount > 0 && <div className="flex justify-between text-xs text-neutral-400"><span>Subtotal</span><span>{BRL(c.subtotal)}</span></div>}
                {c.discount > 0 && <div className="flex justify-between text-xs text-rose-300"><span>Desconto{c.discount_reason ? ` (${c.discount_reason})` : ""}</span><span>- {BRL(c.discount)}</span></div>}
                <div className="flex justify-between font-display text-lg"><span>Total</span><span className="text-brand">{BRL(c.total)}</span></div>
                {c.prepaid > 0 && <div className="flex justify-between text-xs text-emerald-400"><span>Pago antes (online)</span><span>- {BRL(c.prepaid)}</span></div>}
                {c.status === "awaiting_payment" && <div className="flex justify-between text-amber-300"><span>A receber</span><strong>{BRL(c.due)}</strong></div>}
                {c.status === "paid" && <div className="text-xs text-neutral-400">Recebido: {c.payment_detail || PAY_LABEL[c.payment_method] || c.payment_method}{c.paid_at ? ` · ${dBR(c.paid_at.slice(0, 10))}` : ""}</div>}
                {c.client_informed_pix && c.status === "awaiting_payment" && <div className="text-xs text-amber-300">O cliente informou PIX ao agendar: confira no extrato.</div>}
              </div>}
              {c.status === "open" && <div className="text-xs text-sky-300">O barbeiro ainda está atendendo. A cobrança libera quando ele finalizar.</div>}
              {!isBarber && c.status === "open" && (
                <button data-testid={`finish-${c.id}`} onClick={async () => {
                  if (!window.confirm(`Finalizar o atendimento de ${c.user_name}? A comanda vai para o recebimento.`)) return;
                  try {
                    const { data } = await api.post(`/comandas/${c.id}/finish`);
                    toast.success(data.status === "paid" ? "Atendimento finalizado (coberto pelo plano)" : "Atendimento finalizado: pronto para receber");
                    load();
                    if (data.status === "awaiting_payment") setPaying(data);
                  } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
                }} className="w-full py-2.5 rounded-full text-xs border border-sky-400/40 text-sky-300 hover:bg-sky-400/10">
                  Finalizar atendimento
                </button>
              )}
              {!isBarber && (c.status === "awaiting_payment" || c.status === "open") && <ComandaEditor comanda={c} onDone={load} />}
              {!isBarber && has("descontos") && (c.status === "awaiting_payment" || c.status === "open") && <ComandaDiscount comanda={c} onDone={load} />}
              {!isBarber && c.status === "awaiting_payment" && (
                <button onClick={() => setPaying(c)} data-testid={`receive-${c.id}`} className="btn-gold w-full py-3 rounded-full text-sm">Receber {BRL(c.due)}</button>
              )}
              {!isBarber && c.status === "paid" && c.source === "appointment" && c.payment_method === "plano" && Number(c.total || 0) <= 0
                && !(c.items || []).some(i => i.kind === "product") && !Number(c.prepaid || 0) && <ComandaEditor comanda={c} onDone={load} />}
              {!isBarber && c.status === "paid" && (
                <button onClick={() => setSurvey(c.id)} data-testid={`survey-${c.id}`} className="text-xs text-brand hover:text-brandlight inline-flex items-center gap-1"><Star size={12} /> Pesquisa de satisfação</button>
              )}
            </div>
          );
        })}
      </div>

      {paying && <ReceiveModal c={paying} onClose={() => { setPaying(null); load(); }} onPaid={() => { setSurvey(paying.id); setPaying(null); load(); }} />}
      {survey && <SurveyModal source="comanda" refId={survey} onClose={() => setSurvey(null)} />}
    </div>
  );
}

export function ReceiveModal({ c, onClose, onPaid }) {
  const [method, setMethod] = useState("pix");
  const [split, setSplit] = useState(false);
  const [vals, setVals] = useState({});
  const [busy, setBusy] = useState(false);
  const num = (v) => Number(String(v || "").replace(",", ".")) || 0;
  const soma = Math.round(METHODS.reduce((t, m) => t + num(vals[m.k]), 0) * 100) / 100;
  const falta = Math.round((Number(c.due || 0) - soma) * 100) / 100;
  const receive = async () => {
    let body, msg;
    if (split) {
      const payments = METHODS.filter(m => num(vals[m.k]) > 0).map(m => ({ method: m.k, amount: num(vals[m.k]) }));
      if (payments.length < 2) { toast.error("Informe o valor em pelo menos duas formas de pagamento"); return; }
      if (Math.abs(falta) > 0.009) { toast.error(`A soma precisa dar ${BRL(c.due)} (${falta > 0 ? "faltam" : "sobram"} ${BRL(Math.abs(falta))})`); return; }
      body = { payments };
      msg = payments.map(p => `${BRL(p.amount)} em ${METHODS.find(m => m.k === p.method).l}`).join(" + ");
    } else {
      body = { method };
      msg = `${BRL(c.due)} em ${METHODS.find(m => m.k === method).l}`;
    }
    if (!window.confirm(`Confirmar recebimento de ${msg}?`)) return;
    setBusy(true);
    try { await api.post(`/comandas/${c.id}/pay`, body); toast.success("Recebido. Valor lançado no caixa."); onPaid(); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(false); }
  };
  const tab = (on) => `flex-1 py-2 rounded-full text-xs border ${on ? "border-brand text-brand" : "border-white/10 text-neutral-400"}`;
  return (
    <div className="fixed inset-0 z-[70] bg-black/75 flex items-start justify-center p-4 overflow-y-auto" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} className="w-full max-w-lg border border-white/10 bg-[#141518] p-6 space-y-5 my-8">
        <div className="flex items-start justify-between">
          <div>
            <div className="font-display text-2xl">Receber {comandaKind(c)} #{c.number}</div>
            <div className="text-sm text-neutral-400">{c.user_name} · {c.barber_name}</div>
          </div>
          <button onClick={onClose} className="text-neutral-400 hover:text-white"><X /></button>
        </div>
        <div className="flex justify-between items-baseline border-y border-white/5 py-3">
          <span className="text-sm text-neutral-400">Valor a receber</span>
          <span className="font-display text-3xl text-brand">{BRL(c.due)}</span>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setSplit(false)} className={tab(!split)} data-testid="pay-single">Uma forma</button>
          <button onClick={() => setSplit(true)} className={tab(split)} data-testid="pay-split">Duas formas</button>
        </div>
        {!split && (
          <div className="grid grid-cols-2 gap-2">
            {METHODS.map(m => (
              <button key={m.k} onClick={() => setMethod(m.k)} data-testid={`pay-${m.k}`}
                className={`py-3 rounded border text-sm ${method === m.k ? "border-brand text-brand bg-brand/10" : "border-white/10 text-neutral-300"}`}>{m.l}</button>
            ))}
          </div>
        )}
        {split && (
          <div className="space-y-2">
            <div className="text-xs text-neutral-400">Digite quanto o cliente pagou em cada forma (preencha pelo menos duas).</div>
            {METHODS.map(m => (
              <label key={m.k} className="flex items-center justify-between gap-3 text-sm">
                <span className="text-neutral-300">{m.l}</span>
                <input value={vals[m.k] || ""} onChange={e => setVals(v => ({ ...v, [m.k]: e.target.value }))} inputMode="decimal"
                  placeholder="0,00" data-testid={`split-${m.k}`} className="input-dark w-32 px-3 py-2 rounded text-right" />
              </label>
            ))}
            <div className={`flex justify-between text-sm pt-1 ${Math.abs(falta) <= 0.009 ? "text-emerald-400" : "text-amber-300"}`}>
              <span>{Math.abs(falta) <= 0.009 ? "Valores conferem" : falta > 0 ? "Falta" : "Sobra"}</span>
              <strong>{Math.abs(falta) <= 0.009 ? BRL(soma) : BRL(Math.abs(falta))}</strong>
            </div>
          </div>
        )}
        <button disabled={busy} onClick={receive} data-testid="mark-received" className="btn-gold w-full py-4 rounded-full text-sm disabled:opacity-50">
          {busy ? "Registrando…" : "Marcar como recebido"}
        </button>
      </div>
    </div>
  );
}
