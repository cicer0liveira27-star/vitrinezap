import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { CalendarCheck, Users } from "lucide-react";

/** Painel (dono): liga/desliga o agendamento online por unidade. Desligado = a unidade atende só por fila. */
export default function UnitBooking() {
  const [units, setUnits] = useState([]);
  const [busy, setBusy] = useState("");
  const load = () => api.get("/units").then(r => setUnits(r.data || [])).catch(() => {});
  useEffect(() => { load(); }, []);
  const toggle = async (u) => {
    const liga = u.agendamento === false;
    if (!liga && !window.confirm(`Desligar o agendamento em ${u.name}? A unidade passa a atender só por fila. Os horários já agendados continuam valendo.`)) return;
    setBusy(u.id);
    try {
      await api.put(`/units/${u.id}/agendamento`, { agendamento: liga });
      toast.success(liga ? `${u.name}: agendamento ligado` : `${u.name}: agora só fila`);
      load();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(""); }
  };
  if (!units.length) return null;
  return (
    <div className="border border-white/5 bg-[#1D1F23] p-4 mb-6" data-testid="unit-booking">
      <div className="text-xs text-neutral-400 mb-3">Agendamento online por unidade</div>
      <div className="flex flex-wrap gap-3">
        {units.map(u => {
          const on = u.agendamento !== false;
          return (
            <div key={u.id} className="flex items-center gap-3 border border-white/10 px-3 py-2">
              <div>
                <div className="text-sm">{u.name}</div>
                <div className={`text-[11px] inline-flex items-center gap-1 ${on ? "text-emerald-400" : "text-amber-300"}`}>
                  {on ? <><CalendarCheck size={12}/> Agendamento + fila</> : <><Users size={12}/> Só fila</>}
                </div>
              </div>
              <button type="button" role="switch" aria-checked={on} disabled={busy === u.id} onClick={() => toggle(u)}
                data-testid={`unit-booking-${u.id}`} title={on ? "Desligar agendamento (só fila)" : "Ligar agendamento"}
                className={`relative w-11 h-6 rounded-full transition-colors disabled:opacity-50 ${on ? "bg-emerald-500/70" : "bg-white/15"}`}>
                <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${on ? "translate-x-5" : ""}`} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
