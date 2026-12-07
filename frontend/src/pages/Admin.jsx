import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { useAuth } from "../contexts/AuthContext";
import { Calendar as CalIcon, Users as UsersIcon, Scissors, LayoutDashboard, Crown, Trash2, Plus, Check, XCircle, Wallet, Boxes, MapPin, BarChart3, Percent, Calculator, Shield, Pencil, Save, Receipt, Star, UserCheck, Bell, Palette } from "lucide-react";
import Dashboard from "./Dashboard";
import Finance from "./Finance";
import Inventory from "./Inventory";
import Commission from "./Commission";
import CashClosing from "./CashClosing";
import UsersPage from "./Users";
import Queue from "./Queue";
import PayChoiceModal from "../components/PayChoiceModal";
import TeamTransfer from "../components/TeamTransfer";
import Comandas from "./Comandas";
import VendasAvulsas from "./VendasAvulsas";
import Metas, { MinhasMetas } from "./Metas";
import Adiantamentos from "./Adiantamentos";
import { isAdminHost } from "../lib/gbHost";
import BarberDesk from "./BarberDesk";
import { PayBadge } from "./MyAppointments";
import PresencaWhatsApp from "../components/PresencaWhatsApp";
import PlansAdmin from "./PlansAdmin";
import RecepPlans from "./RecepPlans";
import DayServices from "./DayServices";
import ClientsHistory from "./ClientsHistory";
import MyAgenda from "../components/MyAgenda";
import PresencaEquipe from "../components/PresencaEquipe";
import BarberLinks from "../components/BarberLinks";
import CheckinBarber from "../components/CheckinBarber";
import UnitBooking from "../components/UnitBooking";
import Feedbacks from "./Feedbacks";
import SurveyModal from "../components/SurveyModal";
import { todayISO } from "../lib/dates";
import { Avatar } from "./Dashboard";
import { lockedUnit, scopeUnits, isRecep } from "../lib/units";
import { useTenant } from "../contexts/TenantContext";
import TenantSettings from "./TenantSettings";
import GbMaster from "./GbMaster";
import TrialBar, { RequestModal, DemoNotice } from "../components/TrialBar";
import { Lock, Sparkles, Target, HandCoins } from "lucide-react";
import AdminNav, { ADMIN_TAB_KEY } from "../components/AdminNav";


const MASTER_TABS = [
  { key: "dash", label: "Painel", icon: BarChart3 },
  { key: "appts", label: "Agendamentos", icon: CalIcon },
  { key: "queue", label: "Fila", icon: UsersIcon },
  { key: "comandas", label: "Comandas", icon: Receipt },
  { key: "vendas", label: "Vendas de produto", icon: Boxes },
  { key: "atend", label: "Atendimentos do dia", icon: Check },
  { key: "desk", label: "Tela do Barbeiro", icon: Scissors },
  { key: "plans", label: "Planos", icon: Crown, feature: "planos_assinatura" },
  { key: "finance", label: "Caixa", icon: Wallet },
  { key: "closing", label: "Caixa do Dia", icon: Calculator },
  { key: "commission", label: "Comissões e Fichas", icon: Percent, feature: "comissoes" },
  { key: "metas", label: "Metas", icon: Target },
  { key: "adiantamentos", label: "Adiantamentos", icon: HandCoins },
  { key: "feedbacks", label: "Feedbacks", icon: Star, feature: "pesquisa" },
  { key: "inventory", label: "Estoque", icon: Boxes, feature: "estoque" },
  { key: "services", label: "Serviços", icon: Scissors },
  { key: "barbers", label: "Barbeiros", icon: UsersIcon },
  { key: "users", label: "Equipe", icon: Shield },
  { key: "clients", label: "Clientes", icon: UsersIcon },
  { key: "historico", label: "Histórico de clientes", icon: BarChart3 },
  { key: "marca", label: "Marca e regras", icon: Palette },
];

const RECEP_TABS = [
  { key: "comandas", label: "Comandas", icon: Receipt },
  { key: "vendas", label: "Vendas de produto", icon: Boxes },
  { key: "atend", label: "Atendimentos do dia", icon: Check },
  { key: "appts", label: "Agendamentos do dia", icon: CalIcon },
  { key: "queue", label: "Fila do dia", icon: UsersIcon },
  { key: "plans", label: "Planos", icon: Crown, feature: "planos_assinatura" },
  { key: "clients", label: "Clientes", icon: UsersIcon },
  { key: "historico", label: "Histórico de clientes", icon: BarChart3 },
  { key: "finance", label: "Caixa", icon: Wallet },
  { key: "closing", label: "Caixa do Dia", icon: Calculator },
  { key: "adiantamentos", label: "Adiantamentos", icon: HandCoins },
  { key: "inventory", label: "Estoque", icon: Boxes, feature: "estoque" },
  { key: "feedbacks", label: "Feedbacks", icon: Star, feature: "pesquisa" },
  { key: "minhas-metas", label: "Minhas metas", icon: Target },
];

