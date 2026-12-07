import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { X, UserPlus } from "lucide-react";
import ClientDataFields, { EMPTY_CLIENT } from "./ClientDataFields";
import { tenantNow } from "../contexts/TenantContext";

const inp = "input-dark w-full px-3 py-2 rounded text-sm";
const novo = () => ({
  ...EMPTY_CLIENT, email: "", password: "",
  address: { ...EMPTY_CLIENT.address, city: tenantNow().city || "", state: "" },
  plan_id: "", price: "", due_date: "", billing_type: "Manual",
});

export default function NewClientModal({ onClose, onCreated }) {
  const [f, setF] = useState(novo);
  const [plans, setPlans] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.get("/plans").then(r => setPlans(r.data)).catch(() => {}); }, []);

  const set = (k) => (e) => {
    const v = e.target.value;
    if (k === "plan_id") {
      const p = plans.find(x => x.id === v);
      setF({ ...f, plan_id: v, price: p ? p.price : "" });
    } else setF({ ...f, [k]: v });
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/clients", {
        ...f, plan_id: f.plan_id || null,
        price: f.price === "" ? null : Number(f.price), due_date: f.due_date || null,
      });
      toast.success("Cliente cadastrado. No primeiro acesso ele vai trocar a senha.");
      onCreated && onCreated();
      onClose();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail) || "Erro ao cadastrar"); }
    finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/70 flex items-start justify-center p-4 overflow-y-auto" onClick={onClose}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()} data-testid="new-client"
        className="w-full max-w-2xl border border-white/10 bg-[#141518] p-6 space-y-5 my-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2"><UserPlus size={18} className="text-brand" /><span className="font-display text-2xl">Novo cliente</span></div>
          <button type="button" onClick={onClose} className="text-neutral-400 hover:text-white"><X /></button>
        </div>

        <ClientDataFields value={f} onChange={setF} inputClass={inp + " mt-1"} />
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="text-xs text-neutral-400">E-mail *
            <input required type="email" value={f.email} onChange={set("email")} className={inp + " mt-1"} />
          </label>
          <label className="text-xs text-neutral-400">Senha provisória * (troca no 1º acesso)
            <input required minLength={8} value={f.password} onChange={set("password")} className={inp + " mt-1"} />
          </label>
        </div>

        <div className="border-t border-white/5 pt-4">
          <div className="label-eyebrow mb-3">Plano (opcional)</div>
          <div className="grid sm:grid-cols-2 gap-3">
            <select value={f.plan_id} onChange={set("plan_id")} className={inp}>
              <option value="">Sem plano</option>
              {plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {f.plan_id && <>
              <input type="number" step="0.01" min="0" placeholder="Valor (R$)" value={f.price} onChange={set("price")} className={inp} />
              <label className="text-xs text-neutral-400">Vencimento
                <input type="date" value={f.due_date} onChange={set("due_date")} className={inp + " mt-1"} />
              </label>
              <label className="text-xs text-neutral-400">Tipo de cobrança
                <select value={f.billing_type} onChange={set("billing_type")} className={inp + " mt-1"}>
                  {["Manual", "Site-Pix", "Site-Crédito"].map(b => <option key={b}>{b}</option>)}
                </select>
              </label>
            </>}
          </div>
        </div>

        <button disabled={busy} className="btn-gold w-full py-3 rounded-full text-sm">
          {busy ? "Cadastrando…" : "Cadastrar cliente"}
        </button>
      </form>
    </div>
  );
}
