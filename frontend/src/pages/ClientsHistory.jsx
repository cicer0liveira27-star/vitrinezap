import React, { useEffect, useMemo, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Plus, Minus, Search } from "lucide-react";
import UsageList, { BRL, SITUACAO, SituacaoBadge } from "../components/UsageList";
import { todayISO } from "../lib/dates";

// Histórico de clientes (master e recepção): quantas vezes cada cliente usou a barbearia + drill down.
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const desde = (dias) => { const d = new Date(); d.setDate(d.getDate() - dias); return iso(d); };
const PERIODOS = [
  { k: "", l: "Todo o período" },
  { k: "mes", l: "Este mês" },
  { k: "30", l: "Últimos 30 dias" },
  { k: "90", l: "Últimos 90 dias" },
];
const dBR = (d) => { if (!d) return "-"; const [y, m, day] = d.split("-"); return `${day}/${m}/${y}`; };

export default function ClientsHistory() {
  const [rows, setRows] = useState([]);
  const [periodo, setPeriodo] = useState("");
  const [q, setQ] = useState("");
  const [sit, setSit] = useState("");
  const [open, setOpen] = useState({});
  const [loading, setLoading] = useState(false);

  const params = useMemo(() => {
    if (!periodo) return {};
    if (periodo === "mes") return { date_from: todayISO().slice(0, 8) + "01" };
    return { date_from: desde(Number(periodo)) };
  }, [periodo]);

  useEffect(() => {
    setLoading(true); setOpen({});
    api.get("/historico/clientes", { params }).then(r => setRows(r.data))
      .catch(err => toast.error(formatApiError(err.response?.data?.detail))).finally(() => setLoading(false));
  }, [params]);

  const toggle = async (uid) => {
    if (open[uid]) { setOpen(o => { const n = { ...o }; delete n[uid]; return n; }); return; }
    setOpen(o => ({ ...o, [uid]: "loading" }));
    try {
      const { data } = await api.get(`/historico/clientes/${uid}`, { params });
      setOpen(o => ({ ...o, [uid]: data }));
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); setOpen(o => { const n = { ...o }; delete n[uid]; return n; }); }
  };

  const shown = rows.filter(r => (!sit || r.situacao === sit) &&
    (!q || `${r.name} ${r.phone || ""} ${r.email || ""}`.toLowerCase().includes(q.toLowerCase())));
  const cont = (k) => rows.filter(r => r.situacao === k).length;

  return (
    <div data-testid="clients-history" className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {Object.entries(SITUACAO).map(([k, [l, tone]]) => (
          <button key={k} onClick={() => setSit(sit === k ? "" : k)}
            className={`border p-4 text-left bg-[#1D1F23] ${sit === k ? "border-brand" : "border-white/5"}`}>
            <div className="label-eyebrow text-neutral-500">{l}</div>
            <div className={`font-display text-2xl mt-1 ${tone.split(" ")[0]}`}>{cont(k)}</div>
          </button>
        ))}
      </div>
      <div className="text-[11px] text-neutral-500 -mt-3">Ativo: veio nos últimos 30 dias · Pouco ativo: 31 a 60 dias · Inativo: mais de 60 dias · Sem utilização: assinante que ainda não veio.</div>

      <div className="flex flex-wrap gap-3 items-center justify-between">
        <div className="flex gap-2 flex-wrap">
          {PERIODOS.map(p => (
            <button key={p.k} onClick={() => setPeriodo(p.k)}
              className={`px-4 py-2 text-xs border ${periodo === p.k ? "border-brand text-brand" : "border-white/10 text-neutral-400"}`}>{p.l}</button>
          ))}
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar cliente…" className="input-dark pl-9 pr-3 py-2 rounded text-sm w-64" />
        </div>
      </div>

      <div className="border border-white/5">
        <div className="grid grid-cols-[2.5rem_1fr_5rem] md:grid-cols-[2.5rem_1fr_9rem_6rem_7rem_8rem] bg-[#1D1F23] text-xs text-neutral-400 px-2 py-3 gap-2">
          <div></div><div>Cliente</div><div className="hidden md:block">Plano</div><div className="text-right">Utilizações</div>
          <div className="hidden md:block">Última visita</div><div className="hidden md:block">Situação</div>
        </div>
        {shown.map(r => (
          <div key={r.user_id} className="border-t border-white/5">
            <div className="grid grid-cols-[2.5rem_1fr_5rem] md:grid-cols-[2.5rem_1fr_9rem_6rem_7rem_8rem] px-2 py-3 gap-2 items-center">
              <button onClick={() => toggle(r.user_id)} data-testid={`hist-toggle-${r.user_id}`}
                className="w-7 h-7 rounded-full border border-brand/60 text-brand flex items-center justify-center hover:bg-brand/10"
                title={open[r.user_id] ? "Recolher" : "Ver todas as utilizações"}>
                {open[r.user_id] ? <Minus size={14} /> : <Plus size={14} />}
              </button>
              <div className="min-w-0">
                <div className="truncate">{r.name}</div>
                <div className="text-[11px] text-neutral-500 truncate">{r.phone || r.email}{r.plano ? <span className="md:hidden"> · {r.plano}</span> : ""}</div>
              </div>
              <div className="hidden md:block text-sm text-neutral-300 truncate">{r.plano || "-"}</div>
              <div className="text-right font-display text-xl">{r.usos}</div>
              <div className="hidden md:block text-sm text-neutral-300">{dBR(r.ultima)}{r.dias_sem_vir != null && <div className="text-[11px] text-neutral-500">há {r.dias_sem_vir} dia(s)</div>}</div>
              <div className="hidden md:block"><SituacaoBadge s={r.situacao} /></div>
            </div>
            {open[r.user_id] && (
              <div className="px-4 pb-4 md:pl-14">
                {open[r.user_id] === "loading" ? <div className="text-sm text-neutral-500">Carregando…</div> : (
                  <>
                    <div className="text-xs text-neutral-400 mb-2 flex flex-wrap gap-x-4">
                      <span>{open[r.user_id].atendimentos} atendimento(s)</span>
                      <span>{open[r.user_id].compras} compra(s)</span>
                      <span>Total: {BRL(open[r.user_id].total_gasto)}</span>
                      <span className="md:hidden"><SituacaoBadge s={r.situacao} /></span>
                    </div>
                    <UsageList itens={open[r.user_id].itens} compact />
                  </>
                )}
              </div>
            )}
          </div>
        ))}
        {shown.length === 0 && <div className="text-center py-10 text-neutral-500">{loading ? "Carregando…" : "Nenhum cliente."}</div>}
      </div>
    </div>
  );
}
