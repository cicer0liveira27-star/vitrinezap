import React, { useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Percent } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";

/** Desconto na comanda (recepção/master), em R$ ou %, antes de receber. */
export default function ComandaDiscount({ comanda, onDone }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState("valor");
  const [v, setV] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const { user } = useAuth();
  const [authEmail, setAuthEmail] = useState(user?.email || "");
  const [pwd, setPwd] = useState("");
  const [askRemove, setAskRemove] = useState(false);
  const save = async (remove = false) => {
    const n = Number(String(v).replace(",", "."));
    if (!remove && !(n > 0)) { toast.error("Informe o valor do desconto"); return; }
    if (!pwd) { toast.error("Digite a senha do recepcionista ou master"); return; }
    const auth = { auth_email: authEmail.trim(), password: pwd };
    setBusy(true);
    try {
      await api.post(`/comandas/${comanda.id}/discount`, remove ? { amount: 0, ...auth } : (mode === "pct" ? { pct: n, reason, ...auth } : { amount: n, reason, ...auth }));
      toast.success(remove ? "Desconto removido" : "Desconto aplicado");
      setOpen(false); setAskRemove(false); setV(""); setReason(""); setPwd("");
      if (onDone) onDone();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(false); }
  };
  if (!open) return (
    <div className="flex gap-4 justify-center text-xs">
      <button onClick={() => setOpen(true)} data-testid={`discount-${comanda.id}`} className="text-sky-300 hover:text-sky-200 inline-flex items-center gap-1">
        <Percent size={12} /> {comanda.discount > 0 ? "Alterar desconto" : "Dar desconto"}
      </button>
      {comanda.discount > 0 && <button onClick={() => { setAskRemove(true); setOpen(true); }} className="text-red-300 hover:text-red-200">Remover desconto</button>}
    </div>
  );
  return (
    <div className="border border-white/10 rounded p-3 space-y-2 text-sm">
      {!askRemove && <>
      <div className="flex gap-2">
        {[["valor", "Em R$"], ["pct", "Em %"]].map(([k, l]) => (
          <button key={k} onClick={() => setMode(k)}
            className={`px-3 py-1 rounded-full text-xs border ${mode === k ? "border-brand text-brand" : "border-white/10 text-neutral-400"}`}>{l}</button>
        ))}
      </div>
      <input value={v} onChange={e => setV(e.target.value)} inputMode="decimal" autoFocus
        placeholder={mode === "pct" ? "Desconto em % (ex.: 10)" : "Desconto em R$ (ex.: 5,00)"} className="input-dark w-full px-3 py-2 rounded" />
      <input value={reason} onChange={e => setReason(e.target.value)} placeholder="Motivo (opcional)" className="input-dark w-full px-3 py-2 rounded" />
      </>}
      {askRemove && <div className="text-xs text-red-300">Remover o desconto desta comanda?</div>}
      <div className="text-xs text-neutral-500 pt-1">Autorização (recepcionista ou master)</div>
      <input value={authEmail} onChange={e => setAuthEmail(e.target.value)} placeholder="E-mail de quem autoriza" autoComplete="off" className="input-dark w-full px-3 py-2 rounded" />
      <input value={pwd} onChange={e => setPwd(e.target.value)} type="password" autoComplete="new-password" placeholder="Senha" className="input-dark w-full px-3 py-2 rounded" />
      <div className="flex gap-2">
        <button onClick={() => save(askRemove)} disabled={busy} className="btn-gold flex-1 py-2 rounded-full text-sm disabled:opacity-50">
          {busy ? "Salvando…" : askRemove ? "Remover desconto" : "Aplicar desconto"}
        </button>
        <button onClick={() => { setOpen(false); setAskRemove(false); setPwd(""); }} className="px-4 py-2 rounded-full text-xs border border-white/10 text-neutral-300">Cancelar</button>
      </div>
    </div>
  );
}
