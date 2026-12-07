import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { FileDown, ChevronDown, ChevronUp, CalendarCheck } from "lucide-react";
import { dBR } from "../lib/dates";
import { Avatar } from "../pages/Dashboard";

const BRL = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const DIA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const comDia = (d) => `${dBR(d)} (${DIA[new Date(`${d}T12:00:00`).getDay()]})`;

// Fechamento da quinzena: entradas, saídas (vales), fichas, valor da ficha, dias trabalhados e o PDF para mandar aos barbeiros.
export default function FechamentoQuinzena({ month, q }) {
  const [data, setData] = useState(null);
  const [erro, setErro] = useState("");
  const [aberto, setAberto] = useState(null);
  const [baixando, setBaixando] = useState("");

  useEffect(() => {
    setData(null); setErro("");
    api.get("/repasse/fechamento", { params: { month, q } })
      .then(({ data }) => setData(data))
      .catch((e) => setErro(formatApiError(e.response?.data?.detail)));
  }, [month, q]);

  const baixar = async (barber) => {
    const key = barber?.barber_id || "todos";
    setBaixando(key);
    try {
      const { data: blob } = await api.get("/repasse/fechamento.pdf", {
        params: { month, q, ...(barber ? { barber_id: barber.barber_id } : {}) }, responseType: "blob" });
      const url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
      const a = document.createElement("a");
      const nome = barber ? `-${barber.barber_name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, "-")}` : "";
      a.href = url; a.download = `fechamento-${month}-${q}a-quinzena${nome}.pdf`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      let msg = e.response?.data;
      if (msg instanceof Blob) { try { msg = JSON.parse(await msg.text()).detail; } catch { msg = null; } }
      toast.error(formatApiError(msg?.detail ?? msg));
    } finally { setBaixando(""); }
  };

  if (erro) return <div className="text-xs text-neutral-500 border border-white/10 p-4">{erro}</div>;
  if (!data) return null;
  const t = data.totais;
  return (
    <div className="border border-white/10 bg-[#141518] p-5 space-y-4" data-testid="fechamento-quinzena">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2"><CalendarCheck size={16} className="text-brand" /><span className="label-eyebrow">Fechamento da {q}ª quinzena</span></div>
          <div className="text-xs text-neutral-500 mt-1">{dBR(data.inicio)} a {dBR(data.fim)} · {data.unidades.join(", ")} · valor da ficha {BRL(data.valor_ficha)}</div>
        </div>
        <button onClick={() => baixar(null)} disabled={!!baixando || !data.barbeiros.length} data-testid="fechamento-pdf"
          className="btn-gold px-5 py-2 rounded-full text-sm flex items-center gap-2 disabled:opacity-50">
          <FileDown size={14} /> {baixando === "todos" ? "Gerando…" : "PDF da quinzena (todos)"}
        </button>
      </div>
      <div className={`text-xs px-3 py-2 border ${data.geral ? "border-white/10 text-neutral-400" : "border-amber-400/40 text-amber-200 bg-amber-400/5"}`}>{data.nota}</div>

      <div className="overflow-x-auto border border-white/5">
        <table className="w-full text-sm">
          <thead className="bg-[#1D1F23] text-xs text-neutral-400">
            <tr>
              <th className="text-left px-3 py-3">Barbeiro</th>
              <th className="text-right px-3 py-3" title="Dias com atendimento finalizado">Dias trab.</th>
              <th className="text-right px-3 py-3" title="Dias de segunda a sábado sem atendimento">Folgas</th>
              <th className="text-right px-3 py-3">Com. serviços</th>
              <th className="text-right px-3 py-3">Com. produtos</th>
              <th className="text-right px-3 py-3">Fichas</th>
              <th className="text-right px-3 py-3">Repasse</th>
              <th className="text-right px-3 py-3">Vales</th>
              <th className="text-right px-3 py-3">A receber</th>
              <th className="px-3 py-3" />
            </tr>
          </thead>
          <tbody>
            {data.barbeiros.map((b) => (
              <React.Fragment key={b.barber_id}>
                <tr className="border-t border-white/5">
                  <td className="px-3 py-3">
                    <button onClick={() => setAberto(aberto === b.barber_id ? null : b.barber_id)} className="flex items-center gap-3 text-left">
                      <Avatar name={b.barber_name} photo={b.photo} size={32} />
                      <span>{b.barber_name}<span className="block text-[11px] text-neutral-500">{b.unit_name || "-"}</span></span>
                      {aberto === b.barber_id ? <ChevronUp size={14} className="text-neutral-500" /> : <ChevronDown size={14} className="text-neutral-500" />}
                    </button>
                  </td>
                  <td className="px-3 py-3 text-right font-display text-lg">{b.dias_trabalhados}</td>
                  <td className="px-3 py-3 text-right text-neutral-400">{b.folgas}</td>
                  <td className="px-3 py-3 text-right">{BRL(b.comissao_servicos)}</td>
                  <td className="px-3 py-3 text-right">{BRL(b.comissao_produtos)}</td>
                  <td className="px-3 py-3 text-right">{b.fichas}</td>
                  <td className="px-3 py-3 text-right">{BRL(b.repasse_fichas)}</td>
                  <td className="px-3 py-3 text-right text-amber-300">{b.vales > 0 ? `- ${BRL(b.vales)}` : "-"}</td>
                  <td className={`px-3 py-3 text-right font-display text-lg ${b.total < 0 ? "text-red-400" : "text-emerald-300"}`}>{BRL(b.total)}</td>
                  <td className="px-3 py-3 text-right">
                    <button onClick={() => baixar(b)} disabled={!!baixando} title={`PDF só do ${b.barber_name}`}
                      className="text-neutral-400 hover:text-brand disabled:opacity-40"><FileDown size={16} /></button>
                  </td>
                </tr>
                {aberto === b.barber_id && (
                  <tr className="bg-[#1D1F23]/60">
                    <td colSpan={10} className="px-4 py-3 text-xs text-neutral-300 space-y-1">
                      <div><span className="text-neutral-500">Entradas:</span> {BRL(b.comissao_servicos)} serviços ({b.commission_pct.toFixed(0)}% de {BRL(b.receita_servicos)}) + {BRL(b.comissao_produtos)} produtos + {b.fichas} fichas × {BRL(data.valor_ficha)} = <strong>{BRL(b.entradas)}</strong></div>
                      <div><span className="text-neutral-500">Saídas (vales):</span> {b.lista_vales.length ? b.lista_vales.map((v) => `${dBR(v.data)} ${BRL(v.valor)}`).join(" · ") : "nenhum"}</div>
                      <div><span className="text-neutral-500">Trabalhou ({b.dias_trabalhados}):</span> {b.datas_trabalhadas.map(comDia).join(", ") || "-"}</div>
                      <div><span className="text-neutral-500">Folgou ({b.folgas}):</span> {b.datas_folga.map(comDia).join(", ") || "-"}</div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
            {data.barbeiros.length === 0 && <tr><td colSpan={10} className="text-center text-neutral-500 py-6">Nenhum barbeiro neste fechamento.</td></tr>}
          </tbody>
          {data.barbeiros.length > 0 && (
            <tfoot><tr className="border-t border-white/10">
              <td className="px-3 py-3" colSpan={3}>Total</td>
              <td className="px-3 py-3 text-right">{BRL(t.comissao_servicos)}</td>
              <td className="px-3 py-3 text-right">{BRL(t.comissao_produtos)}</td>
              <td className="px-3 py-3 text-right">{t.fichas}</td>
              <td className="px-3 py-3 text-right">{BRL(t.repasse_fichas)}</td>
              <td className="px-3 py-3 text-right text-amber-300">- {BRL(t.vales)}</td>
              <td className="px-3 py-3 text-right text-emerald-300">{BRL(t.total)}</td><td />
            </tr></tfoot>
          )}
        </table>
      </div>
      <div className="text-xs text-neutral-500">
        A receber = comissão de serviços + comissão de produtos + repasse das fichas − vales. Dias trabalhados são os dias com atendimento finalizado;
        os outros dias de segunda a sábado (até hoje) contam como folga. O PDF traz o resumo da equipe e uma página detalhada para cada barbeiro.
      </div>
    </div>
  );
}
