import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { CalendarCheck, UserCheck, RefreshCw } from "lucide-react";
import BarberLinks from "./BarberLinks";
import PresencaWhatsApp from "./PresencaWhatsApp";

const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dBR = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
const ST = { confirmed: "Confirmado", completed: "Concluído", cancelled: "Cancelado" };

/** Barbeiro: quem agendou com ele. Quem confirma a presença é o próprio cliente (link por e-mail automático ou
 * WhatsApp); ao confirmar, ele entra na fila com a tag de agendamento. "Chegou sem confirmar" é só para quem já está aqui. */
export default function MyAgenda() {
  const [date, setDate] = useState(hoje());
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState(null);
  const load = async () => {
    try { const { data } = await api.get("/appointments", { params: date ? { date } : {} }); setItems(data || []); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); setItems([]); }
  };
  useEffect(() => { setItems(null); load(); /* eslint-disable-next-line */ }, [date]);
  useEffect(() => { const t = setInterval(load, 60000); return () => clearInterval(t); /* eslint-disable-next-line */ }, [date]);

  const checkin = async (a) => {
    if (!window.confirm(`${a.user_name} chegou sem confirmar pelo link? Use só se ele já estiver na unidade.`)) return;
    setBusy(a.id);
    try {
      await api.post(`/appointments/${a.id}/checkin`);
      toast.success(`${(a.user_name || "").split(" ")[0]} chegou: já está na sua fila como agendamento${a.barber_id ? "" : " (agora com você)"}`);
      load();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(null); }
  };

  const list = (items || []).filter(a => a.status !== "cancelled").sort((x, y) => (x.date + (x.time || "")).localeCompare(y.date + (y.time || "")));
  const isHoje = date === hoje();
  return (
    <div className="space-y-4" data-testid="my-agenda">
      <BarberLinks proprio />
      <div className="flex flex-wrap gap-2 items-center">
        <input type="date" value={date} onChange={e => setDate(e.target.value)} className="input-dark px-3 py-2 rounded text-sm" />
        <button onClick={() => setDate(hoje())} className={`px-4 py-2 rounded-full text-xs border ${isHoje ? "border-brand text-brand" : "border-white/10 text-neutral-300"}`}>Hoje</button>
        <button onClick={() => setDate("")} className={`px-4 py-2 rounded-full text-xs border ${!date ?"border-brand text-brand" : "border-white/10 text-neutral-300"}`}>Todas as datas</button>
        <button onClick={load} className="ml-auto text-neutral-400 hover:text-white"><RefreshCw size={16} /></button>
      </div>
      {items === null && <div className="text-sm text-brand animate-pulse">Carregando…</div>}
      {items !== null && !list.length && (
        <div className="text-sm text-neutral-500 border border-dashed border-white/10 p-6 text-center">Nenhum agendamento {isHoje ? "para hoje" : date ? `em ${dBR(date)}` : ""}.</div>
      )}
      <div className="space-y-3">
        {list.map(a => {
          const podeConfirmar = a.status === "confirmed" && a.date === hoje() && !a.queue_id && !a.comanda_id;
          return (
            <div key={a.id} className="border border-white/5 bg-[#1D1F23] p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="font-display text-2xl text-brand w-16">{a.time}</div>
                <div>
                  <div className="font-medium">{a.user_name}</div>
                  {!a.barber_id && <div className="text-xs text-sky-300">Qualquer barbeiro · quem chamar na fila atende</div>}
                  <div className="text-xs text-neutral-400">{a.service_name}{!isHoje || !date ? ` · ${dBR(a.date)}` : ""} · {a.unit_name}</div>
                </div>
              </div>
              <div className="text-right">
                {a.status === "confirmed" && !a.queue_id && !a.comanda_id && a.date >= hoje() && (
                  <div className="flex flex-col items-end gap-1">
                    <span className="text-xs text-amber-300">Aguardando o cliente confirmar</span>
                    <PresencaWhatsApp a={a} />
                  </div>
                )}
                {podeConfirmar && (
                  <button onClick={() => checkin(a)} disabled={busy === a.id} data-testid={`agenda-checkin-${a.id}`}
                    className="mt-1 text-xs text-neutral-400 hover:text-white inline-flex items-center gap-1 disabled:opacity-50">
                    <UserCheck size={13} /> {busy === a.id ? "Confirmando…" : "Chegou sem confirmar"}
                  </button>
                )}
                {a.status === "confirmed" && (a.queue_id || a.comanda_id) && (
                  <span className="text-xs text-emerald-400 inline-flex items-center gap-1"><CalendarCheck size={13} /> Na fila (agendamento)</span>
                )}
                {!(a.status === "confirmed" && a.date >= hoje()) && !(a.queue_id || a.comanda_id) && (
                  <span className="text-xs text-neutral-400">{ST[a.status] || a.status}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
