import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { History } from "lucide-react";
import UsageList, { BRL } from "../components/UsageList";

export default function MyHistory() {
  const [h, setH] = useState(null);
  useEffect(() => {
    api.get("/me/historico").then(r => setH(r.data)).catch(err => toast.error(formatApiError(err.response?.data?.detail)));
  }, []);
  const dBR = (d) => { if (!d) return "-"; const [y, m, day] = d.split("-"); return `${day}/${m}/${y}`; };
  return (
    <div className="max-w-3xl mx-auto px-6 py-16" data-testid="my-history">
      <div className="flex items-center gap-3 mb-3">
        <History className="text-brand" size={18} />
        <div className="label-eyebrow">Meu histórico</div>
      </div>
      <h1 className="font-display text-4xl sm:text-5xl mb-8">Suas <em className="text-brand not-italic">visitas</em>.</h1>
      {!h ? <div className="text-neutral-500">Carregando…</div> : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
            <Stat label="Utilizações" value={h.usos} />
            <Stat label="Atendimentos" value={h.atendimentos} />
            <Stat label="Compras" value={h.compras} />
            <Stat label="Última visita" value={dBR(h.ultima)} />
          </div>
          <UsageList itens={h.itens} />
          {h.itens.length > 0 && <div className="text-xs text-neutral-500 mt-4">Total no período: {BRL(h.total_gasto)}</div>}
        </>
      )}
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="border border-white/5 bg-[#1D1F23] p-4">
      <div className="label-eyebrow text-neutral-500">{label}</div>
      <div className="font-display text-2xl mt-1">{value}</div>
    </div>
  );
}
