import React, { useEffect, useState } from "react";
import { dBR } from "../lib/dates";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Calculator, CheckCircle2, AlertTriangle, ArrowDownCircle, ArrowUpCircle, Receipt, RefreshCw } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { scopeUnits } from "../lib/units";

const BRL = (v) => `R$ ${Number(v || 0).toFixed(2)}`;

export default function CashClosing() {
  const { user } = useAuth();
  const [units, setUnits] = useState([]);
  const [unitId, setUnitId] = useState("");
  const [date, setDate] = useState(new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10));
  const [day, setDay] = useState(null);
  const [form, setForm] = useState({ counted_pix: "", counted_cash: "", counted_card: "", notes: "" });
  const [recent, setRecent] = useState([]);

  const loadRecent = async () => {
    const { data } = await api.get("/cash-closing", { params: { month: date.slice(0, 7) } });
    setRecent(data);
  };

  useEffect(() => {
    (async () => {
      const { data: all } = await api.get("/units");
      const data = scopeUnits(all, user);
      setUnits(data);
      if (data[0]) setUnitId(data[0].id);
    })();
  }, []);

  const [tick, setTick] = useState(0);
  // Atualiza sozinho a cada minuto (os lançamentos vão aparecendo ao longo do dia)
  useEffect(() => { const t = setInterval(() => setTick(x => x + 1), 60000); return () => clearInterval(t); }, []);
  const refreshDay = async () => {
    try { const { data } = await api.get("/cash-closing/day", { params: { date, unit_id: unitId } }); setDay(data); } catch { /* ignore */ }
  };
  useEffect(() => { if (unitId && date && tick) refreshDay(); /* eslint-disable-next-line */ }, [tick]);

  useEffect(() => {
    if (!unitId || !date) return;
    (async () => {
      try {
        const { data } = await api.get("/cash-closing/day", { params: { date, unit_id: unitId } });
        setDay(data);
        if (data.existing) {
          setForm({
            counted_pix: data.existing.counted_pix, counted_cash: data.existing.counted_cash,
            counted_card: data.existing.counted_card, notes: data.existing.notes || "",
          });
        } else {
          setForm({ counted_pix: "", counted_cash: "", counted_card: "", notes: "" });
        }
      } catch (err) { /* ignore */ }
    })();
    loadRecent();
    // eslint-disable-next-line
  }, [unitId, date]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const totalCounted = (Number(form.counted_pix) || 0) + (Number(form.counted_cash) || 0) + (Number(form.counted_card) || 0);
  const diff = totalCounted - (day?.registered_income || 0);

  const save = async () => {
    try {
      await api.post("/cash-closing", {
        date, unit_id: unitId,
        counted_pix: Number(form.counted_pix) || 0,
        counted_cash: Number(form.counted_cash) || 0,
        counted_card: Number(form.counted_card) || 0,
        notes: form.notes || null,
      });
      toast.success("Fechamento salvo");
      loadRecent();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };

  return (
    <div data-testid="admin-closing" className="space-y-6">
      <div className="flex items-center gap-3 flex-wrap">
        <select data-testid="closing-unit" value={unitId} onChange={e => setUnitId(e.target.value)} className="input-dark px-3 py-2 rounded text-sm">
          {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <input type="date" data-testid="closing-date" value={date} onChange={e => setDate(e.target.value)} className="input-dark px-3 py-2 rounded text-sm"/>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="border border-white/5 bg-[#1D1F23] p-6 space-y-4">
          <div className="flex items-center gap-2 text-brand"><Calculator size={14}/><span className="label-eyebrow">Contagem do dia</span></div>
          <Row label="PIX" testid="counted-pix" value={form.counted_pix} onChange={set("counted_pix")}/>
          <Row label="Dinheiro" testid="counted-cash" value={form.counted_cash} onChange={set("counted_cash")}/>
          <Row label="Cartão (créd.+déb.)" testid="counted-card" value={form.counted_card} onChange={set("counted_card")}/>
          <textarea data-testid="closing-notes" placeholder="Observações (opcional)" rows={2} value={form.notes} onChange={set("notes")} className="input-dark w-full px-3 py-2 rounded text-sm"/>
          <div className="border-t border-white/5 pt-4 flex items-center justify-between">
            <span className="label-eyebrow">Total contado</span>
            <span className="font-display text-2xl text-brand" data-testid="counted-total">{BRL(totalCounted)}</span>
          </div>
          <button data-testid="closing-save" onClick={save} className="btn-gold w-full py-2 rounded text-sm">
            {day?.existing ? "Atualizar fechamento" : "Salvar fechamento"}
          </button>
        </div>

        <div className="border border-white/5 bg-[#1D1F23] p-6 space-y-3">
          <div className="flex items-center gap-2 text-brand"><span className="label-eyebrow">Registrado no sistema</span></div>
          {day ? (<>
            <div className="text-xs text-neutral-500">Dia {dBR(day.date)} · {day.unit_name}</div>
            <SysRow label="PIX" value={day.registered_by_method.pix}/>
            <SysRow label="Dinheiro" value={day.registered_by_method.dinheiro}/>
            <SysRow label="Crédito" value={day.registered_by_method.credito}/>
            <SysRow label="Débito" value={day.registered_by_method.debito}/>
            {day.registered_by_method.cartao > 0 && <SysRow label="Cartão (antigo)" value={day.registered_by_method.cartao}/>}
            {day.registered_by_method.outros > 0 && <SysRow label="Sem forma" value={day.registered_by_method.outros}/>}
            <div className="border-t border-white/5 pt-4 flex items-center justify-between">
              <span className="label-eyebrow">Total registrado</span>
              <span className="font-display text-2xl text-emerald-400">{BRL(day.registered_income)}</span>
            </div>
            <div className={`border p-4 mt-4 flex items-center gap-3
              ${Math.abs(diff) < 0.01 ? "border-emerald-500/40 bg-emerald-500/5 text-emerald-400"
                : "border-amber-500/40 bg-amber-500/5 text-amber-400"}`} data-testid="closing-diff-row">
              {Math.abs(diff) < 0.01 ? <CheckCircle2 size={18}/> : <AlertTriangle size={18}/>}
              <div className="flex-1">
                <div className="label-eyebrow">Diferença</div>
                <div className="font-display text-2xl" data-testid="closing-diff">{BRL(diff)}</div>
              </div>
              <div className="text-xs">{Math.abs(diff) < 0.01 ? "Caixa bateu!" : (diff > 0 ? "Sobra" : "Falta")}</div>
            </div>
          </>) : <div className="text-sm text-neutral-500">Selecione unidade e data.</div>}
        </div>
      </div>

      {day && <DayEntries day={day} units={units} onRefresh={refreshDay} />}

      <div>
        <div className="label-eyebrow mb-3">Fechamentos recentes</div>
        <div className="overflow-x-auto border border-white/5">
          <table className="w-full text-sm">
            <thead className="bg-[#1D1F23] text-xs text-neutral-400">
              <tr>
                <th className="text-left px-4 py-3">Data</th>
                <th className="text-left px-4 py-3">Unidade</th>
                <th className="text-right px-4 py-3">Registrado</th>
                <th className="text-right px-4 py-3">Contado</th>
                <th className="text-right px-4 py-3">Diferença</th>
                <th className="text-left px-4 py-3">Por</th>
              </tr>
            </thead>
            <tbody>
              {recent.map(c => (
                <tr key={c.id} className="border-t border-white/5">
                  <td className="px-4 py-3 whitespace-nowrap">{dBR(c.date)}</td>
                  <td className="px-4 py-3">{c.unit_name}</td>
                  <td className="px-4 py-3 text-right text-emerald-400">{BRL(c.registered_total)}</td>
                  <td className="px-4 py-3 text-right text-brand">{BRL(c.counted_total)}</td>
                  <td className={`px-4 py-3 text-right ${Math.abs(c.diff) < 0.01 ? "text-emerald-400" : "text-amber-400"}`}>{BRL(c.diff)}</td>
                  <td className="px-4 py-3 text-neutral-500">{c.closed_by}</td>
                </tr>
              ))}
              {recent.length === 0 && <tr><td colSpan={6} className="text-center text-neutral-500 py-6">Nenhum fechamento este mês.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, onChange, testid }) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="label-eyebrow w-24">{label}</span>
      <input type="number" step="0.01" min="0" data-testid={testid} value={value} onChange={onChange}
        className="input-dark flex-1 px-3 py-2 rounded text-right text-lg"/>
    </label>
  );
}

function SysRow({ label, value }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-neutral-400">{label}</span>
      <span className="font-display text-lg">{BRL(value)}</span>
    </div>
  );
}

