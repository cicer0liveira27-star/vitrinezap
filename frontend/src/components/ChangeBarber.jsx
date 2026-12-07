import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { UserCog } from "lucide-react";

/**
 * Trocar o barbeiro do atendimento (ex.: chamou o cliente de outro barbeiro sem querer).
 * kind: "comanda" | "queue"; unitId: unidade do atendimento (só barbeiros dela aparecem).
 */
export default function ChangeBarber({ kind, id, unitId, current, onDone, className = "" }) {
  const [open, setOpen] = useState(false);
  const [barbers, setBarbers] = useState([]);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    api.get("/barbers", { params: unitId ? { unit_id: unitId } : {} })
      .then(r => setBarbers(r.data.filter(b => b.id !== current && b.atende_no_dia !== false))).catch(() => {});
  }, [open, unitId, current]);

  const save = async () => {
    if (!pick) return;
    setBusy(true);
    try {
      const url = kind === "comanda" ? `/comandas/${id}/barber` : `/queue/${id}/barber`;
      const { data } = await api.post(url, { barber_id: pick });
      toast.success(`Atendimento passado para ${barbers.find(b => b.id === pick)?.name}`);
      setOpen(false); setPick(""); onDone && onDone(data);
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(false); }
  };

  if (!open) return (
    <button type="button" onClick={() => setOpen(true)} data-testid={`change-barber-${id}`}
      className={`text-[11px] text-sky-300 hover:text-sky-200 inline-flex items-center gap-1 whitespace-nowrap ${className}`}>
      <UserCog size={12} /> Trocar barbeiro
    </button>
  );
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <select value={pick} onChange={e => setPick(e.target.value)} className="input-dark px-2 py-1.5 rounded text-xs">
        <option value="">Barbeiro certo…</option>
        {barbers.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
      <button disabled={!pick || busy} onClick={save} className="btn-gold px-3 py-1.5 rounded-full text-xs disabled:opacity-40">{busy ? "…" : "Trocar"}</button>
      <button onClick={() => setOpen(false)} className="text-[11px] text-neutral-500">cancelar</button>
    </div>
  );
}