// Barbeiro: só a fila do dia e a agenda dele (confirma a chegada de quem agendou e o cliente vai para a fila)
const STAFF_TABS = [
  { key: "queue", label: "Fila do dia", icon: UsersIcon },
  { key: "appts", label: "Minha agenda", icon: CalIcon },
  { key: "minhas-metas", label: "Minhas metas", icon: Target },
  { key: "adiantamentos", label: "Meus adiantamentos", icon: HandCoins },
];

const dateBR = (d) => { if (!d) return "-"; const [y,m,day] = d.split("-"); return `${day}/${m}/${y}`; };
const BRL = (v) => `R$ ${Number(v || 0).toFixed(2)}`;

export default function Admin() {
  const { user } = useAuth();
  const isMaster = user?.role === "master" || user?.role === "admin";
  const recep = isRecep(user);
  const { has, tenant } = useTenant();
  // Quem já assinou vê só o painel da barbearia (igual ao do Lucas): nada de plano, pagamento ou pedidos do GestorBarber.
  const trialRaw = tenant.trial || user?.trial || null;
  const trial = trialRaw && trialRaw.status !== "assinante" ? trialRaw : null;
  // Conta de teste: abas fora do plano aparecem com cadeado (clicar pede a liberação). Master GestorBarber: aba própria.
  const base = (isMaster ? MASTER_TABS : recep ? RECEP_TABS : STAFF_TABS);
  // admin.gestorbarber.app.br: só o controle dos clientes do GestorBarber (sem as abas de uma barbearia)
  const painelMaster = isAdminHost();
  const tabs = painelMaster ? (user?.super ? [{ key: "gbmaster", label: "Seus clientes", icon: Sparkles }, { key: "marca-site", label: "Marca do GestorBarber", icon: Palette }] : [{ key: "semacesso", label: "Sem acesso", icon: Lock }]) : [
    ...(user?.super ? [{ key: "gbmaster", label: "Master GestorBarber", icon: Sparkles }] : []),
    ...base.filter(t => !t.feature || has(t.feature) || trial).map(t => ({ ...t, locked: !!(t.feature && !has(t.feature)) })),
  ];
  const [reqFeature, setReqFeature] = useState(null);
  const [unitName, setUnitName] = useState("");
  useEffect(() => {
    if (!recep) return;
    api.get("/units").then(r => setUnitName(r.data.find(u => u.id === user.unit_id)?.name || "")).catch(() => {});
  }, [recep, user]);
  const [tab, setTabRaw] = useState(() => {
    const q = new URLSearchParams(window.location.search).get("aba");
    let salva = null;   // volta na última aba aberta (não reseta para a primeira)
    try { salva = sessionStorage.getItem(ADMIN_TAB_KEY); } catch { /* sem storage */ }
    const k = q || salva;
    return tabs.some(t => t.key === k && !t.locked) ? k : tabs[0].key;
  });
  const setTab = (k) => {
    const t = tabs.find(x => x.key === k);
    if (t?.locked) { setReqFeature(t.feature); return; }
    setTabRaw(k);
  };
  // Atalho do menu do site (/admin?aba=...): abre direto a aba pedida
  const { search: buscaUrl } = useLocation();
  useEffect(() => {
    const a = new URLSearchParams(buscaUrl).get("aba");
    if (a && tabs.some(t => t.key === a)) { setTab(a); try { sessionStorage.setItem(ADMIN_TAB_KEY, a); } catch { /* sem storage */ } }
  }, [buscaUrl]); // eslint-disable-line react-hooks/exhaustive-deps
  const { reload: reloadTenant } = useTenant();
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("assinatura")) {   // volta da cobrança automática no cartão
      window.history.replaceState(null, "", "/admin");
      api.post("/gb/subscribe/sync").finally(() => setTimeout(reloadTenant, 4000));
      toast.success("Cartão cadastrado! A primeira cobrança é confirmada em instantes e depois renova sozinha todo mês.");
      return;
    }
    const st = q.get("pagamento");
    if (!st) return;
    const pid = q.get("payment_id") || q.get("collection_id");
    window.history.replaceState(null, "", q.get("aba") ? `/admin?aba=${q.get("aba")}` : "/admin");
    if (st === "success" && pid) {
      api.post("/gb/mp/confirm", null, { params: { payment_id: pid } }).finally(() => reloadTenant());
      toast.success("Pagamento aprovado! Obrigado por assinar o GestorBarber.");
    } else if (st === "pending") toast.info("Pagamento em análise. Assim que aprovar, a gente avisa por e-mail.");
    else toast.error("O pagamento não foi concluído. Você pode tentar de novo em Contratar.");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!trialRaw) return;
    const t = tabs.find(x => x.key === tab);
    api.post("/gb/activity", { detail: `Abriu ${t ? t.label : tab}` }).catch(() => {});
  }, [tab, trialRaw?.plan]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="max-w-[88rem] mx-auto px-6 lg:px-10 py-16" data-testid="admin-page">
      <div className="flex items-center gap-3 mb-3">
        <LayoutDashboard className="text-brand" size={18}/>
        <div className="label-eyebrow">{painelMaster ? "Painel Master · GestorBarber" : isMaster ? `Painel · ${tenant.name}` : recep ? `Recepção · ${unitName || "sua unidade"}` : "Área da Equipe"}</div>
      </div>
      <h1 className="font-display text-4xl sm:text-5xl mb-10">
        {painelMaster ? <>Seus <em className="text-brand not-italic">clientes</em>.</> : isMaster ? <>Controle <em className="text-brand not-italic">total</em>.</> : <>Hora de <em className="text-brand not-italic">trabalhar</em>.</>}
      </h1>

      {trialRaw && <DemoNotice trial={trialRaw} />}
      {trial && <TrialBar trial={trial} onRequest={(f) => setReqFeature(f || "")} />}
      {reqFeature !== null && <RequestModal feature={reqFeature} onClose={() => setReqFeature(null)} />}
      <PresencaEquipe />
      {recep && <RecepReminder onGo={() => setTab("appts")} />}

      <div className="lg:flex lg:gap-10 lg:items-start">
      {(!painelMaster || tabs.length > 1) && <AdminNav tabs={tabs} tab={tab} onChange={setTab} />}
      <div className="flex-1 min-w-0" id="admin-conteudo">

      {tab === "gbmaster" && user?.super && <GbMaster/>}
      {tab === "semacesso" && <div className="border border-white/5 bg-[#1D1F23] p-8 text-sm text-neutral-400">Este endereço é só do Master GestorBarber. Sua barbearia fica no endereço dela (nome.gestorbarber.app.br).</div>}
      {tab === "dash" && isMaster && <Dashboard onGo={setTab}/>}
      {tab === "comandas" && <Comandas/>}
      {tab === "vendas" && (isMaster || recep) && <VendasAvulsas/>}
      {tab === "atend" && (isMaster || recep) && <DayServices/>}
      {tab === "desk" && <BarberDesk/>}
      {tab === "appts" && (!isMaster && !recep ? <MyAgenda/> : <Appointments/>)}
      {tab === "queue" && <Queue/>}
      {tab === "plans" && (recep ? <RecepPlans/> : <PlansAdmin/>)}
      {tab === "finance" && <Finance/>}
      {tab === "closing" && <CashClosing/>}
      {tab === "commission" && <Commission/>}
      {tab === "metas" && isMaster && <Metas/>}
      {tab === "minhas-metas" && <MinhasMetas/>}
      {tab === "adiantamentos" && <Adiantamentos/>}
      {tab === "inventory" && <Inventory/>}
      {tab === "feedbacks" && <Feedbacks/>}
      {tab === "services" && <Services/>}
      {tab === "barbers" && <Barbers/>}
      {tab === "users" && <UsersPage kind="equipe"/>}
      {tab === "clients" && <UsersPage kind="clientes"/>}
      {tab === "historico" && (isMaster || recep) && <ClientsHistory/>}
      {tab === "marca" && isMaster && <TenantSettings/>}
      {tab === "marca-site" && user?.super && <TenantSettings plataforma/>}
      </div>
      </div>
    </div>
  );
}

