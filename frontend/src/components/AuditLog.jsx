import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { History, RotateCcw } from "lucide-react";

const LABEL = {
  mudar_papel: "Mudou papel", excluir_cliente: "Excluiu cliente", restaurar_cliente: "Restaurou cliente",
  remover_plano: "Removeu plano", editar_plano: "Editou plano", pagamento_plano: "Registrou pagamento de plano",
  excluir_lancamento: "Excluiu lançamento do caixa", importar_clientes: "Importou clientes", importar_equipe: "Importou equipe",
  senha_provisoria: "Gerou senha provisória", editar_barbeiro: "Editou barbeiro", excluir_barbeiro: "Excluiu barbeiro",
  correcao_vencimentos: "Correção automática de vencimentos",
};

// Histórico de alterações importantes (master). Cliente excluído pode ser restaurado.
export default function AuditLog() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const load = () => api.get("/admin/audit").then(r => setItems(r.data)).catch(() => {});
  useEffect(() => { if (open) load(); }, [open]);
  const restore = async (a) => {
    if (!window.confirm(`Restaurar o cadastro de ${a.target}?`)) return;
    try { await api.post(`/admin/audit/${a.id}/restore`); toast.success("Cliente restaurado"); load(); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const detail = (a) => {
    if (a.action === "mudar_papel") return `${a.target}: ${a.de} → ${a.para}`;
    if (a.action === "pagamento_plano") return `R$ ${Number(a.valor).toFixed(2)} (${a.forma}) · vencimento ${a.vencimento_antes} → ${a.vencimento_novo}`;
    if (a.action === "importar_clientes") return `${a.substituir ? "com substituição · " : ""}${JSON.stringify(a.resultado)}`;
    if (a.action === "correcao_vencimentos") return `${a.quantidade} plano(s) corrigido(s)`;
    return a.target || "";
  };
  return (
    <div className="border border-white/5 bg-[#1D1F23] p-5" data-testid="audit-log">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2 text-sm text-neutral-300 hover:text-white">
        <History size={15} className="text-brand" /> Histórico de alterações {open ? "▲" : "▼"}
      </button>
      {open && (
        <div className="mt-4 max-h-96 overflow-y-auto text-xs">
          {items.length === 0 && <div className="text-neutral-500">Nada registrado ainda (o histórico começa a partir desta versão).</div>}
          {items.map(a => (
            <div key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/5 py-2">
              <span className="text-neutral-500">{new Date(a.at).toLocaleString("pt-BR")}</span>
              <span className="text-neutral-200">{LABEL[a.action] || a.action}</span>
              <span className="text-neutral-400">{detail(a)}</span>
              <span className="text-neutral-600">{a.by_name || a.by || "sistema"}</span>
              {a.action === "excluir_cliente" && !a.restored && (
                <button onClick={() => restore(a)} className="text-brand inline-flex items-center gap-1"><RotateCcw size={11} /> Restaurar</button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
