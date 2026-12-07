import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, formatApiError } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";
import { useTenant, waLink } from "../contexts/TenantContext";
import { toast } from "sonner";
import PayOnlineButton from "../components/PayOnlineButton";
import { payOnline, useOnlinePay } from "../lib/infinitepay";
import { Check, ChevronRight, ChevronLeft, Calendar as CalIcon, Clock, Scissors, User, MapPin } from "lucide-react";

const STEPS = ["Unidade", "Serviço", "Dia", "Barbeiro & Horário", "Confirmar"];

function formatDateBR(d) {
  if (!d) return "";
  const [y, m, day] = d.split("-");
  return `${day}/${m}/${y}`;
}

// Data no fuso do navegador (toISOString usa UTC e, depois das 21h em Recife,
// fazia o dia clicado ser enviado como o dia seguinte).
function localISO(d) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const DRAFT_KEY = "bdl_booking_draft";
function readDraft() {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function nextDays(count = 14) {
  const out = []; const now = new Date();
  for (let i = 0; i < count; i++) {
    const d = new Date(now); d.setDate(now.getDate() + i);
    const iso = localISO(d);
    out.push({
      iso,
      weekdayLabel: d.toLocaleDateString("pt-BR", { weekday: "short" }),
      dayLabel: d.getDate().toString().padStart(2, "0"),
      monthLabel: d.toLocaleDateString("pt-BR", { month: "short" }),
    });
  }
  return out;
}

export default function Schedule() {
  const { user, ready } = useAuth();
  const { tenant } = useTenant();
  const onlinePay = useOnlinePay(user);
  const navigate = useNavigate();
  const [sp] = useSearchParams();
  // Se o cliente precisou entrar/criar conta no meio do agendamento, retoma de onde parou.
  const [draft] = useState(readDraft);
  // Link do barbeiro (/b/<nome>) chega com ?unit=&barbeiro=: já começa no serviço, com o barbeiro escolhido
  const fixoParam = sp.get("barbeiro") || "";
  const [step, setStep] = useState(draft ? 4 : (fixoParam && sp.get("unit") ? 1 : 0));
  const [units, setUnits] = useState([]);
  const [services, setServices] = useState([]);
  const [barbers, setBarbers] = useState([]);
  const [unitId, setUnitId] = useState(draft?.unitId || sp.get("unit") || "");
  const [serviceId, setServiceId] = useState(draft?.serviceId || "");
  const [extraIds, setExtraIds] = useState(draft?.extraIds || []);
  const [pricing, setPricing] = useState(null); // preços do cliente (plano)
  const [barberId, setBarberId] = useState(draft?.barberId || fixoParam);
  const [date, setDate] = useState(draft?.date || "");
  const [time, setTime] = useState(draft?.time || "");
  const [slots, setSlots] = useState([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [booked, setBooked] = useState(null);

  const days = useMemo(() => nextDays(14), []);
  // dia em que o barbeiro atende: tem horário nesse dia da semana e, hoje, não está de folga
  const atendeNoDia = (b, iso) => {
    if (!b) return false;
    const wd = (new Date(`${iso}T12:00:00`).getDay() + 6) % 7;   // 0 = segunda, como no sistema
    if (iso === days[0]?.iso) return b.atende_no_dia !== false;
    return !!String((b.schedule || {})[String(wd)] || "").trim();
  };
  const [overdue, setOverdue] = useState(false);
  // Agendar sem pagar só para quem tem plano em dia; os demais pagam na hora
  const [regra, setRegra] = useState(null);
  useEffect(() => {
    if (!user) { setRegra(null); return; }
    api.get("/me/agendamento-regra", { params: date ? { date } : {} }).then(r => setRegra(r.data)).catch(() => setRegra(null));
  }, [user, date]);
  const pagaNaHora = !!regra && !regra.sem_pagar;
  const podePagarDepois = regra?.sem_pagar === true;   // só plano em dia; enquanto carrega, não mostra
  useEffect(() => {
    if (!user || ["master", "admin", "barbeiro", "recepcionista"].includes(user.role)) { setOverdue(false); return; }
    api.get("/me/subscription").then(r => setOverdue(r.data?.subscription?.status === "atrasado")).catch(() => {});
  }, [user]);
  const unit = units.find(u => u.id === unitId);
  const priceOf = (s) => (pricing?.prices?.[s.id]?.price ?? s.price);
  const includedOf = (s) => !!pricing?.prices?.[s.id]?.included;
  const visibleServices = services.filter(s => pricing?.prices?.[s.id] ? pricing.prices[s.id].visible : true);
  const chosen = [serviceId, ...extraIds].filter(Boolean).map(id => services.find(s => s.id === id)).filter(Boolean);
  const mainId = serviceId || extraIds[0] || "";
  const restExtras = (serviceId ? extraIds : extraIds.slice(1));
  const total = chosen.reduce((a, s) => a + Number(priceOf(s) || 0), 0);
  const totalMin = chosen.reduce((a, s) => a + Number(s.duration_min || 0), 0);
  const toggleExtra = (id) => { setExtraIds(x => x.includes(id) ? x.filter(i => i !== id) : [...x, id]); setTime(""); };
  const barber = barbers.find(b => b.id === barberId);
  const fixo = !!fixoParam && barberId === fixoParam;   // veio pelo link do barbeiro: pula a etapa "Barbeiro"
  // o dia vem antes do barbeiro: só aparecem os dias com alguém atendendo (pelo link, os dias do barbeiro)
  const diasVisiveis = days.filter(d => fixo ? atendeNoDia(barber, d.iso) : barbers.some(b => atendeNoDia(b, d.iso)));
  const barbeirosDoDia = date ? barbers.filter(b => atendeNoDia(b, date)) : [];
  const dataBR = (iso) => iso ? new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" }) : "";
  useEffect(() => {   // trocou o dia: barbeiro que não atende nesse dia sai da escolha
    if (date && barberId && barberId !== "any" && barbers.length && !barbers.some(b => b.id === barberId && atendeNoDia(b, date))) {
      if (!fixo) setBarberId("");
      setTime("");
    }
    /* eslint-disable-next-line */
  }, [date, barbers]);

  useEffect(() => {
    (async () => {
      try {
        const [u, s] = await Promise.all([api.get("/units"), api.get("/services")]);
        setUnits(u.data); setServices(s.data);
      } catch { toast.error("Erro ao carregar dados"); }
    })();
  }, []);

  useEffect(() => {
    if (!user) { setPricing(null); return; }
    api.get("/me/service-prices", { params: date ? { date } : {} }).then(r => setPricing(r.data)).catch(() => setPricing(null));
  }, [user, date]);

  useEffect(() => {
    if (!unitId) { setBarbers([]); setBarberId(""); return; }
    (async () => {
      try {
        const { data: todos } = await api.get("/barbers", { params: { unit_id: unitId } });
        const data = todos.filter(b => b.tem_horario !== false);   // escala zerada: não aparece para agendar
        setBarbers(data);
        // trocou para uma unidade onde o barbeiro do link não atende: o cliente escolhe outro
        if (fixoParam && !data.some(b => b.id === fixoParam)) setBarberId(cur => (cur === fixoParam ? "" : cur));
      }
      catch { setBarbers([]); }
    })();
  }, [unitId]);

  useEffect(() => {
    if (!barberId || !mainId || !date) { setSlots([]); return; }
    (async () => {
      setLoadingSlots(true);
      try {
        const { data } = await api.get("/availability", {
          params: { barber_id: barberId, service_id: mainId, date, extras: restExtras.join(","), unit_id: unitId }
        });
        setSlots(data.slots || []);
      } catch { setSlots([]); }
      finally { setLoadingSlots(false); }
    })();
    // eslint-disable-next-line
  }, [barberId, mainId, date, extraIds.join(",")]);

  const soFila = (id) => units.find(u => u.id === id)?.agendamento === false;
  useEffect(() => {
    if (unitId && units.length && (soFila(unitId) || !units.some(u => u.id === unitId))) { setUnitId(""); setStep(0); }
    /* eslint-disable-next-line */
  }, [units]);
  const canNext = () => {
    if (step === 0) return !!unitId && !soFila(unitId);
    if (step === 1) return !!mainId;
    if (step === 2) return !!date;
    if (step === 3) return !!barberId && !!time;
    return true;
  };
  const next = () => canNext() && setStep(s => Math.min(s + 1, STEPS.length - 1));
  const back = () => setStep(s => Math.max(s - 1, 0));
  const outroBarbeiro = () => { setBarberId(""); setTime(""); if (step > 3) setStep(3); };

  const confirm = async (payment_choice = "after") => {
    if (!user) {
      try {
        sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ unitId, serviceId, extraIds, barberId, date, time }));
      } catch { /* sem storage: o cliente refaz a escolha */ }
      navigate("/login", { state: { from: "/agendar" } });
      return;
    }
    setSubmitting(true);
    try {
      const { data: appt } = await api.post("/appointments", {
        service_id: mainId, extra_ids: restExtras, barber_id: barberId === "any" ? null : barberId, unit_id: unitId, date, time, payment_choice,
      });
      try { sessionStorage.removeItem(DRAFT_KEY); } catch {}
      toast.success(appt.status === "aguardando_pagamento" ? "Horário reservado: falta o pagamento" : "Agendamento confirmado!");
      setBooked(appt);
      if (payment_choice === "online" && Number(appt.service_price) > 0) {
        toast.message("Abrindo o pagamento seguro…");
        await payOnline("appointment", appt.id);
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || "Erro ao agendar");
    } finally { setSubmitting(false); }
  };

  if (booked) {
    const reserva = booked.status === "aguardando_pagamento";
    return (
      <div className="max-w-3xl mx-auto px-6 lg:px-10 py-16" data-testid="schedule-done">
        <div className="label-eyebrow mb-3">{reserva ? "Horário reservado" : "Agendamento confirmado"}</div>
        <h1 className="font-display text-4xl mb-3">{reserva ? "Falta só o pagamento" : "Tudo certo, até lá!"}</h1>
        <p className="text-neutral-400 mb-8">
          {booked.service_name} {booked.barber_id ? `com ${booked.barber_name}` : "(barbeiro definido na chegada)"} · {formatDateBR(booked.date)} às {booked.time} · {booked.unit_name}
        </p>
        {reserva && (
          <div className="border border-amber-500/40 bg-amber-500/5 p-6" data-testid="reserva-pagar">
            <div className="label-eyebrow text-amber-300 mb-2">Pague para confirmar · {BRLs(booked.service_price)}</div>
            <div className="text-sm text-neutral-300">
              Seu horário fica reservado por {regra?.reserva_min || 15} minutos. Assim que o pagamento (PIX ou cartão) for aprovado, o agendamento é confirmado.
              Sem o pagamento, o horário volta a ficar livre.
            </div>
            <PayOnlineButton kind="appointment" id={booked.id} label="Pagar agora (PIX ou cartão)" className="mt-4" />
          </div>
        )}
        {booked.payment_status === "free" && (
          <div className="border border-emerald-500/40 bg-emerald-500/5 p-5 text-sm text-emerald-300">Incluso no seu plano. Nada a pagar.</div>
        )}
        {booked.payment_status === "informed" && (
          <div className="border border-emerald-500/40 bg-emerald-500/5 p-5 text-sm text-emerald-300">
            Pagamento por PIX informado ({BRLs(booked.service_price)}). A recepção confirma o recebimento.
          </div>
        )}
        {booked.payment_status === "pending" && !reserva && (
          <div className="border border-white/5 bg-[#1D1F23] p-6">
            <div className="label-eyebrow mb-4">Pagar após o atendimento · {BRLs(booked.service_price)}</div>
            <div className="text-sm text-neutral-400">Você paga na barbearia depois do atendimento. Se preferir adiantar, o pagamento fica disponível em Meus Horários.</div>
            {onlinePay && <PayOnlineButton kind="appointment" id={booked.id} label="Pagar agora (PIX ou cartão)" className="mt-4" />}
          </div>
        )}
        <div className="flex flex-wrap gap-3 mt-8">
          <button onClick={() => navigate("/meus-agendamentos")} className="btn-ghost-gold px-6 py-3 rounded-full text-sm">
            Ver meus horários
          </button>
          {tenant.plataforma === "vitrinezap" && waLink(tenant.whatsapp) && (
            <a data-testid="schedule-whats" target="_blank" rel="noopener noreferrer"
              href={waLink(tenant.whatsapp, `Olá! Acabei de agendar pelo site: ${booked.service_name}${booked.barber_name ? ` com ${booked.barber_name}` : ""}, ${formatDateBR(booked.date)} às ${booked.time}${booked.unit_name ? ` (${booked.unit_name})` : ""}. Meu nome é ${user?.name || ""}.`)}
              className="px-6 py-3 rounded-full text-sm font-semibold bg-[#1FA060] text-white hover:bg-[#1B8F55]">
              Avisar no WhatsApp
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-6 lg:px-10 py-16" data-testid="schedule-page">
      <div className="label-eyebrow mb-3">Agende seu horário</div>
      <h1 className="font-display text-4xl sm:text-5xl mb-10">
        Reserve seu <em className="text-brand not-italic">momento</em>.
      </h1>

      {overdue && (
        <div data-testid="overdue-banner" className="border border-red-500/50 bg-red-500/5 p-4 mb-8 text-sm text-red-300">
          Seu plano está em atraso. Para agendar ou entrar na fila, regularize o pagamento em{" "}
          <Link to="/planos" className="underline text-red-200">Planos</Link>.
        </div>
      )}
      <div className="flex items-center gap-4 mb-14 overflow-x-auto scrollbar-hide">
        {STEPS.map((label, i) => (
          <React.Fragment key={label}>
            <div data-testid={`step-indicator-${i}`} className={`flex items-center gap-3 whitespace-nowrap ${i === step ? "text-brand" : i < step ? "text-neutral-200" : "text-neutral-600"}`}>
              <span className={`w-8 h-8 flex items-center justify-center border rounded-full text-xs
                ${i === step ? "border-brand bg-brand/10" : i < step ? "border-white/20" : "border-white/10"}`}>
                {i < step ? <Check size={14} /> : i + 1}
              </span>
              <span className="label-eyebrow">{label}</span>
            </div>
            {i < STEPS.length - 1 && <div className="h-px w-10 bg-white/10 shrink-0" />}
          </React.Fragment>
        ))}
      </div>

      <div className="border border-white/5 bg-[#191B1F] p-6 md:p-10">
        {fixo && barber && step < STEPS.length - 1 && (
          <div data-testid="barbeiro-fixo" className="flex flex-wrap items-center gap-3 border border-brand/30 bg-brand/5 px-4 py-3 mb-8 text-sm">
            {barber.photo && <img src={barber.photo} alt="" className="w-10 h-10 rounded-full object-cover" />}
            <span className="flex-1 min-w-[160px]">Agenda de <b className="text-brand font-medium">{barber.name}</b></span>
            <button type="button" onClick={outroBarbeiro} className="text-xs underline text-neutral-400 hover:text-neutral-200">Escolher outro barbeiro</button>
          </div>
        )}
        {step === 0 && (
          <div data-testid="step-unit">
            <h2 className="font-display text-2xl mb-6">Escolha a unidade</h2>
            <div className="grid md:grid-cols-3 gap-4">
              {units.map(u => {
                const active = u.id === unitId;
                if (u.agendamento === false) return (
                  <div key={u.id} data-testid={`unit-queue-only-${u.id}`} className="text-left p-6 border border-white/5 bg-[#1D1F23] opacity-70">
                    <MapPin size={18} className="text-neutral-500" />
                    <h3 className="font-display text-2xl mt-4">{u.name}</h3>
                    <p className="text-sm text-neutral-400 mt-2">{u.address}</p>
                    <p className="text-xs text-amber-300 mt-3">Atendendo só por fila no momento</p>
                    <Link to="/fila" className="inline-block mt-2 text-xs underline text-neutral-200">Entrar na fila →</Link>
                  </div>
                );
                return (
                  <button key={u.id} data-testid={`select-unit-${u.id}`} onClick={() => setUnitId(u.id)}
                    className={`text-left p-6 border transition-colors
                      ${active ? "border-brand bg-brand/5" : "border-white/5 bg-[#1D1F23] hover:border-white/20"}`}>
                    <div className="flex items-center justify-between">
                      <MapPin size={18} className={active ? "text-brand" : "text-neutral-500"} />
                      {active && <Check size={18} className="text-brand" />}
                    </div>
                    <h3 className="font-display text-2xl mt-4">{u.name}</h3>
                    <p className="text-sm text-neutral-400 mt-2">{u.address}</p>
                    {u.phone && <p className="text-xs text-neutral-500 mt-1">{u.phone}</p>}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 1 && (
          <div data-testid="step-service">
            <h2 className="font-display text-2xl mb-2">Escolha o serviço</h2>
            {pricing?.plan_member && (
              <div className="text-sm text-emerald-300 mb-6">Você é assinante: os serviços do seu plano saem sem custo. Adicione extras se quiser.</div>
            )}
            {[["principal", "Serviços principais"], ["extra", "Serviços extras (adicione quantos quiser)"]].map(([cat, title]) => {
              const list = visibleServices.filter(s => (s.category || "principal") === cat);
              if (!list.length) return null;
              return (
            <div key={cat} className="mb-8">
            <div className="label-eyebrow mb-3">{title}</div>
            <div className="grid md:grid-cols-2 gap-4">
              {list.map(s => {
                const isExtra = cat === "extra";
                const active = isExtra ? extraIds.includes(s.id) : s.id === serviceId;
                const inc = includedOf(s);
                return (
                  <button key={s.id} data-testid={`select-service-${s.id}`}
                    onClick={() => isExtra ? toggleExtra(s.id) : (setServiceId(active ? "" : s.id), setTime(""))}
                    className={`text-left p-6 border transition-colors
                      ${active ? "border-brand bg-brand/5" : "border-white/5 bg-[#1D1F23] hover:border-white/20"}`}>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <Scissors size={16} className={active ? "text-brand" : "text-neutral-500"} />
                        <h3 className="font-display text-xl">{s.name}</h3>
                      </div>
                      {active ? <Check size={18} className="text-brand" /> : isExtra && <span className="text-xs text-neutral-500">+ adicionar</span>}
                    </div>
                    <p className="text-sm text-neutral-400 mt-3 leading-relaxed">{s.description}</p>
                    <div className="mt-4 flex items-center justify-between text-sm">
                      <span className="text-neutral-500">{s.duration_min} min</span>
                      {inc
                        ? <span className="text-emerald-400 text-xs">Incluso no plano</span>
                        : <span className="text-brand font-display text-lg">{BRLs(priceOf(s))}</span>}
                    </div>
                  </button>
                );
              })}
            </div>
            </div>
              );
            })}
            {chosen.length > 0 && (
              <div className="border-t border-white/5 pt-4 flex justify-between text-sm">
                <span className="text-neutral-400">{chosen.map(c => c.name).join(" + ")} · {totalMin} min</span>
                <span className="font-display text-xl text-brand">{total > 0 ? BRLs(total) : "Sem custo"}</span>
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div data-testid="step-date">
            <h2 className="font-display text-2xl mb-6">Escolha o dia</h2>
            <div className="flex gap-3 overflow-x-auto pb-3 scrollbar-hide">
              {barbers.length > 0 && diasVisiveis.length === 0 && <div className="text-sm text-neutral-500">Sem dias de atendimento nas próximas duas semanas.</div>}
              {diasVisiveis.map(d => {
                const active = d.iso === date;
                return (
                  <button key={d.iso} data-testid={`date-${d.iso}`}
                    onClick={() => { setDate(d.iso); setTime(""); }}
                    className={`shrink-0 w-20 py-4 border text-center transition-colors
                      ${active ? "border-brand bg-brand/10 text-brand" : "border-white/5 bg-[#1D1F23] text-neutral-300 hover:border-white/20"}`}>
                    <div className="text-xs">{d.weekdayLabel.replace(".","")}</div>
                    <div className="font-display text-2xl mt-1">{d.dayLabel}</div>
                    <div className="text-xs text-neutral-500">{d.monthLabel.replace(".","")}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 3 && (
          <div data-testid="step-barber">
            {!fixo && (
              <>
                <h2 className="font-display text-2xl mb-2">Escolha o barbeiro</h2>
                <p className="text-sm text-neutral-400 mb-6">Quem atende na unidade {unit?.name} {dataBR(date)}.</p>
                {barbeirosDoDia.length === 0 && <div className="text-sm text-neutral-500" data-testid="sem-barbeiro-no-dia">Nenhum barbeiro atende neste dia. Volte e escolha outro dia.</div>}
                <div className="grid md:grid-cols-3 gap-4">
              {barbeirosDoDia.length > 1 && (
                <button data-testid="select-barber-any" onClick={() => { setBarberId("any"); setTime(""); }}
                  className={`text-left p-5 border transition-colors flex flex-col justify-center min-h-[12rem]
                    ${barberId === "any" ? "border-brand bg-brand/5" : "border-white/5 bg-[#1D1F23] hover:border-white/20"}`}>
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-lg">Qualquer barbeiro</h3>
                    {barberId === "any" && <Check size={18} className="text-brand" />}
                  </div>
                  <p className="text-sm text-neutral-400 mt-2">Mais horários disponíveis. O barbeiro é definido quando você chegar na barbearia.</p>
                </button>
              )}
              {barbeirosDoDia.map(b => {
                const active = b.id === barberId;
                return (
                  <button key={b.id} data-testid={`select-barber-${b.id}`} onClick={() => { setBarberId(b.id); setTime(""); }}
                    className={`text-left p-5 border transition-colors
                      ${active ? "border-brand bg-brand/5" : "border-white/5 bg-[#1D1F23] hover:border-white/20"}`}>
                    <div className="aspect-[4/5] overflow-hidden mb-4">
                      <img src={b.photo} alt={b.name} className="w-full h-full object-cover" />
                    </div>
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-lg">{b.name}</h3>
                      {active && <Check size={18} className="text-brand" />}
                    </div>
                    <p className="label-eyebrow mt-1 text-brand">{b.specialty}</p>
                  </button>
                );
              })}
                </div>
              </>
            )}
            {barberId && (
              <div className={fixo ? "" : "mt-10"} data-testid="step-datetime">
                <div className="label-eyebrow mb-3 text-neutral-400">Horários disponíveis {dataBR(date)}</div>
              {date && loadingSlots && <div className="text-sm text-brand animate-pulse">Carregando horários...</div>}
              {date && !loadingSlots && slots.length === 0 && (
                <div className="text-sm text-neutral-500" data-testid="no-slots">Sem horários livres para esta data.</div>
              )}
              {date && !loadingSlots && slots.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3">
                  {slots.map(t => {
                    const active = t === time;
                    return (
                      <button key={t} data-testid={`slot-${t}`} onClick={() => setTime(t)}
                        className={`py-3 border text-sm transition-colors
                          ${active ? "border-brand bg-brand/10 text-brand" : "border-white/5 bg-[#1D1F23] text-neutral-200 hover:border-white/20"}`}>
                        {t}
                      </button>
                    );
                  })}
                </div>
              )}
              </div>
            )}
          </div>
        )}

        {step === 4 && (
          <div data-testid="step-confirm">
            <h2 className="font-display text-2xl mb-6">Confirme seu agendamento</h2>
            <div className="grid md:grid-cols-2 gap-4">
              <SummaryRow icon={<MapPin size={16}/>} label="Unidade" value={unit?.name || "-"} sub={unit?.address} />
              <SummaryRow icon={<Scissors size={16}/>} label="Serviços" value={chosen.map(c => c.name).join(" + ") || "-"}
                sub={`${totalMin} min · ${total > 0 ? BRLs(total) : "sem custo (plano)"}`} />
              <SummaryRow icon={<User size={16}/>} label="Barbeiro" value={barber?.name || (barberId === "any" ? "Qualquer barbeiro" : "-")} sub={barberId === "any" ? "definido na chegada" : (barber?.specialty || "")} />
              <SummaryRow icon={<CalIcon size={16}/>} label="Data & Horário" value={`${formatDateBR(date)} · ${time}`} />
            </div>
            {chosen.length > 0 && (
              <div className="mt-6 border border-white/5 bg-[#1D1F23] p-4 text-sm space-y-1">
                {chosen.map(c => (
                  <div key={c.id} className="flex justify-between">
                    <span>{c.name}</span>
                    <span className={includedOf(c) ? "text-emerald-400" : ""}>{includedOf(c) ? "Incluso no plano" : BRLs(priceOf(c))}</span>
                  </div>
                ))}
                <div className="flex justify-between border-t border-white/5 pt-2 font-display text-lg">
                  <span>Total</span><span className="text-brand">{BRLs(total)}</span>
                </div>
              </div>
            )}
            {user && date && pricing?.plano_fora_do_dia && (
              <div className="mt-6 border border-amber-500/40 bg-amber-500/5 p-4 text-sm text-amber-200" data-testid="plano-fora-do-dia">
                Seu plano {pricing.plano_nome} vale só <strong>{pricing.dias_plano}</strong>. Neste dia os serviços são cobrados normalmente;
                para usar o plano, volte e escolha um desses dias.
              </div>
            )}
            {user && total > 0 && pagaNaHora && (
              <div className="mt-6 border border-amber-500/40 bg-amber-500/5 p-4 text-sm text-amber-200" data-testid="regra-pagar">
                Agendar e pagar depois é benefício de quem tem <strong>plano em dia</strong>.
                {regra?.pagamento_online
                  ? ` Para confirmar este horário, pague agora (PIX ou cartão): ele fica reservado por ${regra.reserva_min || 15} minutos enquanto você paga.`
                  : " No momento o pagamento online está indisponível: venha pela fila ou assine um plano."}
              </div>
            )}
            {user && total > 0 && onlinePay && (
              <div className="mt-6 border-t border-white/5 pt-6 text-sm text-neutral-400">
                <div className="label-eyebrow mb-2">Pagamento</div>
                Em "Clique para pagar e confirmar" você vai para a página segura da InfinitePay e paga com <strong className="text-neutral-200">PIX ou cartão</strong>.
                A confirmação é automática. {podePagarDepois && <> Prefere pagar na barbearia? Use "Confirmar e pagar após atendimento".</>}
              </div>
            )}
            {user && total > 0 && !onlinePay && podePagarDepois && (
              <div className="mt-6 border-t border-white/5 pt-6">
                <div className="label-eyebrow mb-2">Pagamento</div>
                <div className="text-sm text-neutral-400">Use "Confirmar e pagar após atendimento" e pague na barbearia (maquininha ou dinheiro).</div>
              </div>
            )}
            {!user && ready && (
              <div className="mt-6 p-4 border border-brand/30 bg-brand/5 text-sm">
                Para confirmar, <span className="text-brand">entre</span> ou <span className="text-brand">crie sua conta</span>.
                Suas escolhas ficam guardadas e você volta direto para esta tela.
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between mt-8">
        <button data-testid="step-back" onClick={back} disabled={step === 0}
          className="btn-ghost-gold px-6 py-3 rounded-full text-sm disabled:opacity-30 disabled:cursor-not-allowed">
          <ChevronLeft size={14} className="inline -mt-0.5" /> Voltar
        </button>
        {step < STEPS.length - 1 ? (
          <button data-testid="step-next" onClick={next} disabled={!canNext()}
            className="btn-gold px-7 py-3 rounded-full text-sm disabled:opacity-40">
            Próximo <ChevronRight size={14} className="inline -mt-0.5" />
          </button>
        ) : (
          !user ? (
            <button data-testid="step-confirm-btn" onClick={() => confirm()} disabled={submitting}
              className="btn-gold px-7 py-3 rounded-full text-sm disabled:opacity-40">Entrar e confirmar</button>
          ) : total > 0 ? (
            <div className="flex flex-wrap gap-3 justify-end">
              {podePagarDepois && (
                <button data-testid="confirm-pay-later" onClick={() => confirm("after")} disabled={submitting}
                  className="btn-ghost-gold px-6 py-3 rounded-full text-sm disabled:opacity-40">
                  Confirmar e pagar após atendimento
                </button>
              )}
              <button data-testid="confirm-pay-now" onClick={() => confirm(onlinePay ? "online" : "pix_now")} disabled={submitting}
                className="btn-gold px-6 py-3 rounded-full text-sm disabled:opacity-40">
                {submitting ? "Confirmando..." : "Clique para pagar e confirmar"}
              </button>
            </div>
          ) : (
            <button data-testid="step-confirm-btn" onClick={() => confirm("after")} disabled={submitting}
              className="btn-gold px-7 py-3 rounded-full text-sm disabled:opacity-40">
              {submitting ? "Confirmando..." : "Confirmar agendamento"}
            </button>
          )
        )}
      </div>
    </div>
  );
}

function BRLs(v) {
  return Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function SummaryRow({ icon, label, value, sub }) {
  return (
    <div className="p-5 border border-white/5 bg-[#1D1F23]">
      <div className="flex items-center gap-2 text-brand">
        {icon} <span className="label-eyebrow">{label}</span>
      </div>
      <div className="font-display text-xl mt-2">{value}</div>
      {sub && <div className="text-xs text-neutral-500 mt-1">{sub}</div>}
    </div>
  );
}