const nowHM = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const waitingArrival = (a) => a.status === "confirmed" && !a.comanda_id && !a.checked_in_at && a.date === todayISO();

// Lembrete da recepção: agendamentos de hoje que ainda precisam de confirmação de presença.
function RecepReminder({ onGo }) {
  const { user } = useAuth();
  const [list, setList] = useState([]);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const load = () => api.get("/appointments", { params: { date: todayISO(), ...(user?.unit_id ? { unit_id: user.unit_id } : {}) } })
      .then(r => setList(r.data.filter(waitingArrival).sort((x, y) => (x.time || "").localeCompare(y.time || ""))))
      .catch(() => {});
    load(); const t = setInterval(load, 60000); return () => clearInterval(t);
  }, [user]);
  if (hidden || !list.length) return null;
  const late = list.filter(a => (a.time || "") <= nowHM());
  return (
    <div data-testid="recep-reminder" className="mb-8 border border-amber-500/40 bg-amber-500/5 p-4 flex flex-wrap items-center gap-3">
      <Bell size={18} className="text-amber-300 shrink-0" />
      <div className="flex-1 min-w-[220px] text-sm">
        <div className="text-amber-200 font-medium">{list.length} agendamento(s) hoje ainda sem confirmação de presença do cliente</div>
        <div className="text-[11px] text-neutral-500">O cliente confirma pelo link (e-mail automático 30 min antes ou WhatsApp). Sem confirmação no prazo de tolerância, o agendamento é cancelado.</div>
        <div className="text-xs text-neutral-400 mt-0.5 truncate">
          {list.slice(0, 6).map(a => `${a.time} ${a.user_name?.split(" ")[0]} (${a.barber_name?.split(" ")[0]})`).join(" · ")}{list.length > 6 ? " …" : ""}
          {late.length > 0 && <span className="text-red-300"> · {late.length} já no horário</span>}
        </div>
      </div>
      <button onClick={onGo} className="btn-gold px-4 py-2 rounded-full text-xs">Ver agendamentos</button>
      <button onClick={() => setHidden(true)} className="text-neutral-500 hover:text-white text-xs">fechar</button>
    </div>
  );
}

