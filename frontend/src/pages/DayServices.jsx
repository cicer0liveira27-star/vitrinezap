import React, { useEffect, useMemo, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { METHOD_LABEL, todayISO } from "../lib/dates";
import { lockedUnit, scopeUnits } from "../lib/units";

// Atendimentos do dia: tudo o que passou (ou vai passar) pela barbearia na data — fila e agendamento.
const BRL = (v) => `R$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;
const PAY = { ...METHOD_LABEL, pix: "Pix", credito: "Crédito", debito: "Débito", dinheiro: "Dinheiro", plano: "Plano" };
const SIT = {
  agendado: ["Agendado", "text-sky-300 border-sky-500/40"],
  fila: ["Na fila", "text-amber-300 border-amber-500/40"],
  open: ["Em atendimento", "text-brand border-brand/50"],
  awaiting_payment: ["Aguardando pagamento", "text-orange-300 border-orange-500/40"],
  paid: ["Pago", "text-emerald-400 border-emerald-500/40"],
  cancelled: ["Cancelada", "text-neutral-500 border-white/10"],
  saiu: ["Saiu da fila", "text-red-300 border-red-500/40"],
  sem_comanda: ["Concluído sem comanda", "text-fuchsia-300 border-fuchsia-500/40"],
};
const hm = (iso) => { if (!iso) return ""; const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };

export default function DayServices() {
  const { user } = useAuth();
  const [date, setDate] = useState(todayISO());
  const [units, setUnits] = useState([]);
  const [unit, setUnit] = useState(lockedUnit(user) || "");
  const [barber, setBarber] = useState("");
  const [sit, setSit] = useState("");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => { api.get("/units").then(r => setUnits(scopeUnits(r.data, user))).catch(() => {}); }, [user]);

  const load = async () => {
    setLoading(true);
    try {
      const p = { date, ...(unit ? { unit_id: unit } : {}) };
      const hoje = date === todayISO();
      const [c, a, q] = await Promise.all([
        api.get("/comandas", { params: p }),
        api.get("/appointments", { params: p }),
        api.get("/queue/dia", { params: p }),
      ]);
      const out = c.data.map(x => ({
        id: x.id, hora: hm(x.created_at), cliente: x.user_name, barbeiro: x.barber_name || "-", barber_id: x.barber_id,
        origem: x.source === "appointment" ? "Agendamento" : x.source === "queue" ? "Fila" : (x.kind_label || "Avulsa"),
        numero: x.number, senha: x.senha,
        servicos: (x.items || []).filter(i => i.kind === "service").map(i => i.name + (i.included ? " (plano)" : "")).join(" + ") || "-",
        produtos: (x.items || []).filter(i => i.kind === "product").map(i => `${i.qty || 1}x ${i.name}`).join(", "),
        valor: x.total, sit: x.status,
        pagamento: x.status === "paid"
          ? ((x.payments || []).length > 1 ? x.payments.map(pp => `${PAY[pp.method] || pp.method} ${BRL(pp.amount)}`).join(" + ") : (PAY[x.payment_method] || x.payment_method || "-"))
          : (x.prepaid ? `Pago antes (${PAY[x.prepaid_method] || x.prepaid_method || "-"})` : "-"),
      }));
      const comComanda = new Set(c.data.map(x => x.ref_id));
      a.data.filter(x => x.status === "confirmed" && !x.comanda_id && !x.queue_id && !x.checked_in_at && !comComanda.has(x.id)).forEach(x => out.push({
        id: "a" + x.id, hora: x.time || "", cliente: x.user_name, barbeiro: x.barber_name || "A definir", barber_id: x.barber_id,
        origem: "Agendamento", servicos: x.service_name || (x.items || []).map(i => i.name).join(" + ") || "-", produtos: "",
        valor: x.service_price, sit: "agendado", pagamento: x.payment_status === "paid" ? "Pago antes" : "-",
      }));
      const comandaIds = new Set(c.data.map(x => x.id));
      q.data.filter(x => !(x.comanda_id && comandaIds.has(x.comanda_id)) && !comComanda.has(x.appointment_id) && !comComanda.has(x.id))
        .forEach(x => {
          const st = x.status === "waiting" ? "fila" : x.status === "left" ? "saiu" : (x.status === "done" || x.status === "closed") ? "sem_comanda" : null;
          if (!st) return;
          out.push({
            id: "q" + x.id, hora: hm(x.joined_at), cliente: x.user_name, barbeiro: x.barber_name || "A definir", barber_id: x.barber_id,
            origem: x.appointment_id ? "Agendamento" : "Fila", senha: x.senha || null,
            servicos: x.service_name || "-", produtos: "", sit: st, pagamento: "-",
            valor: (x.items || []).length ? x.items.reduce((t, i) => t + Number(i.price || 0), 0) : null,
          });
        });
      out.sort((x, y) => (x.hora || "99").localeCompare(y.hora || "99"));
      setRows(out);
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [date, unit]);
  useEffect(() => {
    if (date !== todayISO()) return;
    const t = setInterval(load, 60000); return () => clearInterval(t);
    // eslint-disable-next-line
  }, [date, unit]);

  const barbeiros = useMemo(() => [...new Map(rows.filter(r => r.barber_id).map(r => [r.barber_id, r.barbeiro])).entries()], [rows]);
  const shown = rows.filter(r => (!barber || r.barber_id === barber) && (!sit || r.sit === sit));
  const ativos = shown.filter(r => r.sit !== "cancelled" && r.sit !== "saiu");
  const recebido = shown.filter(r => r.sit === "paid").reduce((t, r) => t + Number(r.valor || 0), 0);
  const aReceber = shown.filter(r => r.sit === "awaiting_payment" || r.sit === "open").reduce((t, r) => t + Number(r.valor || 0), 0);

  return (
    <div data-testid="day-services" className="space-y-6">
      <div className="flex flex-wrap gap-3 items-end">
        <label className="text-xs text-neutral-400">Data
          <input type="date" value={date} onChange={e => setDate(e.target.value)} className="input-dark block px-3 py-2 rounded mt-1 text-sm" />
        </label>
        {units.length > 1 && (
          <label className="text-xs text-neutral-400">Unidade
            <select value={unit} onChange={e => setUnit(e.target.value)} className="input-dark block px-3 py-2 rounded mt-1 text-sm">
              <option value="">Todas</option>
              {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
        )}
        <label className="text-xs text-neutral-400">Barbeiro
          <select value={barber} onChange={e => setBarber(e.target.value)} className="input-dark block px-3 py-2 rounded mt-1 text-sm">
            <option value="">Todos</option>
            {barbeiros.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </select>
        </label>
        <label className="text-xs text-neutral-400">Situação
          <select value={sit} onChange={e => setSit(e.target.value)} className="input-dark block px-3 py-2 rounded mt-1 text-sm">
            <option value="">Todas</option>
            {Object.entries(SIT).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <button onClick={load} className="btn-ghost-gold px-4 py-2 rounded-full text-sm inline-flex items-center gap-2">
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Atualizar
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Stat label="Atendimentos" value={ativos.filter(r => ["open", "awaiting_payment", "paid"].includes(r.sit)).length} />
        <Stat label="Ainda por atender" value={ativos.filter(r => r.sit === "agendado" || r.sit === "fila").length} tone="text-sky-300" />
        <Stat label="Recebido" value={BRL(recebido)} tone="text-emerald-400" />
        <Stat label="A receber" value={BRL(aReceber)} tone="text-orange-300" />
      </div>

      <div className="overflow-x-auto border border-white/5">
        <table className="w-full text-sm">
          <thead className="bg-[#1D1F23] text-xs text-neutral-400">
            <tr>
              <th className="text-left px-3 py-3">Hora</th>
              <th className="text-left px-3 py-3">Cliente</th>
              <th className="text-left px-3 py-3">Barbeiro</th>
              <th className="text-left px-3 py-3">Serviços / produtos</th>
              <th className="text-right px-3 py-3">Valor</th>
              <th className="text-left px-3 py-3">Pagamento</th>
              <th className="text-left px-3 py-3">Situação</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(r => {
              const [l, tone] = SIT[r.sit] || [r.sit, ""];
              return (
                <tr key={r.id} className={`border-t border-white/5 ${r.sit === "cancelled" ? "opacity-50" : ""}`}>
                  <td className="px-3 py-3 whitespace-nowrap">{r.hora || "-"}</td>
                  <td className="px-3 py-3">
                    <div>{r.cliente || "-"}</div>
                    <div className="text-[11px] text-neutral-500">{r.senha ? <span className="text-brand">senha {r.senha} · </span> : (r.sit !== "agendado" && r.origem === "Agendamento" ? <span className="text-sky-300">sem senha · </span> : "")}{r.origem}{r.numero ? ` · comanda #${r.numero}` : ""}</div>
                  </td>
                  <td className="px-3 py-3">{r.barbeiro}</td>
                  <td className="px-3 py-3">
                    <div>{r.servicos}</div>
                    {r.produtos && <div className="text-[11px] text-neutral-500">{r.produtos}</div>}
                  </td>
                  <td className="px-3 py-3 text-right whitespace-nowrap">{r.valor == null ? "-" : BRL(r.valor)}</td>
                  <td className="px-3 py-3 text-neutral-300">{r.pagamento}</td>
                  <td className="px-3 py-3"><span className={`text-xs border px-2 py-1 whitespace-nowrap ${tone}`}>{l}</span></td>
                </tr>
              );
            })}
            {shown.length === 0 && <tr><td colSpan={7} className="text-center py-10 text-neutral-500">{loading ? "Carregando…" : "Nenhum atendimento nesta data."}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({ label, value, tone = "" }) {
  return (
    <div className="border border-white/5 bg-[#1D1F23] p-4">
      <div className="label-eyebrow text-neutral-500">{label}</div>
      <div className={`font-display text-2xl mt-1 ${tone}`}>{value}</div>
    </div>
  );
}
