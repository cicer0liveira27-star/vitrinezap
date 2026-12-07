import React, { useEffect, useState } from "react";
import { Avatar } from "./Dashboard";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Percent, TrendingUp } from "lucide-react";
import RepasseFichas from "../components/RepasseFichas";

const BRL = (v) => `R$ ${Number(v || 0).toFixed(2)}`;

function currentMonth() { return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 7); }

export default function Commission() {
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState(null);

  const load = async () => {
    try { const { data } = await api.get("/dashboard/commission", { params: { month } }); setData(data); }
    catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [month]);

  return (
    <div data-testid="admin-commission" className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <input type="month" data-testid="commission-month" value={month} onChange={e => setMonth(e.target.value)}
            className="input-dark px-3 py-2 rounded text-sm"/>
          {data && (
            <>
              <span className="text-xs text-neutral-500">Receita: <span className="text-emerald-400 font-display text-base">{BRL(data.totals.receita)}</span></span>
              <span className="text-xs text-neutral-500">Comissão total: <span className="text-brand font-display text-base">{BRL(data.totals.comissao)}</span></span>
              {data.totals.vales > 0 && <span className="text-xs text-neutral-500">Vales: <span className="text-amber-300 font-display text-base">- {BRL(data.totals.vales)}</span></span>}
              {data.totals.a_receber !== undefined && <span className="text-xs text-neutral-500">A pagar: <span className="text-emerald-300 font-display text-base">{BRL(data.totals.a_receber)}</span></span>}
            </>
          )}
        </div>
      </div>

      <div className="overflow-x-auto border border-white/5">
        <table className="w-full text-sm">
          <thead className="bg-[#1D1F23] text-xs text-neutral-400">
            <tr>
              <th className="text-left px-4 py-3">Barbeiro</th>
              <th className="text-left px-4 py-3">Unidade</th>
              <th className="text-right px-4 py-3">Atendimentos</th>
              <th className="text-right px-4 py-3" title="Serviços do plano: contam como atendimento, não geram comissão, só ficha no repasse">Do plano (só ficha)</th>
              <th className="text-right px-4 py-3">Receita serviços</th>
              <th className="text-right px-4 py-3">% Serviços</th>
              <th className="text-right px-4 py-3">Produtos vendidos</th>
              <th className="text-right px-4 py-3">Comissão produtos</th>
              <th className="text-right px-4 py-3">Comissão total</th>
              <th className="text-right px-4 py-3">Vales</th>
              <th className="text-right px-4 py-3">A receber</th>
            </tr>
          </thead>
          <tbody>
            {data?.rows.map(r => (
              <tr key={r.barber_id || r.barber_name} className="border-t border-white/5">
                <td className="px-4 py-3"><div className="flex items-center gap-3"><Avatar name={r.barber_name} photo={r.photo} size={34} /><span>{r.barber_name}</span></div></td>
                <td className="px-4 py-3 text-neutral-500">{r.unit_name || "-"}</td>
                <td className="px-4 py-3 text-right">{r.atendimentos}</td>
                <td className="px-4 py-3 text-right text-brand">{r.atend_plano || 0}</td>
                <td className="px-4 py-3 text-right">{BRL(r.receita)}</td>
                <td className="px-4 py-3 text-right text-neutral-400">{r.commission_pct.toFixed(0)}%</td>
                <td className="px-4 py-3 text-right">{r.produtos_qtd} · {BRL(r.produtos_receita)}</td>
                <td className="px-4 py-3 text-right">{BRL(r.comissao_produtos)}</td>
                <td className="px-4 py-3 text-right text-brand font-display text-lg">{BRL(r.comissao)}</td>
                <td className="px-4 py-3 text-right text-amber-300">{r.vales > 0 ? `- ${BRL(r.vales)}` : "-"}</td>
                <td className={`px-4 py-3 text-right font-display text-lg ${(r.a_receber ?? r.comissao) < 0 ? "text-red-400" : "text-emerald-300"}`}>{BRL(r.a_receber ?? r.comissao)}</td>
              </tr>
            ))}
            {(!data || data.rows.length === 0) && (
              <tr><td colSpan={11} className="text-center py-10 text-neutral-500">Sem atendimentos nem vales no mês</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="text-xs text-neutral-500">
        Serviços do plano (sem custo para o assinante) contam como atendimento, mas <strong className="text-neutral-300">não geram comissão</strong>: viram ficha no repasse das assinaturas, logo abaixo.
        Serviços extras e produtos fora do plano geram comissão normalmente.
      </div>

      <RepasseFichas month={month} />
    </div>
  );
}