function Appointments() {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState("all");
  const { user: me } = useAuth();
  const [unitFilter, setUnitFilter] = useState(lockedUnit(me) || "");
  const [units, setUnits] = useState([]);
  const [barberFilter, setBarberFilter] = useState("");
  const [dateFilter, setDateFilter] = useState(isRecep(me) ? todayISO() : "");
  const [barberList, setBarberList] = useState([]);
  const [payDialog, setPayDialog] = useState(null); // { appt, mode: "complete" | "receive" }
  const [survey, setSurvey] = useState(null); // id do agendamento concluído
  const [loading, setLoading] = useState(true);

  const load = async () => {
    const params = {};
    if (unitFilter) params.unit_id = unitFilter;
    if (barberFilter) params.barber_id = barberFilter;
    if (dateFilter) params.date = dateFilter;
    try { const { data } = await api.get("/appointments", { params }); setItems(data); } catch { toast.error("Erro"); }
    finally { setLoading(false); }
  };
  useEffect(() => { (async () => { const u = await api.get("/units"); setUnits(scopeUnits(u.data, me)); })(); /* eslint-disable-next-line */ }, []);
  useEffect(() => { setLoading(true); load(); /* eslint-disable-next-line */ }, [unitFilter, barberFilter, dateFilter]);
  useEffect(() => {
    api.get("/barbers", { params: unitFilter ? { unit_id: unitFilter } : {} }).then(r => setBarberList(r.data)).catch(() => {});
    setBarberFilter("");
  }, [unitFilter]);

  const [escolherBarbeiro, setEscolherBarbeiro] = useState(null);
  const checkin = async (a) => {
    if (!window.confirm(`${a.user_name} chegou na unidade sem confirmar pelo link?\n\nA confirmação é feita pelo próprio cliente (e-mail ou WhatsApp). Use isto só se ele já estiver aqui.`)) return;
    if (!a.barber_id) { setEscolherBarbeiro(a); return; }   // agendou com "qualquer barbeiro"
    try {
      await api.post(`/appointments/${a.id}/checkin`);
      toast.success(`${a.user_name.split(" ")[0]} está na cadeira de ${a.barber_name}: aguardando atendimento`);
      load();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };

  const changeStatus = async (id, status, payment_method) => {
    try {
      const body = { status, ...(payment_method ? { payment_method } : {}) };
      const { data } = await api.patch(`/appointments/${id}/status`, body);
      if (data?.comanda_number) {
        toast.success(data.comanda_status === "paid"
          ? `Comanda Agendamento #${data.comanda_number} fechada e lançada no Caixa do Dia`
          : `Comanda Agendamento #${data.comanda_number} aguardando pagamento em Comandas`);
      } else toast.success("Atualizado");
      load();
      if (status === "completed") setSurvey(id);
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };

  const openComplete = (a) => {
    const doPlano = a.payment_status === "free" || (a.items || []).some(i => i.included);
    if (doPlano && !window.confirm(`Tem certeza que quer CONCLUIR o atendimento de ${a.user_name} (${a.service_name})?\n\nSe o cliente acabou de chegar, use "Confirmar presença".`)) return;
    if (a.paid || !(Number(a.service_price) > 0)) { changeStatus(a.id, "completed"); return; }
    setPayDialog({ appt: a, mode: "complete" });
  };
  const confirmPay = async (method) => {
    const { appt, mode } = payDialog;
    if (mode === "complete") {
      await changeStatus(appt.id, "completed", method);
    } else {
      try { await api.post(`/charges/appointment/${appt.id}/pay`, { method }); toast.success("Pagamento recebido"); load(); }
      catch (e) { toast.error(formatApiError(e.response?.data?.detail)); return; }
    }
    setPayDialog(null);
  };

  const filtered = items.filter(i => filter === "all" ? true : i.status === filter);
  if (dateFilter) filtered.sort((x, y) => (x.time || "").localeCompare(y.time || ""));
  const isTodayView = dateFilter === todayISO();
  const now = nowHM();
  const nextIdx = isTodayView ? filtered.findIndex(a => (a.time || "") >= now && a.status === "confirmed") : -1;

  return (
    <div data-testid="admin-appts">
      {(me?.role === "master" || me?.role === "admin") && <UnitBooking />}
      <div className="flex gap-2 mb-6 flex-wrap">
        {["all","confirmed","completed","cancelled"].map(s => (
          <button key={s} data-testid={`filter-${s}`} onClick={() => setFilter(s)}
            className={`px-3 py-1 border text-xs 
              ${filter === s ? "border-brand text-brand" : "border-white/10 text-neutral-400 hover:text-neutral-200"}`}>
            {s === "all" ? "Todos" : s === "confirmed" ? "Confirmados" : s === "completed" ? "Concluídos" : "Cancelados"}
          </button>
        ))}
      </div>
      <div className="flex gap-2 mb-6 flex-wrap items-center" data-testid="appt-filters">
        {!lockedUnit(me) && (
          <select value={unitFilter} onChange={e => setUnitFilter(e.target.value)} data-testid="appt-unit" className="input-dark px-3 py-2 rounded text-xs">
            <option value="">Todas as unidades</option>
            {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        )}
        <select value={barberFilter} onChange={e => setBarberFilter(e.target.value)} data-testid="appt-barber" className="input-dark px-3 py-2 rounded text-xs">
          <option value="">Todos os barbeiros</option>
          {barberList.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <input type="date" value={dateFilter} onChange={e => setDateFilter(e.target.value)} data-testid="appt-date" className="input-dark px-3 py-2 rounded text-xs" />
        <button onClick={() => setDateFilter(todayISO())} className={`px-3 py-2 border text-xs ${dateFilter === todayISO() ? "border-brand text-brand" : "border-white/10 text-neutral-400"}`}>Hoje</button>
        <button onClick={() => setDateFilter("")} className={`px-3 py-2 border text-xs ${!dateFilter ?"border-brand text-brand" : "border-white/10 text-neutral-400"}`}>Todas as datas</button>
        <span className="text-xs text-neutral-500 ml-auto">{filtered.length} agendamento(s){isTodayView ? ` · agora ${now}` : ""}</span>
      </div>
      {loading && <div className="text-sm text-brand animate-pulse">Carregando...</div>}
      <div className="overflow-x-auto border border-white/5">
        <table className="w-full text-sm">
          <thead className="bg-[#1D1F23] text-xs text-neutral-400">
            <tr>
              <th className="text-left px-4 py-3">Cliente</th>
              <th className="text-left px-4 py-3">Unidade</th>
              <th className="text-left px-4 py-3">Serviço</th>
              <th className="text-left px-4 py-3">Barbeiro</th>
              <th className="text-left px-4 py-3">Data</th>
              <th className="text-left px-4 py-3">Hora</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-left px-4 py-3">Pagto</th>
              <th className="text-right px-4 py-3">Ações</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((a, idx) => (
              <tr key={a.id} data-testid={`row-${a.id}`} className={`border-t ${idx === nextIdx ? "border-t-2 border-t-brand" : "border-white/5"} ${a.checked_in_at && !a.comanda_id && a.status === "confirmed" ? "bg-emerald-500/5" : ""}`}>
                <td className="px-4 py-3">
                  <div className="font-medium">{a.user_name}</div>
                  <div className="text-xs text-neutral-500">{a.user_email}</div>
                  {a.created_at && <div className="text-[11px] text-neutral-500 mt-0.5" data-testid={`booked-at-${a.id}`}>Agendou em {new Date(a.created_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", " às")}</div>}
                  {a.rescheduled_from && <div className="text-[11px] text-sky-300 mt-0.5" data-testid={`rescheduled-${a.id}`}>Remarcado pelo cliente · antes {(a.rescheduled_from.date || "").split("-").reverse().join("/")} às {a.rescheduled_from.time}</div>}
                </td>
                <td className="px-4 py-3">{a.unit_name || "-"}</td>
                <td className="px-4 py-3">{a.service_name}</td>
                <td className="px-4 py-3">{a.barber_name}</td>
                <td className="px-4 py-3">{dateBR(a.date)}</td>
                <td className="px-4 py-3 text-brand">{a.time}</td>
                <td className="px-4 py-3">
                  <span className={`text-xs px-2 py-1 border
                    ${a.status === "aguardando_pagamento" ? "border-amber-500/40 text-amber-300" :
                      a.status === "confirmed" ? "border-brand/40 text-brand" :
                      a.status === "cancelled" ? "border-red-500/40 text-red-400" :
                      "border-emerald-500/40 text-emerald-400"}`}>{a.status === "aguardando_pagamento" ? "aguardando pagamento" : a.status}</span>
                </td>
                <td className="px-4 py-3 text-neutral-400 text-xs">
                  <div className="flex flex-col items-start gap-1">
                    <PayBadge a={a} />
                    {Number(a.service_price) > 0 && <span>R$ {Number(a.service_price).toFixed(2).replace(".", ",")}{a.paid && a.payment_method ? ` · ${a.payment_method}` : ""}</span>}
                  </div>
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                    {me?.role !== "barbeiro" && (<>
                  {a.comanda_id && a.status === "confirmed" && <span className="text-xs text-sky-300 mr-3">Em atendimento (comanda)</span>}
                  {a.status === "confirmed" && !a.comanda_id && a.checked_in_at && (
                    <span className="text-xs text-emerald-300 mr-3 inline-flex items-center gap-1"><UserCheck size={13}/> Presente · aguardando atendimento</span>
                  )}
                  {a.status === "confirmed" && !a.comanda_id && !a.checked_in_at && !a.queue_id && a.date >= todayISO() && (
                    <span className="mr-3 inline-flex flex-col items-end align-middle">
                      <span className="text-xs text-amber-300">Aguardando o cliente confirmar</span>
                      <PresencaWhatsApp a={a} />
                    </span>
                  )}
                  {waitingArrival(a) && (
                    <button data-testid={`checkin-${a.id}`} onClick={() => checkin(a)} title="Use só se o cliente já estiver na unidade e não conseguiu confirmar pelo link"
                      className="text-xs text-neutral-400 hover:text-white mr-3"><UserCheck size={13} className="inline"/> Chegou sem confirmar</button>
                  )}
                  {a.status === "confirmed" && !a.comanda_id && (
                    <>
                      <button data-testid={`complete-${a.id}`} onClick={() => openComplete(a)}
                        className="text-xs text-emerald-400 hover:text-emerald-300 mr-3"><Check size={14} className="inline"/> Concluir</button>
                      <button data-testid={`cancel-${a.id}`} onClick={() => changeStatus(a.id, "cancelled")}
                        className="text-xs text-red-400 hover:text-red-300"><XCircle size={14} className="inline"/> Cancelar</button>
                    </>
                  )}
                  {a.comanda_id && a.status === "completed" && !a.paid && <span className="text-xs text-amber-300">Receber em Comandas</span>}
                  {a.status === "completed" && !a.paid && !a.comanda_id && Number(a.service_price) > 0 && (
                    <button data-testid={`receive-${a.id}`} onClick={() => setPayDialog({ appt: a, mode: "receive" })}
                      className="text-xs text-brand hover:text-brandlight"><Wallet size={14} className="inline"/> Receber</button>
                  )}
                </>)}
                  </td>
              </tr>
            ))}
            {filtered.length === 0 && !loading && (
              <tr><td colSpan={9} className="px-4 py-10 text-center text-neutral-500">Nenhum agendamento.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {payDialog && (
        <PayChoiceModal
          title={payDialog.mode === "complete" ? "Concluir atendimento" : "Receber pagamento"}
          subtitle={`${payDialog.appt.user_name} · ${payDialog.appt.service_name}`}
          amount={payDialog.appt.service_price}
          onClose={() => setPayDialog(null)} onConfirm={confirmPay} />
      )}
      {survey && <SurveyModal source="appointment" refId={survey} onClose={() => setSurvey(null)} />}
      {escolherBarbeiro && <CheckinBarber appt={escolherBarbeiro} onClose={() => setEscolherBarbeiro(null)}
        onDone={() => { setEscolherBarbeiro(null); load(); }} />}
    </div>
  );
}

function Services() {
  const [items, setItems] = useState([]);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: "", description: "", duration_min: 30, price: 50, category: "principal" });

  const load = async () => { const { data } = await api.get("/services"); setItems(data); };
  useEffect(() => { load(); }, []);

  const add = async (e) => {
    e.preventDefault();
    try {
      await api.post("/services", { ...form, duration_min: Number(form.duration_min), price: Number(form.price) });
      setForm({ name: "", description: "", duration_min: 30, price: 50, category: "principal" });
      toast.success("Serviço criado"); load();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };

  const saveEdit = async (s) => {
    try {
      await api.put(`/services/${s.id}`, {
        name: s.name, description: s.description,
        duration_min: Number(s.duration_min), price: Number(s.price),
        image: s.image || null, lookup_key: s.lookup_key || null, category: s.category || "principal",
      });
      toast.success("Atualizado"); setEditing(null); load();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };

  const del = async (id) => {
    if (!window.confirm("Excluir serviço?")) return;
    await api.delete(`/services/${id}`); toast.success("Excluído"); load();
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div data-testid="admin-services" className="grid lg:grid-cols-3 gap-8">
      <form onSubmit={add} className="border border-white/5 bg-[#1D1F23] p-6 space-y-4">
        <div className="flex items-center gap-2 text-brand"><Plus size={14}/><span className="label-eyebrow">Novo Serviço</span></div>
        <input data-testid="svc-name" required placeholder="Nome" value={form.name} onChange={set("name")} className="input-dark w-full px-3 py-2 rounded"/>
        <textarea data-testid="svc-desc" required placeholder="Descrição" value={form.description} onChange={set("description")} rows={3} className="input-dark w-full px-3 py-2 rounded"/>
        <div className="grid grid-cols-2 gap-3">
          <input data-testid="svc-duration" type="number" min="5" placeholder="Duração (min)" value={form.duration_min} onChange={set("duration_min")} className="input-dark px-3 py-2 rounded"/>
          <input data-testid="svc-price" type="number" min="0" step="0.01" placeholder="Preço R$" value={form.price} onChange={set("price")} className="input-dark px-3 py-2 rounded"/>
        </div>
        <select value={form.category} onChange={set("category")} className="input-dark w-full px-3 py-2 rounded">
          <option value="principal">Serviço principal</option>
          <option value="extra">Serviço extra</option>
        </select>
        <button data-testid="svc-add" className="btn-gold w-full py-2 rounded text-sm">Adicionar</button>
      </form>
      <div className="lg:col-span-2 space-y-3">
        {items.map(s => {
          const isEd = editing?.id === s.id;
          return (
            <div key={s.id} className="border border-white/5 bg-[#1D1F23] p-5">
              {!isEd ? (
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-display text-xl">{s.name} <span className="text-xs text-neutral-500 ml-2">{s.category === "extra" ? "Extra" : "Principal"}</span></div>
                    <div className="text-sm text-neutral-400">{s.description}</div>
                    <div className="text-xs text-neutral-500 mt-1">{s.duration_min} min · {BRL(s.price)}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <button data-testid={`edit-svc-${s.id}`} onClick={() => setEditing({ ...s })} className="text-neutral-400 hover:text-brand"><Pencil size={16}/></button>
                    <button data-testid={`del-svc-${s.id}`} onClick={() => del(s.id)} className="text-neutral-500 hover:text-red-400"><Trash2 size={16}/></button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <input value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} className="input-dark w-full px-3 py-2 rounded"/>
                  <textarea rows={2} value={editing.description} onChange={e => setEditing({ ...editing, description: e.target.value })} className="input-dark w-full px-3 py-2 rounded"/>
                  <div className="grid grid-cols-2 gap-3">
                    <input type="number" min="5" value={editing.duration_min} onChange={e => setEditing({ ...editing, duration_min: e.target.value })} className="input-dark px-3 py-2 rounded"/>
                    <input type="number" min="0" step="0.01" value={editing.price} onChange={e => setEditing({ ...editing, price: e.target.value })} className="input-dark px-3 py-2 rounded"/>
                  </div>
                  <select value={editing.category || "principal"} onChange={e => setEditing({ ...editing, category: e.target.value })} className="input-dark w-full px-3 py-2 rounded">
                    <option value="principal">Serviço principal</option>
                    <option value="extra">Serviço extra</option>
                  </select>
                  <div className="flex gap-2">
                    <button onClick={() => setEditing(null)} className="btn-ghost-gold flex-1 py-2 rounded text-sm">Cancelar</button>
                    <button data-testid={`save-svc-${s.id}`} onClick={() => saveEdit(editing)} className="btn-gold flex-1 py-2 rounded text-sm flex items-center gap-2 justify-center"><Save size={13}/> Salvar</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Barbers() {
  const [items, setItems] = useState([]);
  const [units, setUnits] = useState([]);
  const [form, setForm] = useState({ name: "", specialty: "", bio: "", photo: "", unit_id: "" });
  const [editing, setEditing] = useState(null);
  const [linksVer, setLinksVer] = useState(0);      // recarrega os links depois de salvar
  const [linksInfo, setLinksInfo] = useState(null);

  const load = async () => { const { data } = await api.get("/barbers"); setItems(data); setLinksVer(v => v + 1); };
  useEffect(() => {
    (async () => {
      const [b, u] = await Promise.all([api.get("/barbers"), api.get("/units")]);
      setItems(b.data); setUnits(u.data);
      if (u.data[0]) setForm(f => ({ ...f, unit_id: u.data[0].id }));
    })();
  }, []);

  const add = async (e) => {
    e.preventDefault();
    if (!form.unit_id) { toast.error("Escolha a unidade"); return; }
    try { await api.post("/barbers", form); setForm({ name:"", specialty:"", bio:"", photo:"", unit_id: form.unit_id }); toast.success("Barbeiro criado"); load(); }
    catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };

  const saveEdit = async (b) => {
    try {
      await api.put(`/barbers/${b.id}`, {
        name: b.name, specialty: b.specialty, bio: b.bio, photo: b.photo,
        unit_id: b.unit_id, schedule: b.schedule, intervalo: (b.intervalo || "").trim(), slug: (b.slug || "").trim().toLowerCase(), commission_pct: Number(b.commission_pct),
      });
      toast.success("Atualizado"); setEditing(null); load();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };

  const del = async (id) => {
    if (!window.confirm("Excluir barbeiro?")) return;
    await api.delete(`/barbers/${id}`); toast.success("Excluído"); load();
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const { user: me } = useAuth();
  const isMaster = me?.role === "master" || me?.role === "admin";
  return (
    <div>
    {isMaster && <TeamTransfer onDone={load} />}
    {isMaster && <BarberLinks key={linksVer} onData={setLinksInfo} />}
    <div data-testid="admin-barbers" className="grid lg:grid-cols-3 gap-8">
      <form onSubmit={add} className="border border-white/5 bg-[#1D1F23] p-6 space-y-4">
        <div className="flex items-center gap-2 text-brand"><Plus size={14}/><span className="label-eyebrow">Novo Barbeiro</span></div>
        <select data-testid="bar-unit" value={form.unit_id} onChange={set("unit_id")} className="input-dark w-full px-3 py-2 rounded">
          <option value="">Unidade…</option>
          {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <input data-testid="bar-name" required placeholder="Nome" value={form.name} onChange={set("name")} className="input-dark w-full px-3 py-2 rounded"/>
        <input data-testid="bar-spec" placeholder="Especialidade (opcional)" value={form.specialty} onChange={set("specialty")} className="input-dark w-full px-3 py-2 rounded"/>
        <textarea data-testid="bar-bio" placeholder="Bio (opcional)" value={form.bio} onChange={set("bio")} rows={3} className="input-dark w-full px-3 py-2 rounded"/>
        <input data-testid="bar-photo" placeholder="URL da foto (opcional)" value={form.photo} onChange={set("photo")} className="input-dark w-full px-3 py-2 rounded"/>
        <button data-testid="bar-add" className="btn-gold w-full py-2 rounded text-sm">Adicionar</button>
      </form>
      <div className="lg:col-span-2 space-y-4">
        {items.map(b => {
          const isEd = editing?.id === b.id;
          return (
            <div key={b.id} className="border border-white/5 bg-[#1D1F23] p-5">
              {!isEd ? (
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-4">
                  <Avatar name={b.name} photo={b.photo} size={56} />
                  <div>
                    <div className="font-display text-xl">{b.name}</div>
                    <div className="text-xs text-brand mt-1">{b.specialty}</div>
                    <div className="text-xs text-neutral-500 mt-1 flex items-center gap-3">
                      <span className="flex items-center gap-1"><MapPin size={10}/> {units.find(u => u.id === b.unit_id)?.name || "-"}</span>
                      <span className="flex items-center gap-1"><Percent size={10}/> {Number(b.commission_pct || 50).toFixed(0)}% comissão</span>
                      <span>{b.intervalo ? `Intervalo ${b.intervalo}` : "Sem intervalo"}</span>
                    </div>
                    {b.bio && <p className="text-sm text-neutral-400 mt-3 leading-relaxed max-w-md">{b.bio}</p>}
                  </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <button data-testid={`edit-bar-${b.id}`} onClick={() => setEditing({ ...b, commission_pct: b.commission_pct ?? 50 })} className="text-neutral-400 hover:text-brand"><Pencil size={16}/></button>
                    <button data-testid={`del-bar-${b.id}`} onClick={() => del(b.id)} className="text-neutral-500 hover:text-red-400"><Trash2 size={16}/></button>
                  </div>
                </div>
              ) : (
                <BarberEditor b={editing} setB={setEditing} units={units} links={linksInfo} onCancel={() => setEditing(null)} onSave={() => saveEdit(editing)}/>
              )}
            </div>
          );
        })}
      </div>
    </div>
    </div>
  );
}

const WEEKDAYS = [
  { k: "0", l: "Segunda" }, { k: "1", l: "Terça" }, { k: "2", l: "Quarta" },
  { k: "3", l: "Quinta" }, { k: "4", l: "Sexta" }, { k: "5", l: "Sábado" }, { k: "6", l: "Domingo" }
];
function BarberEditor({ b, setB, units, links, onCancel, onSave }) {
  const setK = (k, v) => setB({ ...b, [k]: v });
  const slugPrev = b.slug || "nome";
  const linkPrev = `${(links?.base || window.location.origin).replace(/^https?:\/\//, "")}/b/${slugPrev}`;
  const setSched = (day, v) => setB({ ...b, schedule: { ...(b.schedule || {}), [day]: v } });
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <input value={b.name} onChange={e => setK("name", e.target.value)} placeholder="Nome" className="input-dark px-3 py-2 rounded"/>
        <select value={b.unit_id} onChange={e => setK("unit_id", e.target.value)} className="input-dark px-3 py-2 rounded">
          {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </div>
      <input value={b.specialty} onChange={e => setK("specialty", e.target.value)} placeholder="Especialidade" className="input-dark w-full px-3 py-2 rounded"/>
      <textarea value={b.bio} rows={2} onChange={e => setK("bio", e.target.value)} placeholder="Bio" className="input-dark w-full px-3 py-2 rounded"/>
      <input value={b.photo || ""} onChange={e => setK("photo", e.target.value)} placeholder="URL foto" className="input-dark w-full px-3 py-2 rounded"/>
      <div className="flex flex-wrap items-center gap-3">
        <label className="label-eyebrow w-28">Nome no link</label>
        <input data-testid={`bar-slug-${b.id}`} value={b.slug || ""} placeholder="gabriel"
          onChange={e => setK("slug", e.target.value.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, ""))}
          className="input-dark flex-1 px-3 py-2 rounded font-mono text-sm"/>
        <span className="w-full text-[11px] text-neutral-500">Link de agendamento dele: <span className="font-mono text-neutral-300">{linkPrev}</span> · só letras, números e hífen</span>
      </div>
      <div className="flex items-center gap-3">
        <label className="label-eyebrow w-28">Comissão %</label>
        <input type="number" min="0" max="100" value={b.commission_pct ?? 50} onChange={e => setK("commission_pct", e.target.value)} className="input-dark flex-1 px-3 py-2 rounded"/>
      </div>
      <div className="border-t border-white/5 pt-3">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <label className="label-eyebrow text-neutral-400">Intervalo (almoço)</label>
          <input data-testid={`bar-intervalo-${b.id}`} value={b.intervalo || ""} placeholder="12:00-13:00 ou vazio"
            onChange={e => setK("intervalo", e.target.value)} className="input-dark w-40 px-3 py-1 rounded text-sm"/>
          <span className="text-[11px] text-neutral-500">Vale todos os dias que ele trabalha. Nesse horário ninguém agenda com ele.</span>
        </div>
        <div className="label-eyebrow mb-3 text-neutral-400">Agenda semanal (HH:MM-HH:MM · vazio = folga · dia com pausa diferente: 08:00-12:00, 14:00-20:00)</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {WEEKDAYS.map(w => (
            <div key={w.k} className="flex items-center gap-3">
              <span className="w-20 text-xs text-neutral-500">{w.l}</span>
              <input value={(b.schedule || {})[w.k] || ""} placeholder="08:00-20:00 ou vazio"
                onChange={e => setSched(w.k, e.target.value)} className="input-dark flex-1 px-3 py-1 rounded text-sm"/>
            </div>
          ))}
        </div>
      </div>
      <div className="flex gap-2 pt-2">
        <button onClick={onCancel} className="btn-ghost-gold flex-1 py-2 rounded text-sm">Cancelar</button>
        <button data-testid={`save-bar-${b.id}`} onClick={onSave} className="btn-gold flex-1 py-2 rounded text-sm flex items-center gap-2 justify-center"><Save size={13}/> Salvar</button>
      </div>
    </div>
  );
}