const PAY = { pix: "PIX", dinheiro: "Dinheiro", credito: "Crédito", debito: "Débito", cartao: "Cartão" };
const hora = (iso) => { try { return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
const STATUS_CMD = { open: ["Em atendimento", "text-sky-300"], awaiting_payment: ["Aguardando pagamento", "text-amber-300"], paid: ["Recebida", "text-emerald-400"] };

// Tudo o que entrou (e saiu) no dia, na ordem em que aconteceu
function DayEntries({ day, units, onRefresh }) {
  const lanc = day.lancamentos || [];
  const atend = day.atendimentos || [];
  const saidas = lanc.filter(l => l.kind !== "income");
  const assign = async (fid, unit_id) => {
    if (!unit_id) return;
    try { await api.post(`/finance/${fid}/unit`, { unit_id }); toast.success("Lançamento colocado na unidade"); onRefresh(); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  return (
    <div className="space-y-6" data-testid="closing-entries">
      <div className="border border-white/5 bg-[#1D1F23]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/5">
          <div className="label-eyebrow text-brand">Lançamentos do dia · {lanc.length}</div>
          <button onClick={onRefresh} className="text-xs text-neutral-400 hover:text-white inline-flex items-center gap-1"><RefreshCw size={12} /> Atualizar</button>
        </div>
        {lanc.length === 0 ? <div className="px-5 py-6 text-sm text-neutral-500">Nenhum valor lançado neste dia ainda.</div> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="text-xs text-neutral-500"><tr>
              <th className="text-left px-5 py-2">Hora</th><th className="text-left px-3 py-2">Tipo</th><th className="text-left px-3 py-2">Descrição</th>
              <th className="text-left px-3 py-2">Forma</th><th className="text-right px-5 py-2">Valor</th></tr></thead>
            <tbody>{lanc.map(l => (
              <tr key={l.id} className="border-t border-white/5">
                <td className="px-5 py-2 text-neutral-400 whitespace-nowrap">{hora(l.created_at)}</td>
                <td className="px-3 py-2 whitespace-nowrap">{l.kind === "income"
                  ? <span className="text-emerald-400 inline-flex items-center gap-1"><ArrowDownCircle size={13} /> {l.category}</span>
                  : <span className="text-red-400 inline-flex items-center gap-1"><ArrowUpCircle size={13} /> {l.category}</span>}</td>
                <td className="px-3 py-2 text-neutral-300">{l.description}</td>
                <td className="px-3 py-2 text-neutral-400">{PAY[l.method] || l.method || "-"}</td>
                <td className={`px-5 py-2 text-right whitespace-nowrap ${l.kind === "income" ? "text-emerald-400" : "text-red-400"}`}>{l.kind === "income" ? "" : "- "}{BRL(l.amount)}</td>
              </tr>))}
            </tbody>
          </table></div>
        )}
        {saidas.length > 0 && <div className="px-5 py-3 border-t border-white/5 text-xs text-neutral-400">Saídas do dia (vales, despesas): <span className="text-red-400">{BRL(day.registered_expense)}</span> · não entram na conta do caixa acima.</div>}
      </div>

      <div className="border border-white/5 bg-[#1D1F23]">
        <div className="px-5 py-4 border-b border-white/5 label-eyebrow text-brand flex items-center gap-2"><Receipt size={13} /> Atendimentos do dia · {atend.length}</div>
        {atend.length === 0 ? <div className="px-5 py-6 text-sm text-neutral-500">Nenhum atendimento nesta unidade neste dia.</div> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="text-xs text-neutral-500"><tr>
              <th className="text-left px-5 py-2">Hora</th><th className="text-left px-3 py-2">Comanda</th><th className="text-left px-3 py-2">Cliente · Barbeiro</th>
              <th className="text-left px-3 py-2">Serviços / produtos</th><th className="text-left px-3 py-2">Situação</th><th className="text-right px-5 py-2">Valor</th></tr></thead>
            <tbody>{atend.map(c => { const [st, cls] = STATUS_CMD[c.status] || [c.status, ""]; return (
              <tr key={c.id} className="border-t border-white/5">
                <td className="px-5 py-2 text-neutral-400 whitespace-nowrap">{hora(c.created_at)}</td>
                <td className="px-3 py-2 whitespace-nowrap">#{c.number}</td>
                <td className="px-3 py-2">{c.user_name} <span className="text-neutral-500">· {c.barber_name}</span></td>
                <td className="px-3 py-2 text-neutral-400">{c.items}</td>
                <td className={`px-3 py-2 whitespace-nowrap ${cls}`}>{st}{c.status === "paid" && c.method ? ` · ${PAY[c.method] || c.method}` : ""}</td>
                <td className="px-5 py-2 text-right whitespace-nowrap">{Number(c.total) > 0 ? BRL(c.total) : <span className="text-emerald-400 text-xs">Plano (sem custo)</span>}</td>
              </tr>); })}
            </tbody>
          </table></div>
        )}
      </div>

      {(day.sem_unidade || []).length > 0 && (
        <div className="border border-amber-500/30 bg-amber-500/5">
          <div className="px-5 py-4 border-b border-amber-500/20 text-sm text-amber-200">
            Valores deste dia que ficaram <strong>sem unidade</strong> (ex.: plano pago no painel ou pelo site). Escolha a unidade para que entrem no caixa dela.
          </div>
          {(day.sem_unidade).map(l => (
            <div key={l.id} className="flex flex-wrap items-center gap-3 px-5 py-2 border-t border-white/5 text-sm">
              <span className="text-neutral-400 w-12">{hora(l.created_at)}</span>
              <span className="flex-1 text-neutral-200">{l.category} · {l.description}</span>
              <span className="text-neutral-400">{PAY[l.method] || l.method || "-"}</span>
              <span className="text-emerald-400 w-24 text-right">{BRL(l.amount)}</span>
              <select defaultValue="" onChange={e => assign(l.id, e.target.value)} className="input-dark px-2 py-1 rounded text-xs">
                <option value="">Colocar na unidade…</option>
                {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
