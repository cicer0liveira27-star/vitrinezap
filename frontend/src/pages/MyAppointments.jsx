import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import { Calendar, Clock, Scissors, User, XCircle, CheckCircle2, MapPin, CalendarClock, UserCheck } from "lucide-react";
import { BRL } from "../components/PixBox";
import PayOnlineButton from "../components/PayOnlineButton";
import { useOnlinePay } from "../lib/infinitepay";
import { useAuth } from "../contexts/AuthContext";
import RescheduleModal from "../components/RescheduleModal";

const dateBR = (d) => { if (!d) return "-"; const [y,m,day] = d.split("-"); return `${day}/${m}/${y}`; };

export default function MyAppointments() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState([]);
  const { user } = useAuth();
  const onlinePay = useOnlinePay(user);
  const [resch, setResch] = useState(null);

  const load = async () => {
    try {
      const [{ data }, pend] = await Promise.all([
        api.get("/appointments/mine"),
        api.get("/me/pending").catch(() => ({ data: [] })),
      ]);
      setItems(data);
      setPending(pend.data || []);
    } catch { toast.error("Erro ao carregar agendamentos"); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const hojeISO = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const abreAs = (t) => { const [h, m] = (t || "00:00").split(":").map(Number); const x = h * 60 + m - 30; return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };
  const [confirmando, setConfirmando] = useState(null);
  const confirmarPresenca = async (a) => {
    setConfirmando(a.id);
    try { await api.post(`/appointments/${a.id}/confirmar-presenca`); toast.success("Presença confirmada! Você já está na fila com a tag de agendamento."); load(); }
    catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setConfirmando(null); }
  };
  const cancel = async (id) => {
    if (!window.confirm("Cancelar este agendamento?")) return;
    try { await api.delete(`/appointments/${id}`); toast.success("Cancelado"); load(); }
    catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };


  return (
    <div className="max-w-5xl mx-auto px-6 lg:px-10 py-16" data-testid="my-appointments-page">
      <div className="flex items-end justify-between mb-10 flex-wrap gap-4">
        <div>
          <div className="label-eyebrow mb-2">Minha área</div>
          <h1 className="font-display text-4xl sm:text-5xl">Meus <em className="text-brand not-italic">Horários</em></h1>
        </div>
        <Link to="/agendar" data-testid="mine-new-btn" className="btn-gold px-6 py-3 rounded-full text-sm">
          Novo Agendamento
        </Link>
      </div>

      {loading && <div className="text-sm text-brand animate-pulse">Carregando...</div>}
      {!loading && items.length === 0 && (
        <div data-testid="mine-empty" className="border border-white/5 bg-[#1D1F23] p-10 text-center">
          <p className="text-neutral-400">Você ainda não tem agendamentos.</p>
          <Link to="/agendar" className="inline-block mt-5 btn-ghost-gold px-6 py-3 rounded-full text-sm">
            Agendar agora
          </Link>
        </div>
      )}

      {pending.length > 0 && (
        <div className="border border-amber-500/40 bg-amber-500/5 p-6 mb-8" data-testid="mine-pending">
          <div className="label-eyebrow text-amber-300 mb-3">Pagamentos pendentes</div>
          <div className="space-y-3">
            {pending.map(p => {
              const key = `${p.kind}-${p.id}`;
              return (
                <div key={key} className="border-t border-white/5 pt-3 first:border-0 first:pt-0">
                  <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div>
                      <div className="text-neutral-200">{p.description}</div>
                      <div className="text-xs text-neutral-500">{dateBR(p.date)}{p.time ? ` · ${p.time}` : ""}{p.unit_name ? ` · ${p.unit_name}` : ""}
                        {p.payment_status === "informed" && " · pagamento informado, aguardando confirmação"}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-display text-xl text-brand">{BRL(p.amount)}</span>
                      {onlinePay && <PayOnlineButton kind={p.kind} id={p.id} label="Pagar (PIX ou cartão)" />}
                      {!onlinePay && <span className="text-xs text-neutral-400">Pague na recepção (maquininha ou dinheiro)</span>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="space-y-4" data-testid="mine-list">
        {items.map(a => {
          const canPay = ["confirmed", "aguardando_pagamento"].includes(a.status) && !a.paid && Number(a.service_price) > 0;
          return (
            <div key={a.id} data-testid={`appt-${a.id}`} className="border border-white/5 bg-[#1D1F23] p-6">
              <div className="grid sm:grid-cols-5 gap-4 text-sm">
                <Field icon={<MapPin size={14}/>} label="Unidade" value={a.unit_name || "-"} />
                <Field icon={<Scissors size={14}/>} label="Serviço" value={a.service_name} />
                <Field icon={<User size={14}/>} label="Barbeiro" value={a.barber_name} />
                <Field icon={<Calendar size={14}/>} label="Data" value={dateBR(a.date)} />
                <Field icon={<Clock size={14}/>} label="Horário" value={a.time} />
              </div>
              {a.rescheduled_from && a.status !== "cancelled" && (
                <div className="text-[11px] text-neutral-500 mt-3" data-testid={`rescheduled-${a.id}`}>
                  Remarcado · antes era {dateBR(a.rescheduled_from.date)} às {a.rescheduled_from.time}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3 mt-5 pt-4 border-t border-white/5">
                <div className="flex items-center gap-3">
                  <StatusBadge status={a.status} />
                  {a.status === "confirmed" && (a.checked_in_at || a.queue_id) && !a.comanda_id && (
                    <span className="text-xs px-2 py-1 border border-emerald-500/40 text-emerald-300">Presença confirmada · na fila</span>
                  )}
                  <PayBadge a={a} />
                  {Number(a.service_price) > 0 && <span className="text-sm text-neutral-400">{BRL(a.service_price)}</span>}
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  {canPay && onlinePay && <PayOnlineButton kind="appointment" id={a.id} label="Pagar (PIX ou cartão)" />}
                  {canPay && !onlinePay && <span className="text-xs text-neutral-400">Pague na recepção</span>}
                  {a.status === "confirmed" && !a.checked_in_at && !a.queue_id && !a.comanda_id && a.date === hojeISO && (
                    <button data-testid={`presenca-${a.id}`} onClick={() => confirmarPresenca(a)} disabled={confirmando === a.id}
                      title={`A confirmação abre às ${abreAs(a.time)} (30 minutos antes do horário)`}
                      className="btn-gold px-4 py-2 rounded-full text-xs inline-flex items-center gap-1 disabled:opacity-50">
                      <UserCheck size={14}/> {confirmando === a.id ? "Confirmando…" : `Confirmar presença (a partir das ${abreAs(a.time)})`}
                    </button>
                  )}
                  {a.status === "confirmed" && !a.comanda_id && (
                    <button data-testid={`reschedule-${a.id}`} onClick={() => setResch(a)}
                      className="text-xs text-brand hover:text-white flex items-center gap-1">
                      <CalendarClock size={14}/> Remarcar
                    </button>
                  )}
                  {["confirmed", "aguardando_pagamento"].includes(a.status) && !a.comanda_id && (
                    <button data-testid={`cancel-${a.id}`} onClick={() => cancel(a.id)}
                      className="text-xs text-neutral-400 hover:text-red-400 flex items-center gap-1">
                      <XCircle size={14}/> Cancelar
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {resch && <RescheduleModal appt={resch} onClose={() => setResch(null)} onDone={() => { setResch(null); load(); }} />}
    </div>
  );
}

function Field({ icon, label, value }) {
  return (
    <div>
      <div className="flex items-center gap-1.5 text-brand">{icon}<span className="label-eyebrow">{label}</span></div>
      <div className="mt-1 font-display text-lg">{value}</div>
    </div>
  );
}

function StatusBadge({ status }) {
  const map = {
    confirmed: { label: "Confirmado", cls: "border-brand/40 text-brand" },
    aguardando_pagamento: { label: "Aguardando pagamento", cls: "border-amber-500/40 text-amber-300" },
    cancelled: { label: "Cancelado", cls: "border-red-500/40 text-red-400" },
    completed: { label: "Concluído", cls: "border-emerald-500/40 text-emerald-400" },
  }[status] || { label: status, cls: "border-white/10 text-neutral-400" };
  return (
    <span className={`px-3 py-1 border text-xs ${map.cls}`}>
      {status === "completed" && <CheckCircle2 size={12} className="inline -mt-0.5 mr-1"/>}
      {map.label}
    </span>
  );
}

export function PayBadge({ a }) {
  const st = a.payment_status || (a.paid ? "paid" : "pending");
  const map = {
    free: ["Incluso no plano", "border-sky-400/40 text-sky-300"],
    paid: ["Pago", "border-emerald-500/40 text-emerald-400"],
    informed: ["Pagamento informado", "border-brand/40 text-brand"],
    pending: ["Pagar após atendimento", "border-amber-500/40 text-amber-300"],
  };
  const [label, cls] = a.paid && st !== "free" ? map.paid : (map[st] || map.pending);
  if (a.status === "cancelled") return null;
  return <span className={`text-xs px-2 py-1 border ${cls}`}>{label}</span>;
}
