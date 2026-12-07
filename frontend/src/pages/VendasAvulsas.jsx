import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { RefreshCw, ShoppingBag, Pencil } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { todayISO } from "../lib/dates";
import { lockedUnit, scopeUnits } from "../lib/units";

// Vendas de produto no balcão (venda avulsa): histórico do dia e correção da forma de pagamento.
const BRL = (v) => `R$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;
const METODOS = [
  { k: "pix", l: "PIX" },
  { k: "credito", l: "Crédito (maquininha)" },
  { k: "debito", l: "Débito (maquininha)" },
  { k: "dinheiro", l: "Dinheiro" },
];
const LABEL = { pix: "PIX", credito: "Crédito", debito: "Débito", dinheiro: "Dinheiro", cartao: "Cartão", misto: "Misto" };
const hm = (iso) => { if (!iso) return ""; const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };
const num = (v) => Number(String(v || "").replace(",", ".")) || 0;

export default function VendasAvulsas() {
  const { user } = useAuth();
  const [date, setDate] = useState(todayISO());
  const [units, setUnits] = useState([]);
  const [unit, setUnit] = useState(lockedUnit(user) || "");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [edit, setEdit] = useState(null);

  useEffect(() => { api.get("/units").then(r => setUnits(scopeUnits(r.data, user))).catch(() => {}); }, [user]);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/sales/avulsas", { params: { date, ...(unit ? { unit_id: unit } : {}) } });
      setRows(data);
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [date, unit]);

  const total = rows.reduce((t, r) => t + Number(r.total || 0), 0);

  return (
    <div data-testid="vendas-avulsas" className="space-y-6">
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
        <button onClick={load} className="btn-ghost-gold px-4 py-2 rounded-full text-sm inline-flex items-center gap-2">
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Atualizar
        </button>
        <div className="ml-auto text-sm text-neutral-400">{rows.length} venda(s) · <span className="text-brand">{BRL(total)}</span></div>
      </div>

      {rows.length === 0 && <div className="border border-white/5 bg-[#1D1F23] p-10 text-center text-neutral-500">{loading ? "Carregando…" : "Nenhuma venda de produto nesta data."}</div>}

      <div className="space-y-3">
        {rows.map(r => (
          <div key={r.venda_id} className="border border-white/5 bg-[#1D1F23] p-4" data-testid={`venda-${r.venda_id}`}>
            <div className="flex flex-wrap justify-between gap-3">
              <div className="flex gap-3 min-w-0">
                <ShoppingBag size={16} className="text-brand mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm">{r.itens.map(i => `${i.qty}x ${i.name}`).join(", ")}</div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    {hm(r.created_at)}{r.unit_name ? ` · ${r.unit_name}` : ""}{r.cliente ? ` · ${r.cliente}` : " · cliente não identificado"} · vendido por {r.vendedor || "-"}
                    {Number(r.desconto_pct) > 0 && ` · ${r.desconto_pct}% plano`}
                  </div>
                  {r.alterado_em && <div className="text-[11px] text-sky-300 mt-0.5">Forma de pagamento corrigida{r.alterado_por ? ` por ${r.alterado_por}` : ""} às {hm(r.alterado_em)}</div>}
                </div>
              </div>
              <div className="text-right">
                <div className="font-display text-xl text-brand">{BRL(r.total)}</div>
                <div className="flex flex-wrap gap-1 justify-end mt-1">
                  {r.pagamentos.length === 0 && <span className="text-xs border border-red-500/40 text-red-300 px-2 py-0.5">Sem lançamento no caixa</span>}
                  {r.pagamentos.map((p, i) => (
                    <span key={i} className="text-xs border border-white/15 text-neutral-300 px-2 py-0.5">
                      {LABEL[p.method] || p.method}{r.pagamentos.length > 1 ? ` ${BRL(p.amount)}` : ""}
                    </span>
                  ))}
                </div>
                <button onClick={() => setEdit(edit === r.venda_id ? null : r.venda_id)} data-testid={`venda-edit-${r.venda_id}`}
                  className="mt-2 text-xs text-brand inline-flex items-center gap-1 hover:text-white">
                  <Pencil size={12} /> Trocar forma de pagamento
                </button>
              </div>
            </div>
            {edit === r.venda_id && <EditPagamento venda={r} onDone={() => { setEdit(null); load(); }} />}
          </div>
        ))}
      </div>
    </div>
  );
}

function EditPagamento({ venda, onDone }) {
  const atual = venda.pagamentos.length === 1 ? venda.pagamentos[0].method : "";
  const [dividir, setDividir] = useState(venda.pagamentos.length > 1);
  const [metodo, setMetodo] = useState(atual);
  const [vals, setVals] = useState(() => Object.fromEntries(venda.pagamentos.map(p => [p.method, String(p.amount)])));
  const [saving, setSaving] = useState(false);
  const soma = Math.round(METODOS.reduce((t, m) => t + num(vals[m.k]), 0) * 100) / 100;
  const ok = dividir ? Math.abs(soma - Number(venda.total)) < 0.01 && METODOS.filter(m => num(vals[m.k]) > 0).length > 1 : !!metodo;

  const salvar = async () => {
    setSaving(true);
    try {
      const body = dividir
        ? { payments: METODOS.filter(m => num(vals[m.k]) > 0).map(m => ({ method: m.k, amount: num(vals[m.k]) })) }
        : { method: metodo };
      await api.put(`/sales/avulsa/${venda.venda_id}/pagamento`, body);
      toast.success("Forma de pagamento atualizada no caixa");
      onDone();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setSaving(false); }
  };

  return (
    <div className="mt-4 pt-4 border-t border-white/5 space-y-3">
      <div className="flex gap-2 text-xs">
        <button onClick={() => setDividir(false)} className={`px-3 py-1.5 border ${!dividir ? "border-brand text-brand" : "border-white/10 text-neutral-400"}`}>Uma forma</button>
        <button onClick={() => setDividir(true)} className={`px-3 py-1.5 border ${dividir ? "border-brand text-brand" : "border-white/10 text-neutral-400"}`}>Dividir em duas ou mais</button>
      </div>
      {!dividir ? (
        <div className="flex flex-wrap gap-2">
          {METODOS.map(m => (
            <button key={m.k} onClick={() => setMetodo(m.k)} data-testid={`venda-metodo-${m.k}`}
              className={`px-3 py-2 border text-sm ${metodo === m.k ? "border-brand text-brand bg-brand/10" : "border-white/10 text-neutral-300"}`}>{m.l}</button>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {METODOS.map(m => (
            <label key={m.k} className="text-xs text-neutral-400">{m.l}
              <input inputMode="decimal" value={vals[m.k] || ""} onChange={e => setVals({ ...vals, [m.k]: e.target.value })}
                placeholder="0,00" className="input-dark block w-full px-3 py-2 rounded mt-1 text-sm" />
            </label>
          ))}
          <div className={`col-span-2 text-xs ${Math.abs(soma - Number(venda.total)) < 0.01 ? "text-emerald-400" : "text-amber-300"}`}>
            Soma {BRL(soma)} de {BRL(venda.total)}
          </div>
        </div>
      )}
      <button onClick={salvar} disabled={!ok || saving} data-testid="venda-salvar"
        className="btn-gold px-5 py-2 rounded-full text-sm disabled:opacity-40">
        {saving ? "Salvando…" : "Salvar forma de pagamento"}
      </button>
      <div className="text-[11px] text-neutral-500">O lançamento no Caixa é refeito com a nova forma de pagamento (mesmo valor, mesmo dia).</div>
    </div>
  );
}
