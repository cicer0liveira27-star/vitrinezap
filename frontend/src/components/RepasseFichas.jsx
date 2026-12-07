import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Coins, Settings2 } from "lucide-react";
import { dBR } from "../lib/dates";
import { Avatar } from "../pages/Dashboard";
import FechamentoQuinzena from "./FechamentoQuinzena";

const BRL = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Repasse do plano: fundo de repasse das assinaturas por quinzena, dividido pelas fichas de cada barbeiro.
export default function RepasseFichas({ month }) {
  const today = new Date();
  const [q, setQ] = useState(today.getDate() <= 15 ? 1 : 2);
  const [data, setData] = useState(null);
  const [cfgOpen, setCfgOpen] = useState(false);
  const [cfg, setCfg] = useState(null);

  const load = async () => {
    try { const { data } = await api.get("/repasse/fichas", { params: { month, q } }); setData(data); setCfg(data.config); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [month, q]);

  const saveCfg = async () => {
    try {
      await api.put("/repasse/config", { ...cfg, fund_value: Number(cfg.fund_value), default_fichas: Number(cfg.default_fichas),
        fichas_por_servico: Object.fromEntries(Object.entries(cfg.fichas_por_servico || {}).map(([k, v]) => [k, Number(v)])) });
      toast.success("Regra salva"); setCfgOpen(false); load();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };

  if (!data) return null;
  return (
    <div className="border border-brand/30 bg-brand/5 p-5 space-y-5" data-testid="repasse-fichas">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2"><Coins size={16} className="text-brand" /><span className="label-eyebrow">Repasse das assinaturas (fichas)</span></div>
        <div className="flex items-center gap-2">
          {[1, 2].map(n => (
            <button key={n} onClick={() => setQ(n)} className={`px-3 py-1.5 text-xs border ${q === n ? "border-brand text-brand" : "border-white/10 text-neutral-400"}`}>
              {n}ª quinzena
            </button>
          ))}
          <button onClick={() => setCfgOpen(!cfgOpen)} className="text-neutral-400 hover:text-brand ml-2" title="Regra"><Settings2 size={16} /></button>
        </div>
      </div>

      {cfgOpen && cfg && (
        <div className="border border-white/10 bg-[#141518] p-4 space-y-3 text-sm">
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="text-xs text-neutral-400">Como calcular o fundo
              <select value={cfg.fund_mode} onChange={e => setCfg({ ...cfg, fund_mode: e.target.value })} className="input-dark w-full px-3 py-2 rounded mt-1">
                <option value="fixo">Valor fixo por quinzena</option>
                <option value="por_assinante">Valor por assinante em dia (por mês)</option>
              </select>
            </label>
            <label className="text-xs text-neutral-400">{cfg.fund_mode === "fixo" ? "Fundo da quinzena (R$)" : "R$ por assinante/mês"}
              <input type="number" step="0.01" min="0" value={cfg.fund_value} onChange={e => setCfg({ ...cfg, fund_value: e.target.value })} className="input-dark w-full px-3 py-2 rounded mt-1" />
            </label>
          </div>
          <div className="text-xs text-neutral-400">Fichas por serviço do plano</div>
          <div className="grid sm:grid-cols-3 gap-2">
            {Object.entries(cfg.fichas_por_servico || {}).map(([k, v]) => (
              <label key={k} className="text-xs text-neutral-300 flex items-center justify-between gap-2 border border-white/10 px-3 py-2">
                {k}
                <input type="number" min="0" value={v} onChange={e => setCfg({ ...cfg, fichas_por_servico: { ...cfg.fichas_por_servico, [k]: e.target.value } })}
                  className="input-dark w-16 px-2 py-1 rounded" />
              </label>
            ))}
          </div>
          <label className="text-xs text-neutral-400 flex items-center gap-2">Outros serviços do plano valem
            <input type="number" min="0" value={cfg.default_fichas} onChange={e => setCfg({ ...cfg, default_fichas: e.target.value })} className="input-dark w-16 px-2 py-1 rounded" /> ficha(s)
          </label>
          <button onClick={saveCfg} className="btn-gold px-5 py-2 rounded-full text-sm">Salvar regra</button>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
        <Stat label={`Período`} value={`${dBR(data.inicio)} a ${dBR(data.fim)}`} />
        <Stat label="Fundo da quinzena" value={BRL(data.fundo)} gold
          sub={data.config.fund_mode === "por_assinante" ? `${data.assinantes_regulares} assinantes × ${BRL(data.config.fund_value)} ÷ 2` : "valor fixo"} />
        <Stat label="Fichas da equipe" value={data.total_fichas} />
        <Stat label="Valor da ficha" value={BRL(data.valor_ficha)} gold sub="fundo ÷ fichas" />
      </div>

      <div className="overflow-x-auto border border-white/5">
        <table className="w-full text-sm">
          <thead className="bg-[#1D1F23] text-xs text-neutral-400">
            <tr>
              <th className="text-left px-4 py-3">Barbeiro</th>
              <th className="text-left px-4 py-3">Unidade</th>
              <th className="text-right px-4 py-3">Fichas</th>
              <th className="text-right px-4 py-3">% das fichas</th>
              <th className="text-right px-4 py-3">Repasse</th>
            </tr>
          </thead>
          <tbody>
            {data.barbeiros.map(b => (
              <tr key={b.barber_id} className="border-t border-white/5">
                <td className="px-4 py-3"><div className="flex items-center gap-3"><Avatar name={b.barber_name} photo={b.photo} size={36} /><div>{b.barber_name}
                  <div className="text-[11px] text-neutral-500">{Object.entries(b.por_servico).map(([k, v]) => `${k}: ${v}`).join(" · ")}</div>
                </div></div></td>
                <td className="px-4 py-3 text-neutral-400">{b.unit_name || "-"}</td>
                <td className="px-4 py-3 text-right font-display text-lg">{b.fichas}</td>
                <td className="px-4 py-3 text-right text-neutral-400">{b.percentual.toFixed(1).replace(".", ",")}%</td>
                <td className="px-4 py-3 text-right font-display text-lg text-brand">{BRL(b.repasse)}</td>
              </tr>
            ))}
            {data.barbeiros.length === 0 && <tr><td colSpan={5} className="text-center text-neutral-500 py-6">Nenhum serviço de plano atendido nesta quinzena ainda.</td></tr>}
          </tbody>
          {data.barbeiros.length > 0 && (
            <tfoot><tr className="border-t border-white/10">
              <td className="px-4 py-3" colSpan={2}>Total</td>
              <td className="px-4 py-3 text-right">{data.total_fichas}</td><td />
              <td className="px-4 py-3 text-right text-brand">{BRL(data.barbeiros.reduce((t, b) => t + b.repasse, 0))}</td>
            </tr></tfoot>
          )}
        </table>
      </div>
      <div className="text-xs text-neutral-500">Fichas contam quando o serviço é <strong>incluso no plano</strong> (cliente assinante em dia) e o atendimento é finalizado pelo barbeiro. Serviços pagos à parte seguem a comissão normal (%).</div>
      {data.nota && <div className="text-xs text-neutral-400">{data.nota}</div>}

      <FechamentoQuinzena month={month} q={q} />
    </div>
  );
}

function Stat({ label, value, sub, gold }) {
  return (
    <div className="border border-white/5 bg-[#1D1F23] p-3">
      <div className="text-xs text-neutral-500">{label}</div>
      <div className={`font-display text-xl mt-1 ${gold ? "text-brand" : ""}`}>{value}</div>
      {sub && <div className="text-[11px] text-neutral-500">{sub}</div>}
    </div>
  );
}
