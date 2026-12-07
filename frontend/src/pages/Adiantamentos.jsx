import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";
import { HandCoins } from "lucide-react";

// Adiantamentos (vales) dos barbeiros: quanto cada um pediu, com data, hora e motivo.
// Barbeiro vê só os dele; master e recepção escolhem o barbeiro. Lançados no Caixa (categoria "Vale / Adiantamento").
const BRL = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBR = (d) => { if (!d) return "-"; const [y, m, dd] = d.split("-"); return `${dd}/${m}/${y}`; };
const mesAtual = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Recife" }).slice(0, 7);
const mesNome = (ym) => { const [y, m] = ym.split("-"); return new Date(+y, +m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }); };

export default function Adiantamentos() {
  const { user } = useAuth();
  const barbeiro = user?.role === "barbeiro";
  const [mes, setMes] = useState(mesAtual());   // "" = todos os meses
  const [barberId, setBarberId] = useState("");
  const [barbers, setBarbers] = useState([]);
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (barbeiro) return;
    api.get("/barbers", { params: user?.unit_id && user?.role === "recepcionista" ? { unit_id: user.unit_id } : {} })
      .then(r => setBarbers(r.data)).catch(() => {});
  }, [barbeiro, user]);

  useEffect(() => {
    setErr("");
    const params = {};
    if (mes) { params.inicio = `${mes}-01`; params.fim = `${mes}-31`; }
    if (barberId) params.barber_id = barberId;
    api.get("/adiantamentos", { params }).then(r => setD(r.data))
      .catch(e => { setD(null); setErr(formatApiError(e.response?.data?.detail)); });
  }, [mes, barberId]);

  const verTodos = !barbeiro && !barberId;

  return (
    <div className="max-w-4xl space-y-4" data-testid="adiantamentos">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 text-brand"><HandCoins size={16} /><span className="label-eyebrow">{barbeiro ? "Meus adiantamentos" : "Adiantamentos dos barbeiros"}</span></div>
        <div className="flex items-center gap-2 flex-wrap">
          {!barbeiro && (
            <select data-testid="adiant-barber" value={barberId} onChange={e => setBarberId(e.target.value)} className="input-dark px-3 py-1.5 rounded text-sm">
              <option value="">Todos os barbeiros</option>
              {barbers.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          <input data-testid="adiant-mes" type="month" value={mes} max={mesAtual()} onChange={e => setMes(e.target.value)} className="input-dark px-3 py-1.5 rounded text-sm" />
          {mes && <button onClick={() => setMes("")} className="text-xs text-neutral-400 hover:text-brand underline">Todos os meses</button>}
        </div>
      </div>

      {err && <div className="text-sm text-red-300 border border-red-500/30 p-4">{err}</div>}

      {d && (
        <div className="grid sm:grid-cols-3 gap-3">
          <div className="border border-white/5 bg-[#1D1F23] p-4">
            <div className="label-eyebrow">Total {mes ? `de ${mesNome(mes)}` : "geral"}</div>
            <div className="font-display text-3xl text-brand mt-1" data-testid="adiant-total">{BRL(d.total)}</div>
            <div className="text-[11px] text-neutral-500 mt-1">{d.itens.length} adiantamento(s)</div>
          </div>
          <div className="sm:col-span-2 border border-white/5 bg-[#1D1F23] p-4 text-xs text-neutral-400 leading-relaxed">
            {barbeiro
              ? "Aqui ficam os valores que você pegou adiantado. Cada um é descontado da sua comissão no fechamento."
              : "Cada adiantamento é lançado no Caixa (Despesa › Vale / Adiantamento), com o motivo, e é descontado da comissão do barbeiro no fechamento."}
          </div>
        </div>
      )}

      {d && verTodos && d.por_barbeiro.length > 0 && (
        <div className="border border-white/5 bg-[#1D1F23] p-4">
          <div className="label-eyebrow mb-3">Por barbeiro</div>
          <div className="grid sm:grid-cols-2 gap-2">
            {d.por_barbeiro.map(p => (
              <button key={p.barber_id} onClick={() => setBarberId(p.barber_id)} className="flex items-center justify-between border border-white/5 px-3 py-2 hover:border-brand/40 text-left">
                <span className="text-sm">{p.barber_name} <span className="text-[11px] text-neutral-500">· {p.qtd}x</span></span>
                <span className="text-sm text-brand">{BRL(p.total)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {d && d.itens.length === 0 && (
        <div className="border border-white/5 bg-[#1D1F23] p-8 text-center text-neutral-500 text-sm">
          Nenhum adiantamento {mes ? `em ${mesNome(mes)}` : "registrado"}.
        </div>
      )}

      {d && d.itens.length > 0 && (
        <div className="border border-white/5 bg-[#1D1F23] overflow-x-auto">
          <table className="w-full text-sm" data-testid="adiant-tabela">
            <thead>
              <tr className="text-left text-xs text-neutral-500 border-b border-white/5">
                <th className="px-4 py-3">Data</th>
                <th className="px-4 py-3">Hora</th>
                {!barbeiro && <th className="px-4 py-3">Barbeiro</th>}
                <th className="px-4 py-3">Motivo</th>
                <th className="px-4 py-3 text-right">Valor</th>
              </tr>
            </thead>
            <tbody>
              {d.itens.map(i => (
                <tr key={i.id} className="border-b border-white/5 last:border-0">
                  <td className="px-4 py-3 whitespace-nowrap">{dataBR(i.data)}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-neutral-400">{i.hora || "-"}</td>
                  {!barbeiro && <td className="px-4 py-3 whitespace-nowrap">{i.barber_name}{i.unidade ? <span className="text-[11px] text-neutral-500"> · {i.unidade}</span> : null}</td>}
                  <td className="px-4 py-3 min-w-[12rem]">
                    {i.motivo || <span className="text-neutral-600">Sem motivo informado</span>}
                    {!barbeiro && i.lancado_por && <div className="text-[11px] text-neutral-500">Lançado por {i.lancado_por}</div>}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap text-brand">{BRL(i.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
