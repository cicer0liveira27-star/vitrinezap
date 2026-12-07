import React, { useEffect, useMemo, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { CalendarClock, X } from "lucide-react";

// Cliente remarca o próprio horário: escolhe outro dia e um dos horários livres (mesmo barbeiro e serviços).
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const dateBR = (d) => { if (!d) return "-"; const [y, m, day] = d.split("-"); return `${day}/${m}/${y}`; };

export default function RescheduleModal({ appt, onClose, onDone }) {
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; }), []);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [slots, setSlots] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const mainId = appt.service_id || appt.items?.[0]?.id;
  const extras = (appt.items || []).map(i => i.id).filter(id => id && id !== mainId);

  useEffect(() => {
    if (!date) return;
    setLoading(true); setTime("");
    api.get("/availability", { params: { barber_id: appt.barber_id || "any", service_id: mainId, date, extras: extras.join(","), unit_id: appt.unit_id } })
      .then(r => setSlots((r.data.slots || []).filter(t => !(date === appt.date && t === appt.time))))
      .catch(() => setSlots([]))
      .finally(() => setLoading(false));
    // eslint-disable-next-line
  }, [date]);

  const confirmar = async () => {
    setSaving(true);
    try {
      await api.post(`/appointments/${appt.id}/reschedule`, { date, time });
      toast.success(`Remarcado para ${dateBR(date)} às ${time}`);
      onDone();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-6" onClick={onClose}>
      <div className="w-full sm:max-w-lg bg-[#1D1F23] border border-white/10 p-6 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()} data-testid="reschedule-modal">
        <div className="flex items-center justify-between mb-1">
          <div className="flex items-center gap-2 text-brand"><CalendarClock size={16} /><span className="label-eyebrow">Remarcar horário</span></div>
          <button onClick={onClose} className="text-neutral-400 hover:text-white"><X size={18} /></button>
        </div>
        <div className="text-sm text-neutral-400 mb-5">
          {appt.service_name} · {appt.barber_id ? appt.barber_name : "barbeiro definido na chegada"} · {appt.unit_name}
          <div className="text-xs text-neutral-500 mt-1">Hoje está marcado para {dateBR(appt.date)} às {appt.time}</div>
        </div>

        <div className="label-eyebrow mb-2">Novo dia</div>
        <div className="flex gap-2 overflow-x-auto pb-2">
          {days.map(d => {
            const v = iso(d); const on = v === date;
            return (
              <button key={v} onClick={() => setDate(v)} data-testid={`resch-day-${v}`}
                className={`shrink-0 w-14 py-2 border text-center ${on ? "border-brand text-brand" : "border-white/10 text-neutral-300"}`}>
                <div className="text-xs">{SEMANA[d.getDay()]}</div>
                <div className="font-display text-lg">{String(d.getDate()).padStart(2, "0")}</div>
              </button>
            );
          })}
        </div>

        {date && (
          <div className="mt-4">
            <div className="label-eyebrow mb-2">Novo horário</div>
            {loading && <div className="text-sm text-brand animate-pulse">Carregando horários...</div>}
            {!loading && slots.length === 0 && <div className="text-sm text-neutral-500">Sem horários livres nesta data.</div>}
            {!loading && slots.length > 0 && (
              <div className="grid grid-cols-4 gap-2">
                {slots.map(t => (
                  <button key={t} onClick={() => setTime(t)} data-testid={`resch-slot-${t}`}
                    className={`py-2 border text-sm ${t === time ? "border-brand text-brand bg-brand/10" : "border-white/10 text-neutral-300"}`}>{t}</button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="text-[11px] text-neutral-500 mt-4">O pagamento e o que é incluso no plano continuam valendo no novo horário. O horário antigo fica livre para outra pessoa.</div>
        <button onClick={confirmar} disabled={!date || !time || saving} data-testid="resch-confirm"
          className="btn-gold w-full mt-4 py-3 rounded-full text-sm disabled:opacity-40">
          {saving ? "Remarcando..." : time ? `Remarcar para ${dateBR(date)} às ${time}` : "Escolha o dia e o horário"}
        </button>
      </div>
    </div>
  );
}
