import React, { useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Pencil, Trash2, X } from "lucide-react";

const BRL = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Recepção/master na fila: editar os serviços de quem aguarda e excluir o lançamento
 *  (se já virou comanda, a comanda é excluída e o número fica livre para o próximo lançamento). */
export default function QueueEntryActions({ q, onDone }) {
  const [editing, setEditing] = useState(false);
  const [svcs, setSvcs] = useState([]);
  const [sel, setSel] = useState([]);
  const [busy, setBusy] = useState(false);

  const openEdit = async () => {
    try {
      const { data } = await api.get(`/clients/${q.user_id}/services`);
      setSvcs(Array.isArray(data) ? data : (data.services || []));
      setSel((q.items || []).map(i => i.id).filter(Boolean).length ? (q.items || []).map(i => i.id) : [q.service_id]);
      setEditing(true);
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const toggle = (id) => setSel(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));
  const save = async () => {
    if (!sel.length) { toast.error("Escolha pelo menos um serviço"); return; }
    setBusy(true);
    try { await api.post(`/queue/${q.id}/services`, { service_ids: sel }); toast.success("Serviços atualizados"); setEditing(false); onDone && onDone(); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    const nome = (q.user_name || "").split(" ")[0];
    const msg = q.comanda_id
      ? `Excluir a comanda de ${nome}? Ele sai da fila e o número da comanda fica livre para o próximo lançamento.`
      : `Tirar ${nome} da fila?`;
    if (!window.confirm(msg)) return;
    setBusy(true);
    try {
      if (q.comanda_id) await api.post(`/comandas/${q.comanda_id}/delete`);
      else await api.delete(`/queue/${q.id}`);
      toast.success(q.comanda_id ? "Comanda excluída" : "Removido da fila");
      onDone && onDone();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(false); }
  };

  return (
    <>
      <div className="flex gap-3">
        {q.status === "waiting" && !q.comanda_id && (
          <button onClick={openEdit} data-testid={`edit-${q.id}`} className="text-xs text-neutral-300 hover:text-white whitespace-nowrap">
            <Pencil size={12} className="inline -mt-0.5" /> Editar
          </button>
        )}
        <button onClick={remove} disabled={busy} data-testid={`remove-${q.id}`} className="text-xs text-red-300 hover:text-red-200 whitespace-nowrap">
          <Trash2 size={12} className="inline -mt-0.5" /> Excluir
        </button>
      </div>
      {editing && (
        <div className="fixed inset-0 z-[80] bg-black/75 flex items-start justify-center p-4 overflow-y-auto" onClick={() => setEditing(false)}>
          <div onClick={e => e.stopPropagation()} className="w-full max-w-md border border-white/10 bg-[#141518] p-6 space-y-4 my-10 text-left">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-display text-xl">Editar serviços</div>
                <div className="text-sm text-neutral-400">{q.user_name}</div>
              </div>
              <button onClick={() => setEditing(false)} className="text-neutral-400 hover:text-white"><X /></button>
            </div>
            <div className="space-y-1 max-h-[50vh] overflow-y-auto">
              {svcs.map(s => (
                <label key={s.id} className="flex items-center justify-between gap-3 py-1.5 text-sm cursor-pointer">
                  <span className="flex items-center gap-2">
                    <input type="checkbox" checked={sel.includes(s.id)} onChange={() => toggle(s.id)} />
                    {s.name}
                  </span>
                  <span className={s.included ? "text-emerald-400 text-xs" : "text-neutral-400 text-xs"}>
                    {s.included ? "sem custo (plano)" : (s.price !== undefined ? BRL(s.price) : "")}
                  </span>
                </label>
              ))}
            </div>
            <button onClick={save} disabled={busy} className="btn-gold w-full py-3 rounded-full text-sm disabled:opacity-50">
              {busy ? "Salvando…" : "Salvar serviços"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
