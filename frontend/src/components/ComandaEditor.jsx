import React, { useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Pencil, Trash2, Plus } from "lucide-react";
import { combina } from "../lib/busca";

const BRL = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Recepção/master: editar a comanda (tirar/incluir serviços e produtos) e excluir a comanda.
 *  Ao excluir, o número fica livre e o próximo lançamento usa o mesmo número. */
export default function ComandaEditor({ comanda: c, onDone }) {
  const [open, setOpen] = useState(false);
  const [svcs, setSvcs] = useState([]);
  const [prods, setProds] = useState([]);
  const [svc, setSvc] = useState("");
  const [prod, setProd] = useState("");
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [buscaProd, setBuscaProd] = useState("");

  const openEdit = async () => {
    setOpen(o => !o);
    if (open) return;
    try {
      const [s, p] = await Promise.all([
        api.get(`/clients/${c.user_id}/services`),
        api.get("/inventory", { params: { unit_id: c.unit_id } }).catch(() => ({ data: [] })),   // sem estoque no plano: só serviços
      ]);
      setSvcs(Array.isArray(s.data) ? s.data : (s.data.services || []));
      setProds((p.data || []).filter(x => Number(x.sale_price) > 0));
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const run = async (fn, ok) => {
    setBusy(true);
    try { await fn(); if (ok) toast.success(ok); onDone && onDone(); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(false); }
  };
  const addSvc = () => svc && run(() => api.post(`/comandas/${c.id}/items`, { kind: "service", ref_id: svc, qty: 1 }), "Serviço incluído").then(() => setSvc(""));
  const addProd = () => prod && run(() => api.post(`/comandas/${c.id}/items`, { kind: "product", ref_id: prod, qty: Number(qty) || 1 }), "Produto incluído").then(() => { setProd(""); setQty(1); });
  const delItem = (i) => window.confirm(`Tirar ${i.name} da comanda?`) && run(() => api.delete(`/comandas/${c.id}/items/${i.id}`), "Item retirado");
  const delComanda = () => window.confirm(c.status === "paid"
    ? `Desfazer a comanda #${c.number} de ${c.user_name} (coberta pelo plano)? O agendamento volta para Confirmar presença, o cliente sai da fila e o uso do plano é devolvido.`
    : `Excluir a comanda #${c.number} de ${c.user_name}? O cliente sai da fila e o número #${c.number} fica livre para o próximo lançamento.`)
    && run(() => api.post(`/comandas/${c.id}/delete`), `Comanda #${c.number} excluída`);

  return (
    <div className="space-y-2">
      <div className="flex gap-4 justify-center text-xs">
        <button onClick={openEdit} data-testid={`edit-comanda-${c.id}`} className="text-neutral-300 hover:text-white inline-flex items-center gap-1">
          <Pencil size={12} /> {open ? "Fechar edição" : "Editar comanda"}
        </button>
        <button onClick={delComanda} disabled={busy} data-testid={`delete-comanda-${c.id}`} className="text-red-300 hover:text-red-200 inline-flex items-center gap-1">
          <Trash2 size={12} /> {c.status === "paid" ? "Desfazer (concluído por engano)" : "Excluir comanda"}
        </button>
      </div>
      {open && (
        <div className="border border-white/10 rounded p-3 space-y-3 text-sm">
          <div className="space-y-1">
            {(c.items || []).map(i => (
              <div key={i.id} className="flex items-center justify-between gap-2">
                <span>{i.qty > 1 ? `${i.qty}x ` : ""}{i.name}{i.included ? " · plano" : ""}</span>
                <span className="flex items-center gap-3">
                  <span className="text-neutral-400">{BRL(Number(i.price) * (Number(i.qty) || 1))}</span>
                  <button onClick={() => delItem(i)} disabled={busy} className="text-red-300 hover:text-red-200"><Trash2 size={14} /></button>
                </span>
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <select value={svc} onChange={e => setSvc(e.target.value)} className="input-dark flex-1 px-3 py-2 rounded">
              <option value="">Incluir serviço…</option>
              {svcs.map(s => <option key={s.id} value={s.id}>{s.name} · {s.included ? "sem custo (plano)" : BRL(s.price)}</option>)}
            </select>
            <button onClick={addSvc} disabled={busy || !svc} className="px-3 rounded border border-white/10 text-brand disabled:opacity-40"><Plus size={14} /></button>
          </div>
          <input value={buscaProd} onChange={e => setBuscaProd(e.target.value)} placeholder="Pesquisar produto…"
            className="input-dark w-full px-3 py-2 rounded" />
          <div className="flex gap-2">
            <select value={prod} onChange={e => setProd(e.target.value)} className="input-dark flex-1 px-3 py-2 rounded">
              <option value="">Incluir produto…</option>
              {prods.filter(p => p.id === prod || combina(p.name, buscaProd)).map(p => <option key={p.id} value={p.id} disabled={!(p.quantity > 0)}>{p.name} · {BRL(p.sale_price)} · estoque {p.quantity}</option>)}
            </select>
            <input type="number" min="1" value={qty} onChange={e => setQty(e.target.value)} className="input-dark w-16 px-2 py-2 rounded text-center" />
            <button onClick={addProd} disabled={busy || !prod} className="px-3 rounded border border-white/10 text-brand disabled:opacity-40"><Plus size={14} /></button>
          </div>
        </div>
      )}
    </div>
  );
}
