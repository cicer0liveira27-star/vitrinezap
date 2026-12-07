import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import SurveyEmailButton from "../components/SurveyEmailButton";
import { Star, MessageSquare, RefreshCw } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { lockedUnit, scopeUnits } from "../lib/units";
import { dBR } from "../lib/dates";

const FIELDS = [["atendimento", "Atendimento"], ["praticidade", "Praticidade"], ["ambiente", "Ambiente"], ["qualidade", "Qualidade"]];
const nota = (v) => (v === null || v === undefined ? "-" : Number(v).toFixed(1).replace(".", ","));
const firstOfMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`; };

function Stars({ v }) {
  return <span className="inline-flex">{[1, 2, 3, 4, 5].map(n => <Star key={n} size={12} className={v >= n ? "text-brand fill-brand" : "text-neutral-700"} />)}</span>;
}

// Respostas da pesquisa de satisfação enviada pelo WhatsApp no fim do atendimento
export default function Feedbacks() {
  const { user } = useAuth();
  const lock = lockedUnit(user);
  const [units, setUnits] = useState([]);
  const [barbers, setBarbers] = useState([]);
  const [f, setF] = useState({ unit_id: lock || "", barber_id: "", date_from: firstOfMonth(), date_to: "" });
  const [data, setData] = useState(null);

  useEffect(() => { api.get("/units").then(r => setUnits(scopeUnits(r.data, user))).catch(() => {}); /* eslint-disable-next-line */ }, []);
  useEffect(() => {
    api.get("/barbers", { params: f.unit_id ? { unit_id: f.unit_id } : {} }).then(r => setBarbers(r.data)).catch(() => {});
  }, [f.unit_id]);
  const load = async () => {
    const params = Object.fromEntries(Object.entries(f).filter(([, v]) => v));
    try { const { data } = await api.get("/feedbacks", { params }); setData(data); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [f]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value, ...(k === "unit_id" ? { barber_id: "" } : {}) });
  const taxa = data && data.enviadas ? Math.round((data.total / data.enviadas) * 100) : null;

  return (
    <div data-testid="feedbacks" className="space-y-6">
      {user?.role !== "barbeiro" && <div className="flex justify-end"><SurveyEmailButton filters={f} /></div>}
      <div className="flex flex-wrap gap-2 items-center">
        {!lock && (
          <select value={f.unit_id} onChange={set("unit_id")} className="input-dark px-3 py-2 rounded text-xs">
            <option value="">Todas as unidades</option>
            {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        )}
        <select value={f.barber_id} onChange={set("barber_id")} className="input-dark px-3 py-2 rounded text-xs">
          <option value="">Todos os barbeiros</option>
          {barbers.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <label className="text-xs text-neutral-400 flex items-center gap-2">De <input type="date" value={f.date_from} onChange={set("date_from")} className="input-dark px-3 py-2 rounded text-xs" /></label>
        <label className="text-xs text-neutral-400 flex items-center gap-2">Até <input type="date" value={f.date_to} onChange={set("date_to")} className="input-dark px-3 py-2 rounded text-xs" /></label>
        <button onClick={load} className="ml-auto text-xs text-neutral-400 hover:text-white inline-flex items-center gap-1"><RefreshCw size={12} /> Atualizar</button>
      </div>

      {data && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            <div className="border border-brand/40 bg-brand/5 p-4 col-span-2 md:col-span-1">
              <div className="label-eyebrow text-brand">Nota geral</div>
              <div className="font-display text-4xl mt-1">{nota(data.medias.media)}</div>
              <div className="text-[11px] text-neutral-500">{data.total} resposta(s){taxa !== null ? ` · ${taxa}% de ${data.enviadas} enviadas` : ""}</div>
            </div>
            {FIELDS.map(([k, l]) => (
              <div key={k} className="border border-white/5 bg-[#1D1F23] p-4">
                <div className="label-eyebrow">{l}</div>
                <div className="font-display text-3xl mt-1">{nota(data.medias[k])}</div>
              </div>
            ))}
            <div className="border border-white/5 bg-[#1D1F23] p-4 col-span-2 md:col-span-1">
              <div className="label-eyebrow mb-2">Por barbeiro</div>
              {data.por_barbeiro.length === 0 && <div className="text-xs text-neutral-500">-</div>}
              {data.por_barbeiro.map(b => (
                <div key={b.barber_name} className="flex justify-between text-xs py-0.5"><span className="truncate mr-2">{b.barber_name.split(" ")[0]}</span><span className="text-brand">{nota(b.media)} <span className="text-neutral-500">({b.respostas})</span></span></div>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto border border-white/5">
            <table className="w-full text-sm">
              <thead className="bg-[#1D1F23] text-xs text-neutral-400">
                <tr>
                  <th className="text-left px-4 py-3">Data</th>
                  <th className="text-left px-4 py-3">Cliente</th>
                  <th className="text-left px-4 py-3">Barbeiro</th>
                  {FIELDS.map(([k, l]) => <th key={k} className="text-left px-4 py-3">{l}</th>)}
                  <th className="text-left px-4 py-3">Comentário</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map(i => (
                  <tr key={i.id} className="border-t border-white/5 align-top">
                    <td className="px-4 py-3 text-neutral-400 whitespace-nowrap">{dBR(i.created_at?.slice(0, 10))}</td>
                    <td className="px-4 py-3"><div>{i.user_name}</div><div className="text-[11px] text-neutral-500">{i.phone} · {i.unit_name}</div></td>
                    <td className="px-4 py-3">{i.barber_name || "-"}<div className="text-[11px] text-neutral-500">{i.service}</div></td>
                    {FIELDS.map(([k]) => <td key={k} className="px-4 py-3"><Stars v={i[k]} /></td>)}
                    <td className="px-4 py-3 text-neutral-300 max-w-xs">{i.comentario ? <span className="inline-flex gap-1"><MessageSquare size={12} className="mt-1 shrink-0 text-neutral-500" />{i.comentario}</span> : <span className="text-neutral-600">-</span>}</td>
                  </tr>
                ))}
                {data.items.length === 0 && <tr><td colSpan={8} className="text-center py-10 text-neutral-500">Nenhuma resposta no período.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
