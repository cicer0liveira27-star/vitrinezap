import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, formatApiError } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";
import { toast } from "sonner";
import { Users, Clock, MapPin, Scissors, XCircle, Phone, Play, Check, UserPlus, ChevronsUp, CalendarCheck } from "lucide-react";
import { maskCPF, maskPhone } from "../components/ClientDataFields";
import SurveyModal from "../components/SurveyModal";
import ProductSalePanel from "../components/ProductSalePanel";
import ChangeBarber from "../components/ChangeBarber";
import QueueEntryActions from "../components/QueueEntryActions";
import PlanPopup, { PlanBadge } from "../components/PlanPopup";
import ServiceMulti, { cleanExtras } from "../components/ServiceMulti";
import { FinishModal } from "./BarberDesk";
import { ReceiveModal } from "./Comandas";
import { scopeUnits } from "../lib/units";
import PayChoiceModal from "../components/PayChoiceModal";
import { useTenant } from "../contexts/TenantContext";

export default function Queue() {
  const { user, ready } = useAuth();
  const { has: hasFeature } = useTenant();
  const navigate = useNavigate();
  const [units, setUnits] = useState([]);
  const [services, setServices] = useState([]);
  const [barbers, setBarbers] = useState([]);
  const [unitId, setUnitId] = useState("");
  const [svcSel, setSvcSel] = useState({ service_id: "", extra_ids: [] });
  const serviceId = svcSel.service_id;
  const [myPrices, setMyPrices] = useState(null); // cliente: serviços do plano sem custo
  const [barberId, setBarberId] = useState("");
  const [queue, setQueue] = useState([]);
  const [mine, setMine] = useState(null);
  const [joining, setJoining] = useState(false);

  // Equipe (master ou barbeiro) controla a fila; cliente só entra/sai.
  const isAdmin = !!user && ["master", "admin", "barbeiro", "recepcionista"].includes(user.role);
  const isBarberUser = user?.role === "barbeiro";
  const isRecepUser = user?.role === "recepcionista";
  const [serveBarber, setServeBarber] = useState("");
  // Lançamento avulso (balcão): só nome e CPF
  const [walk, setWalk] = useState({ name: "", cpf: "", sem_cpf: false, phone: "", service_id: "", extra_ids: [], barber_id: "" });
  const [survey, setSurvey] = useState(null);
  const [walking, setWalking] = useState(false);
  // Cliente de plano: pop-up + serviços "sem custo"
  const [walkInfo, setWalkInfo] = useState(null);   // { plan, services } do CPF digitado
  const [planPop, setPlanPop] = useState(null);     // { name, plan, onContinue? }
  const lookupCpf = async (cpf) => {
    setWalkInfo(null);
    if (cpf.replace(/\D/g, "").length !== 11) return;
    try {
      const { data } = await api.get("/clients/lookup", { params: { cpf } });
      if (!data.found) return;
      setWalk(w => ({ ...w, name: data.name || w.name, phone: data.phone || w.phone }));
      toast.success(data.plan ? `Cliente com plano ${data.plan.plan_name}: dados preenchidos` : "Cliente já cadastrado: dados preenchidos");
      setWalkInfo({ plan: data.plan, services: data.services });
      if (data.plan) setPlanPop({ name: data.name, plan: data.plan });
    } catch { /* CPF novo ou inválido: segue o cadastro rápido */ }
  };
  const walkServices = walkInfo?.services || services;
  const addWalkin = async (e) => {
    e.preventDefault();
    if (!walk.name.trim() || (!walk.sem_cpf && walk.cpf.replace(/\D/g, "").length !== 11) || walk.phone.replace(/\D/g, "").length < 10 || !walk.service_id) {
      toast.error(walk.sem_cpf ? "Preencha nome, telefone e serviço" : "Preencha nome, CPF, telefone e serviço (sem CPF? marque a opção)"); return;
    }
    setWalking(true);
    try {
      const { data } = await api.post("/queue/walkin", { ...walk, extra_ids: cleanExtras(walk), barber_id: walk.barber_id || null, unit_id: unitId });
      toast.success(`${data.user_name} entrou na fila${data.barber_name ? ` com ${data.barber_name}` : ""}`);
      setWalk({ name: "", cpf: "", sem_cpf: false, phone: "", service_id: "", extra_ids: [], barber_id: walk.barber_id });
      if (data.plan && !walkInfo?.plan) setPlanPop({ name: data.user_name, plan: data.plan });
      setWalkInfo(null);
      refresh();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail) || "Erro"); }
    finally { setWalking(false); }
  };
  const [overdue, setOverdue] = useState(false);
  useEffect(() => {
    if (!user || ["master", "admin", "barbeiro", "recepcionista"].includes(user.role)) return;
    api.get("/me/service-prices").then(r => setMyPrices(r.data?.prices || null)).catch(() => {});
  }, [user]);
  useEffect(() => {
    if (!user || ["master", "admin", "barbeiro", "recepcionista"].includes(user.role)) { setOverdue(false); return; }
    api.get("/me/subscription").then(r => setOverdue(r.data?.subscription?.status === "atrasado")).catch(() => {});
  }, [user]);

  useEffect(() => {
    (async () => {
      const [u, s] = await Promise.all([api.get("/units"), api.get("/services")]);
      const list = scopeUnits(u.data, user);
      setUnits(list); setServices(s.data);
      if (!unitId && list[0]) setUnitId(list[0].id);
    })();
    // eslint-disable-next-line
  }, []);

  useEffect(() => {
    if (!unitId) return;
    (async () => {
      const { data } = await api.get("/barbers", { params: { unit_id: unitId } });
      setBarbers(data.filter(b => b.atende_no_dia !== false));   // sem horário hoje ou de folga: não aparece
    })();
  }, [unitId]);

  const refresh = async () => {
    if (!unitId) return;
    try {
      const { data } = await api.get(isAdmin ? "/queue/staff" : "/queue", { params: { unit_id: unitId } });
      setQueue(data);
    } catch {}
    if (user && !isAdmin) {
      try { const { data } = await api.get("/queue/mine"); setMine(data); } catch {}
    }
  };

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 8000);
    return () => clearInterval(t);
    // eslint-disable-next-line
  }, [unitId, user]);

  const join = async () => {
    if (!user) { navigate("/login", { state: { from: "/fila" } }); return; }
    if (!unitId || !serviceId) { toast.error("Escolha unidade e serviço"); return; }
    setJoining(true);
    try {
      await api.post("/queue/join", { unit_id: unitId, service_id: serviceId, extra_ids: cleanExtras(svcSel), barber_id: barberId || null });
      toast.success("Você entrou na fila!");
      refresh();
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || "Erro");
    } finally { setJoining(false); }
  };

  const leave = async (qid) => {
    if (!window.confirm("Sair da fila?")) return;
    try { await api.delete(`/queue/${qid}`); toast.success("Saiu da fila"); setMine(null); refresh(); }
    catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };

  // Cliente de plano: mostra o pop-up antes de colocar em atendimento
  const withPlan = (q, fn) => q?.plan ? setPlanPop({ name: q.user_name, plan: q.plan, onContinue: () => { setPlanPop(null); fn(); } }) : fn();
  const startService = async (qid) => {
    try {
      await api.post(`/queue/${qid}/call`, { barber_id: serveBarber || null });
      toast.success("Cliente em atendimento"); refresh();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };

  const advance = async (q) => {
    try { await api.post(`/queue/${q.id}/advance`); toast.success(`${q.user_name.split(" ")[0]} adiantado para o 1º lugar`); refresh(); }
    catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };

  const callNext = async () => {
    try {
      const { data } = await api.post(`/queue/call-next`, { barber_id: serveBarber || null }, { params: { unit_id: unitId } });
      toast.success(`${data.user_name} em atendimento`); refresh();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };

  const [closing, setClosing] = useState(null);
  // Concluir pela fila = "Comanda Fila": acrescenta serviços/produtos, finaliza e (equipe da frente) recebe
  const [finishing, setFinishing] = useState(null);   // { c, catalog }
  const [receiving, setReceiving] = useState(null);   // comanda aguardando pagamento
  const recall = async (q) => {
    try { await api.post(`/queue/${q.id}/recall`); toast.success(`Chamando ${(q.user_name || "").split(" ")[0]} de novo na TV`); }
    catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };
  const markDone = async (qid) => {
    const q = queue.find(x => x.id === qid);
    if (q?.appointment_id && q?.plan && !window.confirm(`Tem certeza que quer CONCLUIR o atendimento de ${q.user_name || "este cliente"} (plano, agendado)?`)) return;
    try {
      const { data: c } = await api.post(`/queue/${qid}/comanda`, { barber_id: serveBarber || null });
      if (c.status === "awaiting_payment" && !isBarberUser) { setReceiving(c); return; }
      if (c.status !== "open") { toast.message("Esta comanda já foi finalizada"); refresh(); return; }
      const { data: catalog } = await api.get("/comandas-catalog", { params: isBarberUser ? {} : { barber_id: c.barber_id } });
      setFinishing({ c, catalog });
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };
  // Enquanto a comanda está aberta para lançar: avisa antes de atualizar ou fechar a página
  useEffect(() => {
    if (!finishing) return undefined;
    const avisar = (ev) => { ev.preventDefault(); ev.returnValue = ""; return ""; };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [finishing]);
  const afterFinish = (c) => {
    setFinishing(null); refresh();
    if (c && c.status === "awaiting_payment" && !isBarberUser) setReceiving(c);
    else if (c) setSurvey({ source: "comanda", id: c.id });
  };
  const finishDone = async (method) => {
    try {
      const { data } = await api.post(`/queue/${closing.id}/done`, { method });
      toast.success(data.price > 0 && !data.paid ? "Concluído. Valor ficou pendente no cadastro do cliente." : "Atendimento concluído");
      setSurvey({ source: "queue", id: closing.id }); setClosing(null); refresh();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };

  const waiting = queue.filter(q => q.status === "waiting");
  const inService = queue.filter(q => q.status === "in_service");

  return (
    <div className="max-w-6xl mx-auto px-6 lg:px-10 py-16" data-testid="queue-page">
      <div className="label-eyebrow mb-3">{isAdmin ? "Equipe" : "Fila ao vivo"}</div>
      {isAdmin ? (
        <h1 className="font-display text-4xl sm:text-5xl mb-10">Fila <em className="text-brand not-italic">do dia</em></h1>
      ) : (
        <h1 className="font-display text-4xl sm:text-5xl mb-10">
          Entrou e <em className="text-brand not-italic">já é sua vez</em>.
        </h1>
      )}

      {overdue && (
        <div data-testid="overdue-banner" className="border border-red-500/50 bg-red-500/5 p-4 mb-8 text-sm text-red-300">
          Seu plano está em atraso. Para agendar ou entrar na fila, regularize o pagamento em{" "}
          <Link to="/planos" className="underline text-red-200">Planos</Link>.
        </div>
      )}
      {/* Unit tabs */}
      <div className="flex gap-2 mb-10 overflow-x-auto scrollbar-hide">
        {units.map(u => (
          <button key={u.id} data-testid={`unit-tab-${u.id}`} onClick={() => setUnitId(u.id)}
            className={`px-5 py-3 border text-xs flex items-center gap-2 whitespace-nowrap transition-colors
              ${unitId === u.id ? "border-brand bg-brand/5 text-brand" : "border-white/5 bg-[#1D1F23] text-neutral-300 hover:border-white/20"}`}>
            <MapPin size={14}/> {u.name}
          </button>
        ))}
      </div>

      {/* Join card for client */}
      {user && !isAdmin && mine && mine.in_queue ? (
        <div data-testid="mine-queue-card" className="border border-brand/40 bg-brand/5 p-6 mb-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="label-eyebrow text-brand mb-1">Você está na fila</div>
            <div className="font-display text-3xl">
              Posição <span className="text-brand">#{mine.position}</span>
            </div>
            <div className="text-sm text-neutral-400 mt-1">
              {mine.entry.unit_name} · {mine.entry.service_name}
              {mine.entry.status === "in_service" && <span className="ml-2 text-brand">· em atendimento{mine.entry.barber_name ? ` com ${mine.entry.barber_name}` : ""}</span>}
              {mine.entry.status === "waiting" && mine.position === 1 && <span className="ml-2 text-emerald-400">· você é o próximo!</span>}
            </div>
          </div>
          <div className="flex items-center gap-6">
            <div className="text-right">
              <div className="label-eyebrow text-neutral-400">Estimativa</div>
              <div className="font-display text-2xl text-brand">{mine.eta_min} min</div>
            </div>
            <button data-testid="leave-queue" onClick={() => leave(mine.entry.id)}
              className="btn-ghost-gold px-4 py-2 rounded-full text-sm">
              <XCircle size={14} className="inline -mt-0.5"/> Sair
            </button>
          </div>
        </div>
      ) : (
        !isAdmin && (
          <div className="border border-white/5 bg-[#1D1F23] p-6 mb-10">
            <div className="label-eyebrow mb-4">Entrar na fila</div>
            <div className="grid md:grid-cols-3 gap-4 items-start">
              <div>
                <label className="label-eyebrow text-neutral-400">Serviço</label>
                <div className="mt-2">
                  <ServiceMulti testid="queue-service" value={svcSel} onChange={setSvcSel}
                    services={services.map(s => ({ ...s, included: !!myPrices?.[s.id]?.included }))} />
                </div>
              </div>
              <div>
                <label className="label-eyebrow text-neutral-400">Barbeiro (opcional)</label>
                <select data-testid="queue-barber" value={barberId} onChange={e => setBarberId(e.target.value)}
                  className="input-dark w-full mt-2 px-3 py-3 rounded">
                  <option value="">Qualquer disponível</option>
                  {barbers.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <div className="flex items-end md:pt-7">
                <button data-testid="join-queue" onClick={join} disabled={joining || !user}
                  className="btn-gold w-full py-3 rounded text-sm disabled:opacity-50">
                  {user ? (joining ? "Entrando..." : "Entrar na fila") : "Entrar para participar"}
                </button>
              </div>
            </div>
          </div>
        )
      )}

      {/* Venda de produto no balcão (recepção e master) */}
      {isAdmin && !isBarberUser && unitId && hasFeature("estoque") && <ProductSalePanel unitId={unitId} />}

      {/* Lançamento avulso (barbeiro, recepção e master) */}
      {isAdmin && (
        <form onSubmit={addWalkin} data-testid="walkin-form" className="border border-brand/30 bg-[#1D1F23] p-5 mb-6">
          <div className="label-eyebrow mb-4 flex items-center gap-2 text-brand"><UserPlus size={14}/> Lançamento avulso</div>
          <div className={`grid gap-3 sm:grid-cols-2 ${isBarberUser ? "lg:grid-cols-3" : "lg:grid-cols-4"}`}>
            <div>
              <input placeholder={walk.sem_cpf ? "Sem CPF" : "CPF (preencha primeiro)"} autoFocus inputMode="numeric" disabled={walk.sem_cpf} value={walk.cpf} onChange={e => { const v = maskCPF(e.target.value); setWalk({ ...walk, cpf: v }); if (v.replace(/\D/g, "").length === 11) lookupCpf(v); else setWalkInfo(null); }}
                data-testid="walkin-cpf" className={`input-dark px-3 py-3 rounded text-sm w-full ${walk.sem_cpf ? "opacity-50" : ""}`} />
              <label className="flex items-center gap-2 mt-1 text-[11px] text-neutral-400 cursor-pointer">
                <input type="checkbox" checked={walk.sem_cpf} onChange={e => { setWalk({ ...walk, sem_cpf: e.target.checked, cpf: "" }); setWalkInfo(null); }} data-testid="walkin-sem-cpf" />
                Não possui CPF (menor de idade)
              </label>
            </div>
            <input placeholder="Nome do cliente" value={walk.name} onChange={e => setWalk({ ...walk, name: e.target.value })}
              data-testid="walkin-name" className="input-dark px-3 py-3 rounded text-sm" />
            <input placeholder="Telefone (WhatsApp)" inputMode="tel" value={walk.phone} onChange={e => setWalk({ ...walk, phone: maskPhone(e.target.value) })}
              data-testid="walkin-phone" className="input-dark px-3 py-3 rounded text-sm" />
            {!isBarberUser && (
              <select value={walk.barber_id} onChange={e => setWalk({ ...walk, barber_id: e.target.value })}
                data-testid="walkin-barber" className="input-dark px-3 py-3 rounded text-sm">
                <option value="">Qualquer barbeiro</option>
                {barbers.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-3 mt-3 items-start">
            <div className="sm:col-span-2">
              <ServiceMulti testid="walkin-service" services={walkServices}
                value={{ service_id: walk.service_id, extra_ids: walk.extra_ids }}
                onChange={v => setWalk(w => ({ ...w, service_id: v.service_id, extra_ids: v.extra_ids }))} />
            </div>
            <button disabled={walking} data-testid="walkin-add"
              className="btn-gold py-3 rounded-full text-sm disabled:opacity-50">
              {walking ? "Lançando…" : isBarberUser ? "Lançar para mim" : "Lançar na fila"}
            </button>
          </div>
          <div className="text-[11px] text-neutral-500 mt-2">
            {walkInfo?.plan && <span className="block mb-1"><PlanBadge plan={walkInfo.plan} /> <span className="text-emerald-400">Serviços do plano aparecem como "sem custo".</span></span>}
            O telefone é usado para enviar a pesquisa de satisfação pelo WhatsApp no fim do atendimento. Se o CPF já tiver cadastro, o cliente entra com o cadastro dele (e o plano, se tiver).{isRecepUser ? " Para vender um plano, use a aba Planos." : ""}
          </div>
        </form>
      )}

      {/* Controle da equipe */}
      {isAdmin && (
        <div className="border border-white/5 bg-[#1D1F23] p-5 mb-8 flex flex-wrap items-end gap-4">
          {!isBarberUser && (
            <label className="text-xs text-neutral-400">Quem vai atender
              <select data-testid="serve-barber" value={serveBarber} onChange={e => setServeBarber(e.target.value)}
                className="input-dark block mt-1 px-3 py-2 rounded text-sm min-w-[200px]">
                <option value="">Barbeiro escolhido pelo cliente</option>
                {barbers.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
          )}
          <button data-testid="call-next" onClick={() => withPlan(waiting[0], callNext)} disabled={waiting.length === 0}
            className="btn-gold px-6 py-3 rounded-full text-sm disabled:opacity-40 inline-flex items-center gap-2">
            <Play size={13}/> Chamar próximo {waiting[0] ? `(${waiting[0].user_name.split(" ")[0]})` : ""}
          </button>
        </div>
      )}

      {closing && (
        <PayChoiceModal title="Encerrar atendimento" subtitle={`${closing.user_name} · ${closing.service_name}`}
          amount={closing.price} included={closing.included}
          onClose={() => setClosing(null)} onConfirm={finishDone} />
      )}
      {survey && <SurveyModal source={survey.source} refId={survey.id} onClose={() => setSurvey(null)} />}
      {finishing && (
        <div className="fixed top-0 inset-x-0 z-[200] bg-amber-400 text-black text-center text-sm font-semibold px-4 py-2 shadow-lg" data-testid="finish-reminder">
          Lance tudo o que o cliente usou (serviços e produtos) e toque em finalizar. Não atualize nem feche a página antes disso, senão a comanda fica presa em atendimento.
        </div>
      )}
      {finishing && <FinishModal c={finishing.c} catalog={finishing.catalog}
        onClose={() => { setFinishing(null); refresh(); }} onDone={afterFinish} />}
      {receiving && <ReceiveModal c={receiving} onClose={() => { setReceiving(null); refresh(); }}
        onPaid={() => { const id = receiving.id; setReceiving(null); refresh(); setSurvey({ source: "comanda", id }); }} />}
      {planPop && <PlanPopup name={planPop.name} plan={planPop.plan} onClose={() => setPlanPop(null)}
        onContinue={planPop.onContinue} continueLabel="Colocar em atendimento" />}

      {/* Queue view */}
      <div className="grid md:grid-cols-2 gap-8">
        <QueueColumn title="Em atendimento" items={inService} icon={<Play size={14}/>} empty="Nenhum atendimento em andamento"
          badge={(q) => <><span className="text-[9px] px-2 py-0.5 border border-brand/50 text-brand">Em atendimento</span>{isAdmin && <PlanBadge plan={q.plan} />}</>}
          renderActions={isAdmin ? (q) => (
            <div className="flex flex-col items-end gap-1.5">
              <button data-testid={`recall-${q.id}`} onClick={() => recall(q)}
                className="text-xs text-brand hover:text-brandlight whitespace-nowrap"><Play size={12} className="inline -mt-0.5"/> Chamar de novo</button>
              <button data-testid={`done-${q.id}`} onClick={() => markDone(q.id)}
                className="text-xs text-emerald-400 hover:text-emerald-300 whitespace-nowrap"><Check size={13} className="inline"/> {q.comanda_id ? "Comanda · concluir" : "Concluir"}</button>
              <ChangeBarber kind="queue" id={q.id} unitId={q.unit_id} current={q.barber_id} onDone={refresh} />
              {!isBarberUser && <QueueEntryActions q={q} onDone={refresh} />}
            </div>
          ) : null} />
        <QueueColumn title={`Aguardando (${waiting.length})`} items={waiting} icon={<Clock size={14}/>} empty="Fila vazia no momento"
          badge={(q, i) => <>{i === 0 && <span className="text-[9px] px-2 py-0.5 border border-emerald-500/50 text-emerald-400">Próximo</span>}{isAdmin && <PlanBadge plan={q.plan} />}</>}
          renderActions={isAdmin ? (q, i) => (
            <div className="flex flex-col items-end gap-1.5">
              <button data-testid={`call-${q.id}`} onClick={() => withPlan(q, () => startService(q.id))}
                className="text-xs text-brand hover:text-brandlight whitespace-nowrap"><Play size={12} className="inline -mt-0.5"/> Em atendimento</button>
              {i > 0 && !!q.appointment_id && <button data-testid={`advance-${q.id}`} onClick={() => advance(q)}
                className="text-xs text-sky-300 hover:text-sky-200 whitespace-nowrap"><ChevronsUp size={12} className="inline -mt-0.5"/> Adiantar</button>}
              <ChangeBarber kind="queue" id={q.id} unitId={q.unit_id} current={q.barber_id} onDone={refresh} />
              {!isBarberUser && <QueueEntryActions q={q} onDone={refresh} />}
            </div>
          ) : null} />
      </div>
    </div>
  );
}

function QueueColumn({ title, items, icon, empty, renderActions, badge }) {
  return (
    <div data-testid={`queue-col-${title.toLowerCase().split(" ")[0]}`}>
      <div className="flex items-center gap-2 text-brand mb-4">{icon}<div className="label-eyebrow">{title}</div></div>
      <div className="space-y-3">
        {items.length === 0 && <div className="text-sm text-neutral-500 border border-dashed border-white/10 p-6 text-center">{empty}</div>}
        {items.map((q, i) => (
          <div key={q.id} className="border border-white/5 bg-[#1D1F23] p-4 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="font-display text-2xl text-brand w-8">{String(q.senha || i + 1).padStart(2, "0")}</div>
              <div>
                <div className="font-medium flex items-center gap-2">{q.user_name} {badge && badge(q, i)}</div>
                <div className="text-xs text-neutral-500 flex items-center gap-2 mt-0.5">
                  {q.appointment_id && <span className="text-emerald-300 inline-flex items-center gap-1"><CalendarCheck size={11}/> Agendado {q.appt_time} ·</span>}
                  <Scissors size={11}/> {q.service_name}
                  {q.barber_name && <> · <span>{q.barber_name}</span></>}
                  {q.user_phone && <> · <Phone size={11}/> {q.user_phone}</>}
                </div>
              </div>
            </div>
            {renderActions && renderActions(q, i)}
          </div>
        ))}
      </div>
    </div>
  );
}
