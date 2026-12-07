import React from "react";
import { Scissors, ShoppingBag } from "lucide-react";
import { METHOD_LABEL } from "../lib/dates";

// Lista de utilizações do cliente (atendimentos e compras) — usada no "Meu histórico" e no drill down da equipe.
export const BRL = (v) => `R$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;
const PAY = { ...METHOD_LABEL, pix: "Pix", credito: "Crédito", debito: "Débito", plano: "Plano", misto: "Misto" };
const dBR = (d) => { if (!d) return "-"; const [y, m, day] = d.split("-"); return `${day}/${m}/${y}`; };
const hm = (iso) => { if (!iso) return ""; const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };
const pay = (p) => (p || "").split("+").filter(Boolean).map(x => PAY[x] || x).join(" + ");

export const SITUACAO = {
  ativo: ["Ativo", "text-emerald-400 border-emerald-500/40"],
  pouco_ativo: ["Pouco ativo", "text-amber-300 border-amber-500/40"],
  inativo: ["Inativo", "text-red-300 border-red-500/40"],
  sem_uso: ["Sem utilização", "text-neutral-400 border-white/10"],
};

export function SituacaoBadge({ s }) {
  const [l, tone] = SITUACAO[s] || [s, ""];
  return <span className={`text-xs border px-2 py-1 whitespace-nowrap ${tone}`}>{l}</span>;
}

export default function UsageList({ itens, compact = false }) {
  if (!itens?.length) return <div className="text-sm text-neutral-500 py-4">Nenhuma utilização registrada.</div>;
  return (
    <div className="space-y-2">
      {itens.map((x, i) => (
        <div key={x.id} className={`border border-white/5 ${compact ? "bg-black/20 p-3" : "bg-[#1D1F23] p-4"} flex gap-3`}>
          <div className="text-neutral-500 text-xs w-6 text-right pt-0.5">{itens.length - i}</div>
          <div className="pt-0.5">{x.tipo === "Atendimento" ? <Scissors size={15} className="text-brand" /> : <ShoppingBag size={15} className="text-sky-300" />}</div>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap justify-between gap-2">
              <div className="text-sm font-medium">{dBR(x.date)} {hm(x.at) && <span className="text-neutral-500 font-normal">· {hm(x.at)}</span>}</div>
              <div className="text-sm">{BRL(x.valor)}</div>
            </div>
            <div className="text-[11px] text-neutral-500 mt-0.5">
              {x.tipo} · {x.origem}{x.numero ? ` · comanda #${x.numero}` : ""}{x.unidade ? ` · ${x.unidade}` : ""}{x.barbeiro ? ` · ${x.barbeiro}` : ""}{x.pagamento ? ` · ${pay(x.pagamento)}` : ""}
            </div>
            {x.servicos?.length > 0 && <div className="text-sm text-neutral-300 mt-1">{x.servicos.join(" + ")}</div>}
            {x.produtos?.length > 0 && <div className="text-xs text-neutral-400 mt-0.5">Produtos: {x.produtos.join(", ")}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}
