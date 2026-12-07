import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { X } from "lucide-react";

/** Cliente agendou com "qualquer barbeiro": na confirmação de presença, escolhe quem vai atender. */
export default function CheckinBarber({ appt, onClose, onDone }) {
  const [barbers, setBarbers] = useState([]);
  const [sel, setSel] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.get("/barbers", { params: { unit_id: appt.unit_id } })
      .then(r => setBarbers((r.data || []).filter(b => b.atende_no_dia !== false))).catch(() => {});
  }, [appt.unit_id]);
  const confirmar = async () => {
    if (!sel) { toast.error("Escolha o barbeiro"); return; }
    setBusy(true);
    try {
      await api.post(`/appointments/${appt.id}/checkin`, { barber_id: sel });
      const b = barbers.find(x => x.id === sel);
      toast.success(`${(appt.user_name || "").split(" ")[0]} está na fila de ${b?.name || "barbeiro"}`);
      onDone && onDone();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-[80] bg-black/75 flex items-start justify-center p-4 overflow-y-auto" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} className="w-full max-w-md border border-white/10 bg-[#141518] p-6 space-y-4 my-10 text-left">
        <div className="flex items-start justify-between">
          <div>
            <div className="font-display text-xl">Quem vai atender?</div>
            <div className="text-sm text-neutral-400">{appt.user_name} agendou {appt.time} com qualquer barbeiro.</div>
          </div>
          <button onClick={onClose} className="text-neutral-400 hover:text-white"><X /></button>
        </div>
        <div className="grid gap-2">
          {barbers.map(b => (
            <button key={b.id} onClick={() => setSel(b.id)}
              className={`py-3 px-4 border text-left text-sm ${sel === b.id ? "border-brand text-brand bg-brand/10" : "border-white/10 text-neutral-200"}`}>{b.name}</button>
          ))}
          {barbers.length === 0 && <div className="text-sm text-neutral-500">Carregando barbeiros…</div>}
        </div>
        <button onClick={confirmar} disabled={busy || !sel} className="btn-gold w-full py-3 rounded-full text-sm disabled:opacity-50">
          {busy ? "Confirmando…" : "Confirmar presença"}
        </button>
      </div>
    </div>
  );
}
