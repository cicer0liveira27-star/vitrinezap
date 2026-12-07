import React, { useEffect, useState } from "react";
import { dBR, METHOD_LABEL } from "../lib/dates";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Plus, Trash2, TrendingUp, TrendingDown, HandCoins } from "lucide-react";

const VALE = "Vale / Adiantamento";
import { useAuth } from "../contexts/AuthContext";
import { lockedUnit, scopeUnits } from "../lib/units";

const BRL = (v) => `R$ ${Number(v || 0).toFixed(2)}`;

export default function Finance() {
  const { user } = useAuth();
  const lock = lockedUnit(user);
  const [items, setItems] = useState([]);
  const [units, setUnits] = useState([]);
  const [cats, setCats] = useState({ income: [], expense: [] });
  const [kindFilter, setKindFilter] = useState("all");
  const [unitFilter, setUnitFilter] = useState(lock || "");
  const [form, setForm] = useState({ kind: "income", category: "", description: "", amount: "", unit_id: lock || "", date: "", time: "", method: "", barber_id: "" });
  const [barbers, setBarbers] = useState([]);
  const isVale = form.kind === "expense" && form.category === VALE;

  const load = async () => {
    const params = {};
    if (kindFilter !== "all") params.kind = kindFilter;
    if (unitFilter) params.unit_id = unitFilter;
    const { data } = await api.get("/finance", { params });
    setItems(data);
  };

  useEffect(() => {
    (async () => {
      const [u, c] = await Promise.all([api.get("/units"), api.get("/finance/categories")]);
      setUnits(scopeUnits(u.data, user)); setCats(c.data);
    })();
    api.get("/barbers", { params: lock ? { unit_id: lock } : {} }).then(r => setBarbers(r.data)).catch(() => {});
    // eslint-disable-next-line
  }, []);

  useEffect(() => { load(); }, [kindFilter, unitFilter]);

  const setK = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const add = async (e) => {
    e.preventDefault();
    if (!form.category || !form.description.trim() || !form.amount) { toast.error(isVale ? "Informe o valor e o motivo do adiantamento" : "Preencha os campos"); return; }
    if (isVale && !form.barber_id) { toast.error("Escolha o barbeiro que recebeu o vale"); return; }
    try {
      await api.post("/finance", { ...form, amount: Number(form.amount), method: form.method || null,
        barber_id: isVale ? form.barber_id : null, unit_id: form.unit_id || null, date: form.date || null, time: isVale ? (form.time || null) : null });
      toast.success(isVale ? "Adiantamento registrado: aparece na aba Adiantamentos do barbeiro e é descontado da comissão" : "Lançamento registrado");
      setForm({ kind: "income", category: "", description: "", amount: "", unit_id: lock || "", date: "", time: "", method: "", barber_id: "" });
      load();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };

  const del = async (id) => {
    if (!window.confirm("Excluir lançamento?")) return;
    await api.delete(`/finance/${id}`); toast.success("Excluído"); load();
  };

  const totalIncome = items.filter(i => i.kind === "income").reduce((s, i) => s + i.amount, 0);
  const totalExpense = items.filter(i => i.kind === "expense").reduce((s, i) => s + i.amount, 0);
  const net = totalIncome - totalExpense;

  const catList = form.kind === "income" ? cats.income : cats.expense;

  return (
    <div data-testid="admin-finance" className="space-y-6">
      <div className="grid md:grid-cols-3 gap-4">
        <Kpi icon={<TrendingUp size={16}/>} label="Entradas (filtro)" value={BRL(totalIncome)} cls="text-emerald-400"/>
        <Kpi icon={<TrendingDown size={16}/>} label="Saídas (filtro)" value={BRL(totalExpense)} cls="text-red-400"/>
        <Kpi label="Resultado" value={BRL(net)} cls={net >= 0 ? "text-brand" : "text-red-400"}/>
      </div>

      <div className="grid lg:grid-cols-3 gap-8">
        <form onSubmit={add} className="border border-white/5 bg-[#1D1F23] p-6 space-y-4">
          <div className="flex items-center gap-2 text-brand"><Plus size={14}/><span className="label-eyebrow">Novo lançamento</span></div>
          <div className="flex gap-2">
            {["income", "expense"].map(k => (
              <button type="button" key={k} data-testid={`fin-kind-${k}`} onClick={() => setForm({ ...form, kind: k, category: "" })}
                className={`flex-1 py-2 border text-xs 
                  ${form.kind === k ? (k === "income" ? "border-emerald-400 text-emerald-400" : "border-red-400 text-red-400") : "border-white/10 text-neutral-400"}`}>
                {k === "income" ? "Entrada" : "Saída"}
              </button>
            ))}
          </div>
          <select data-testid="fin-category" value={form.category} onChange={setK("category")} className="input-dark w-full px-3 py-2 rounded" required>
            <option value="">Categoria…</option>
            {catList.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          {isVale && (
            <div data-testid="vale-card" className="border border-amber-400/40 bg-amber-500/5 p-4 space-y-2">
              <div className="flex items-center gap-2 text-amber-300 text-xs"><HandCoins size={14}/> Barbeiro contemplado</div>
              <select data-testid="vale-barber" value={form.barber_id}
                onChange={e => { const b = barbers.find(x => x.id === e.target.value); setForm({ ...form, barber_id: e.target.value, unit_id: lock || b?.unit_id || form.unit_id }); }}
                className="input-dark w-full px-3 py-2 rounded">
                <option value="">Escolha o barbeiro…</option>
                {barbers.map(b => <option key={b.id} value={b.id}>{b.name}{!lock && units.find(u => u.id === b.unit_id) ? ` · ${units.find(u => u.id === b.unit_id).name}` : ""}</option>)}
              </select>
              <div className="text-[11px] text-neutral-400">O valor sai do caixa e é descontado da comissão deste barbeiro no mês.</div>
            </div>
          )}
          <input data-testid="fin-desc" required placeholder={isVale ? "Motivo do adiantamento (ex.: conta de luz, emergência)" : "Descrição"} value={form.description} onChange={setK("description")} className="input-dark w-full px-3 py-2 rounded"/>
          <div className="grid grid-cols-2 gap-3">
            <input data-testid="fin-amount" type="number" step="0.01" min="0" required placeholder="Valor R$" value={form.amount} onChange={setK("amount")} className="input-dark px-3 py-2 rounded"/>
            <input data-testid="fin-date" type="date" value={form.date} onChange={setK("date")} className="input-dark px-3 py-2 rounded"/>
          </div>
          {isVale && (
            <label className="block text-xs text-neutral-400">Hora do adiantamento <span className="text-neutral-600">(vazio = agora)</span>
              <input data-testid="fin-time" type="time" value={form.time} onChange={setK("time")} className="input-dark w-full px-3 py-2 rounded mt-1"/>
            </label>
          )}
          <select data-testid="fin-unit" value={form.unit_id} onChange={setK("unit_id")} className="input-dark w-full px-3 py-2 rounded">
            <option value="">Unidade (opcional)</option>
            {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <select data-testid="fin-method" value={form.method} onChange={setK("method")} className="input-dark w-full px-3 py-2 rounded">
            <option value="">Método (opcional)</option>
            <option value="pix">PIX</option>
            <option value="dinheiro">Dinheiro</option>
            <option value="credito">Crédito</option>
            <option value="debito">Débito</option>
            <option value="outros">Outros</option>
          </select>
          <button data-testid="fin-add" className="btn-gold w-full py-2 rounded text-sm">Registrar</button>
        </form>

        <div className="lg:col-span-2">
          <div className="flex items-center gap-2 mb-4 overflow-x-auto scrollbar-hide">
            {["all", "income", "expense"].map(k => (
              <button key={k} onClick={() => setKindFilter(k)} data-testid={`fin-filter-${k}`}
                className={`px-3 py-1 border text-xs whitespace-nowrap
                  ${kindFilter === k ? "border-brand text-brand" : "border-white/10 text-neutral-400"}`}>
                {k === "all" ? "Todos" : k === "income" ? "Entradas" : "Saídas"}
              </button>
            ))}
            <select value={unitFilter} onChange={(e) => setUnitFilter(e.target.value)} className="input-dark px-3 py-1 rounded text-xs">
              <option value="">Todas unidades</option>
              {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
          <div className="overflow-x-auto border border-white/5">
            <table className="w-full text-sm">
              <thead className="bg-[#1D1F23] text-xs text-neutral-400">
                <tr>
                  <th className="text-left px-4 py-3">Data</th>
                  <th className="text-left px-4 py-3">Categoria</th>
                  <th className="text-left px-4 py-3">Descrição</th>
                  <th className="text-left px-4 py-3">Unidade</th>
                  <th className="text-right px-4 py-3">Valor</th>
                  <th className="text-right px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {items.map(f => (
                  <tr key={f.id} className="border-t border-white/5">
                    <td className="px-4 py-3 text-neutral-400 whitespace-nowrap">{dBR(f.date)}</td>
                    <td className="px-4 py-3">{f.category}{f.barber_name && <div className="text-[11px] text-amber-300">{f.barber_name}</div>}</td>
                    <td className="px-4 py-3">{f.description}
                      {f.method && <span className="ml-2 text-[9px] text-sky-300">{METHOD_LABEL[f.method] || f.method}</span>}
                      {f.source !== "manual" && <span className="ml-2 text-[9px] text-brand">{f.source}</span>}
                    </td>
                    <td className="px-4 py-3 text-neutral-500">{f.unit_name || "-"}</td>
                    <td className={`px-4 py-3 text-right font-display ${f.kind === "income" ? "text-emerald-400" : "text-red-400"}`}>
                      {f.kind === "income" ? "+" : "-"} {BRL(f.amount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {f.source === "manual" && !lock && (
                        <button data-testid={`del-fin-${f.id}`} onClick={() => del(f.id)} className="text-neutral-500 hover:text-red-400"><Trash2 size={14}/></button>
                      )}
                    </td>
                  </tr>
                ))}
                {items.length === 0 && <tr><td colSpan={6} className="text-center text-neutral-500 py-10">Nenhum lançamento</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function Kpi({ icon, label, value, cls }) {
  return (
    <div className="border border-white/5 bg-[#1D1F23] p-5">
      <div className="flex items-center gap-2 text-brand">{icon}<span className="label-eyebrow">{label}</span></div>
      <div className={`font-display text-3xl mt-3 ${cls}`}>{value}</div>
    </div>
  );
}
