import React, { useEffect, useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";
import { lockedUnit, scopeUnits } from "../lib/units";
import { waChargeLink, waNumber, firstName } from "../lib/whatsapp";
import { dBR } from "../lib/dates";
import { tenantNow, siteHost, useTenant } from "../contexts/TenantContext";

import ChargeAllModal from "../components/ChargeAllModal";
import Icon3D from "../components/Icon3D";
import Desempenho from "../components/Desempenho";
import {
  Clock, TrendingUp, DollarSign, CalendarCheck, Crown, Tag, Receipt, Hourglass, Package,
  MessageCircle, ChevronLeft, ChevronRight, Trophy, Coins, Repeat, Cake, Scissors, ArrowUp, ArrowDown, Inbox, BarChart3,
} from "lucide-react";

const BRL = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const NUM = (v) => Number(v || 0).toLocaleString("pt-BR");
const PCT = (v) => `${Number(v || 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

const waText = (phone, text) => { const n = waNumber(phone); return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : ""; };
const msgRecompra = (name) => `Olá, ${firstName(name) || "tudo bem"}!\n\nAqui é da ${tenantNow().name}! Sentimos sua falta por aqui.\n\nQue tal deixar o visual em dia? Agende pelo site ${siteHost()} ou venha direto para a fila.\n\nTe esperamos!`;
const msgAniver = (name) => `Olá, ${firstName(name) || ""}!\n\nA ${tenantNow().name} deseja um feliz aniversário! Que seu novo ano seja cheio de conquistas e estilo.\n\nVenha comemorar com a gente: seu visual merece!`;

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

// ---------------- peças visuais ----------------
function IconTile({ icon, tone = "gold" }) {
  return <Icon3D icon={icon} tone={tone} />;
}

// Foto do barbeiro como ícone (iniciais quando não há foto ou o link falha)
export function Avatar({ name, photo, size = 48, ring = false, live = false }) {
  const [err, setErr] = useState(false);
  const ini = (name || "?").split(" ").filter(Boolean).slice(0, 2).map(p => p[0]).join("").toUpperCase();
  const ringCls = ring ? "ring-2 ring-brand ring-offset-2 ring-offset-[#17181B]" : "ring-1 ring-white/10";
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      {photo && !err ? (
        <img src={photo} alt={name} onError={() => setErr(true)} className={`w-full h-full rounded-full object-cover ${ringCls}`} />
      ) : (
        <div className={`w-full h-full rounded-full flex items-center justify-center font-semibold bg-gradient-to-br from-brand/30 to-brand/5 text-brandlight ${ringCls}`}
          style={{ fontSize: size * 0.36 }}>{ini}</div>
      )}
      {live && <span className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-[#17181B] animate-pulse" />}
    </div>
  );
}

function Card({ children, className = "", alert = false }) {
  return <div className={`rounded-2xl border bg-[#17181B] ${alert ? "border-red-500/40" : "border-white/[0.06]"} shadow-[0_8px_30px_rgba(0,0,0,0.25)] ${className}`}>{children}</div>;
}

function SectionTitle({ dot = "bg-brand", title, sub }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-4">
      <span className={`w-2.5 h-2.5 rounded-full ${dot} self-center`} />
      <h2 className="text-base font-semibold text-white">{title}</h2>
      {sub && <span className="text-xs text-neutral-500">{sub}</span>}
    </div>
  );
}

function Empty({ text = "Não há itens para exibir no momento." }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-10 text-neutral-500 text-sm text-center">
      <Inbox size={44} className="text-neutral-700" strokeWidth={1.2} />{text}
    </div>
  );
}

function ListCard({ icon, tone, title, sub, count, countTone = "text-white", items, render, perPage = 4, empty, footer, alert }) {
  const [page, setPage] = useState(0);
  const list = items || [];
  const pages = Math.max(1, Math.ceil(list.length / perPage));
  useEffect(() => { if (page >= pages) setPage(0); }, [pages, page]);
  const slice = list.slice(page * perPage, page * perPage + perPage);
  return (
    <Card alert={alert} className="flex flex-col">
      <div className="flex items-start gap-4 p-5 border-b border-white/[0.06]">
        <IconTile icon={icon} tone={tone} />
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-white">{title}</div>
          {sub && <div className="text-xs text-neutral-500 mt-0.5">{sub}</div>}
        </div>
        <div className={`font-display text-3xl ${countTone}`}>{count ?? list.length}</div>
      </div>
      <div className="flex-1 px-3 py-2 divide-y divide-white/[0.05]">
        {slice.length === 0 ? <Empty text={empty} /> : slice.map((it, i) => render(it, page * perPage + i))}
      </div>
      {(pages > 1 || footer) && (
        <div className="flex items-center justify-between px-5 py-3 border-t border-white/[0.06] text-xs text-neutral-400">
          {pages > 1 ? (
            <div className="flex items-center gap-2">
              <button onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0} className="p-1 disabled:opacity-30 hover:text-white"><ChevronLeft size={15} /></button>
              <span>{page * perPage + 1}–{Math.min((page + 1) * perPage, list.length)} de {list.length}</span>
              <button onClick={() => setPage(p => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1} className="p-1 disabled:opacity-30 hover:text-white"><ChevronRight size={15} /></button>
            </div>
          ) : <span />}
          {footer}
        </div>
      )}
    </Card>
  );
}

function Row({ left, title, sub, right }) {
  return (
    <div className="flex items-center gap-3 px-2 py-3">
      {left}
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium text-white truncate">{title}</div>
        {sub && <div className="text-xs text-neutral-500 truncate">{sub}</div>}
      </div>
      {right}
    </div>
  );
}

function WaBtn({ href, title = "WhatsApp" }) {
  if (!href) return <span className="text-[10px] text-neutral-600">sem telefone</span>;
  return (
    <a href={href} target="_blank" rel="noreferrer" title={title}
      className="w-9 h-9 rounded-full bg-emerald-600 hover:bg-emerald-500 flex items-center justify-center text-white shrink-0">
      <MessageCircle size={16} />
    </a>
  );
}

function Initials({ name }) {
  const ini = (name || "?").split(" ").filter(Boolean).slice(0, 2).map(p => p[0]).join("").toUpperCase();
  return <div className="w-9 h-9 rounded-full bg-sky-500/15 text-sky-300 text-xs font-semibold flex items-center justify-center shrink-0">{ini}</div>;
}

// ---------------- painel ----------------
export default function Dashboard({ onGo }) {
  const { user } = useAuth();
  const lock = lockedUnit(user);
  const isMaster = user?.role === "master" || user?.role === "admin";
  const [tab, setTab] = useState("hoje");
  const [units, setUnits] = useState([]);
  const [unit, setUnit] = useState(lock || "");
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => { api.get("/units").then(r => setUnits(scopeUnits(r.data, user))).catch(() => {}); /* eslint-disable-next-line */ }, []);
  useEffect(() => {
    setErr("");
    api.get("/dashboard/overview", { params: unit ? { unit_id: unit } : {} })
      .then(r => setD(r.data)).catch(() => setErr("Não foi possível carregar o painel."));
  }, [unit]);

  const hoje = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const unitName = units.find(u => u.id === unit)?.name;

  return (
    <div data-testid="dashboard" className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-3xl font-semibold text-white">{greeting()}, {firstName(user?.name)}</div>
          <div className="text-sm text-neutral-500 mt-1 first-letter:uppercase">{hoje} · visão geral {unitName ? `da unidade ${unitName}` : "da barbearia"}</div>
        </div>
        {!lock && units.length > 1 && (
          <select value={unit} onChange={e => setUnit(e.target.value)} className="input-dark px-4 py-2.5 rounded-xl text-sm">
            <option value="">Todas as unidades</option>
            {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        )}
      </div>

      <div className="inline-flex p-1.5 rounded-2xl bg-[#17181B] border border-white/[0.06] gap-1">
        {[["hoje", "Hoje", Clock], ["desempenho", "Desempenho", BarChart3], ["crescimento", "Crescimento", TrendingUp]].map(([k, l, I]) => (
          <button key={k} onClick={() => setTab(k)} data-testid={`dash-${k}`}
            className={`px-5 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-colors ${tab === k ? "bg-brand text-black shadow" : "text-neutral-400 hover:text-white"}`}>
            <I size={16} /> {l}
          </button>
        ))}
      </div>

      {tab === "desempenho" && <Desempenho unit={unit} />}
      {tab !== "desempenho" && err && <div className="text-red-400 text-sm">{err}</div>}
      {tab !== "desempenho" && !d && !err && <div className="py-16 text-center text-brand animate-pulse">Carregando painel…</div>}
      {d && tab === "hoje" && <Hoje d={d} isMaster={isMaster} onGo={onGo} />}
      {d && tab === "crescimento" && <Crescimento d={d} isMaster={isMaster} />}
    </div>
  );
}

function Chip({ up, children }) {
  return (
    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full inline-flex items-center gap-1 ${up ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400"}`}>
      {up ? <ArrowUp size={12} /> : <ArrowDown size={12} />}{children}
    </span>
  );
}

function Hoje({ d, isMaster, onGo }) {
  const { has } = useTenant();
  const f = d.faturamento;
  const [cobrar, setCobrar] = useState(false);
  const kpis = [
    { icon: DollarSign, tone: "green", label: "Faturamento do mês", value: BRL(f.mes),
      chips: f.variacao != null ? [{ up: f.variacao >= 0, text: `${f.variacao >= 0 ? "+" : ""}${PCT(f.variacao)}` }] : null,
      foot: [["Mês passado", BRL(f.mes_anterior)], ["Acumulado no ano", BRL(f.ano)]] },
    { icon: CalendarCheck, tone: "blue", label: "Ocupação da equipe hoje", value: PCT(d.ocupacao.pct),
      bar: { pct: d.ocupacao.pct, meta: d.ocupacao.meta }, foot: [["Meta", `${d.ocupacao.meta}%`], ["Na fila agora", NUM(d.fila_agora)]] },
    { icon: Crown, tone: "violet", label: "Planos ativos", value: NUM(d.planos.ativos),
      chips: [{ up: true, text: d.planos.vendidos_mes }, { up: false, text: d.planos.cancelados_mes }],
      foot: [["Vendidos · cancelados no mês", `${d.planos.vendidos_mes} · ${d.planos.cancelados_mes}`]] },
    { icon: Tag, tone: "amber", label: "Ticket médio", value: BRL(d.ticket.valor), foot: [["Comandas pagas no mês", NUM(d.ticket.comandas)]] },
    { icon: Receipt, tone: "gray", label: "Comandas abertas", value: NUM(d.comandas.abertas),
      link: onGo ? { text: "Ver comandas", go: () => onGo("comandas") } : null },
  ];
  const ativos = d.equipe.filter(b => b.trabalha_hoje);
  const folga = d.equipe.filter(b => !b.trabalha_hoje);

  return (
    <div className="space-y-10">
      <section>
        <SectionTitle dot="bg-sky-500" title="Saúde do negócio" sub="como a barbearia está agora" />
        <div className="grid sm:grid-cols-2 xl:grid-cols-5 gap-4">
          {kpis.map(k => (
            <Card key={k.label} className="p-5 flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <IconTile icon={k.icon} tone={k.tone} />
                {k.chips && <div className="flex flex-wrap justify-end gap-1.5">{k.chips.map((c, i) => <Chip key={i} up={c.up}>{c.text}</Chip>)}</div>}
              </div>
              <div className="text-sm text-neutral-400 mt-4">{k.label}</div>
              <div className="text-3xl font-bold text-white mt-1 tracking-tight">{k.value}</div>
              {k.bar && (
                <div className="mt-4 h-2 rounded-full bg-white/5 relative overflow-hidden">
                  <div className={`h-full rounded-full ${k.bar.pct >= k.bar.meta ? "bg-emerald-400" : "bg-sky-400"}`} style={{ width: `${Math.min(100, k.bar.pct)}%` }} />
                  <div className="absolute top-0 h-full w-0.5 bg-white/40" style={{ left: `${k.bar.meta}%` }} />
                </div>
              )}
              <div className="mt-auto pt-4 space-y-1.5">
                {(k.foot || []).map(([a, b]) => (
                  <div key={a} className="flex justify-between gap-2 text-xs border-t border-white/[0.06] pt-2"><span className="text-neutral-500">{a}</span><span className="text-neutral-200 font-medium">{b}</span></div>
                ))}
                {k.link && <button onClick={k.link.go} className="text-sm font-semibold text-brand hover:text-brandlight inline-flex items-center gap-1">{k.link.text} <ChevronRight size={14} /></button>}
              </div>
            </Card>
          ))}
        </div>
      </section>

      <section>
        <SectionTitle dot="bg-brand" title="Equipe hoje" sub={`${ativos.length} barbeiro(s) na escala${folga.length ? ` · ${folga.length} de folga` : ""}`} />
        {d.equipe.length === 0 ? <Card><Empty text="Nenhum barbeiro cadastrado." /></Card> : (
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
            {[...ativos, ...folga].map(b => (
              <Card key={b.id} className={`p-5 flex flex-col items-center text-center ${b.trabalha_hoje ? "" : "opacity-50"}`}>
                <Avatar name={b.name} photo={b.photo} size={76} ring={!!b.atendendo} live={!!b.atendendo} />
                <div className="mt-3 font-semibold text-white leading-tight">{b.name.split(" ").slice(0, 2).join(" ")}</div>
                <div className="text-[11px] text-neutral-500">{b.unit_name || "-"}</div>
                {b.atendendo
                  ? <div className="mt-2 text-[11px] px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 truncate max-w-full">Atendendo {firstName(b.atendendo)}</div>
                  : <div className="mt-2 text-[11px] px-2.5 py-1 rounded-full bg-white/5 text-neutral-400">{b.trabalha_hoje ? "Livre" : "Folga"}</div>}
                <div className="grid grid-cols-2 gap-2 w-full mt-4">
                  <div className="rounded-xl bg-white/[0.03] py-2"><div className="text-lg font-bold text-white">{b.atendimentos_hoje}</div><div className="text-[10px] text-neutral-500">atendidos</div></div>
                  <div className="rounded-xl bg-white/[0.03] py-2"><div className="text-lg font-bold text-white">{b.agendados_hoje}</div><div className="text-[10px] text-neutral-500">na agenda</div></div>
                </div>
                {b.trabalha_hoje && (
                  <div className="w-full mt-3">
                    <div className="flex justify-between text-[10px] text-neutral-500 mb-1"><span>Ocupação</span><span>{PCT(b.ocupacao)}</span></div>
                    <div className="h-1.5 rounded-full bg-white/5"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, b.ocupacao)}%` }} /></div>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionTitle dot="bg-red-500" title="Precisa de ação hoje" sub="dinheiro parado e pendências — resolva direto daqui" />
        <div className="grid lg:grid-cols-2 gap-4">
          <ListCard icon={Hourglass} tone="amber" title="Clientes com pagamento em aberto" sub="mensalidade vencida — cobre pelo WhatsApp"
            items={d.inadimplentes} countTone="text-amber-400" empty="Nenhum cliente em atraso."
            footer={d.inadimplentes.length > 0 && has("planos_assinatura") && <button onClick={() => setCobrar(true)} data-testid="charge-all-open"
              className="px-4 py-1.5 rounded-full bg-amber-500 hover:bg-amber-400 text-black font-semibold inline-flex items-center gap-1.5"><MessageCircle size={13} /> Cobrar todos</button>}
            render={(c) => (
              <Row key={c.user_id} left={<Initials name={c.name} />} title={c.name}
                sub={`Plano ${c.plan_name} · venceu ${dBR(c.due_date)} · ${BRL(c.price)}`}
                right={<WaBtn href={waChargeLink(c.phone, c.name)} title="Cobrar no WhatsApp" />} />
            )} />
          <ListCard icon={Package} tone="red" title="Produtos com estoque mínimo" sub="reponha antes de faltar na venda"
            items={d.estoque_minimo} countTone="text-red-400" alert={d.estoque_minimo.length > 0} empty="Estoque em dia."
            footer={onGo && <button onClick={() => onGo("inventory")} className="font-semibold text-brand inline-flex items-center gap-1">Ver estoque <ChevronRight size={13} /></button>}
            render={(p) => (
              <Row key={p.id + p.unit_name}
                left={p.photo ? <img src={p.photo} alt="" className="w-9 h-9 rounded-lg object-cover" onError={e => { e.currentTarget.style.display = "none"; }} />
                  : <div className="w-9 h-9 rounded-lg bg-sky-500/15 text-sky-300 flex items-center justify-center"><Package size={16} /></div>}
                title={p.name} sub={`${p.unit_name} · atual ${p.quantity} / mín ${p.min_qty}`}
                right={<span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-red-500/15 text-red-400">repor</span>} />
            )} />
          <ListCard icon={Receipt} tone="gray" title="Comandas aguardando pagamento" sub="atendimento finalizado, falta receber"
            items={d.comandas.aguardando} empty="Nenhuma comanda esperando pagamento."
            footer={onGo && <button onClick={() => onGo("comandas")} className="font-semibold text-brand inline-flex items-center gap-1">Ir para Comandas <ChevronRight size={13} /></button>}
            render={(c) => (
              <Row key={c.id} left={<Initials name={c.user_name} />} title={c.user_name}
                sub={`${c.kind_label || (c.source === "queue" ? "Comanda Fila" : "Comanda Agendamento")} #${c.number} · ${c.barber_name}`}
                right={c.total != null ? <span className="text-sm font-semibold text-amber-300">{BRL(c.total)}</span> : null} />
            )} />
          <FichasCard d={d} isMaster={isMaster} compact />
        </div>
      </section>
      {cobrar && <ChargeAllModal list={d.inadimplentes} onClose={() => setCobrar(false)} />}
    </div>
  );
}

function FichasCard({ d, isMaster, compact = false }) {
  const list = d.fichas.barbeiros;
  const medal = ["text-brand", "text-neutral-300", "text-amber-600"];
  return (
    <Card className="flex flex-col">
      <div className="flex items-start gap-4 p-5 border-b border-white/[0.06]">
        <IconTile icon={Coins} tone="gold" />
        <div className="flex-1">
          <div className="font-semibold text-white">Recompensa · fichas da {d.fichas.quinzena}ª quinzena</div>
          <div className="text-xs text-neutral-500 mt-0.5">serviços do plano feitos em assinantes — base do repasse</div>
        </div>
        <div className="text-right">
          <div className="font-display text-3xl text-brand">{NUM(d.fichas.total)}</div>
          {isMaster && d.fichas.valor_ficha > 0 && <div className="text-[10px] text-neutral-500">{BRL(d.fichas.valor_ficha)} / ficha</div>}
        </div>
      </div>
      <div className="px-3 py-2 divide-y divide-white/[0.05]">
        {list.length === 0 ? <Empty text="Nenhuma ficha nesta quinzena ainda." /> : list.slice(0, compact ? 5 : 50).map((b, i) => (
          <div key={b.barber_id} className="flex items-center gap-3 px-2 py-3">
            <div className={`w-6 text-center ${i < 3 ? medal[i] : "text-neutral-500"}`}>{i < 3 ? <Trophy size={16} className="inline" /> : <span className="text-xs">{i + 1}</span>}</div>
            <Avatar name={b.barber_name} photo={b.photo} size={40} ring={i === 0} />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-white truncate">{b.barber_name}</div>
              <div className="h-1.5 rounded-full bg-white/5 mt-1.5"><div className="h-full rounded-full bg-gradient-to-r from-brand to-brandlight" style={{ width: `${b.percentual || 0}%` }} /></div>
            </div>
            <div className="text-right w-24">
              <div className="text-sm font-bold text-white">{NUM(b.fichas)} <span className="text-[10px] font-normal text-neutral-500">fichas</span></div>
              {isMaster && b.repasse != null ? <div className="text-[11px] text-brand">{BRL(b.repasse)}</div> : <div className="text-[11px] text-neutral-500">{PCT(b.percentual)}</div>}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function Crescimento({ d, isMaster }) {
  const origem = Object.entries(d.origem);
  const totalOrig = origem.reduce((t, [, v]) => t + v, 0);
  const cores = ["bg-brand", "bg-sky-400", "bg-violet-400"];
  const trophy = ["bg-brand/15 text-brand", "bg-white/10 text-neutral-300", "bg-amber-700/20 text-amber-500"];

  return (
    <div className="space-y-10">
      <section>
        <SectionTitle dot="bg-emerald-500" title="Oportunidades de receita" sub="não é urgente, mas vira dinheiro se você trabalhar" />
        <div className="grid lg:grid-cols-2 gap-4">
          <FichasCard d={d} isMaster={isMaster} />

          <ListCard icon={DollarSign} tone="blue" title="Clientes que mais compram" sub="top 10 do mês · comandas + assinatura"
            items={d.top_clientes} perPage={10} empty="Sem compras neste mês."
            render={(c, i) => (
              <Row key={c.user_id}
                left={<div className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold ${i < 3 ? trophy[i] : "bg-sky-500/10 text-sky-300"}`}>{i < 3 ? <Trophy size={15} /> : i + 1}</div>}
                title={c.name} sub={[c.plano && `Plano ${c.plano}`, c.visitas ? `${c.visitas} visita(s)` : null].filter(Boolean).join(" · ")}
                right={<span className="text-sm font-semibold text-neutral-200">{BRL(c.total)}</span>} />
            )} />

          <Card className="flex flex-col">
            <div className="flex items-start gap-4 p-5 border-b border-white/[0.06]">
              <IconTile icon={Scissors} tone="violet" />
              <div className="flex-1"><div className="font-semibold text-white">Origem dos atendimentos</div><div className="text-xs text-neutral-500 mt-0.5">de onde vêm seus clientes · últimos 30 dias</div></div>
              <div className="font-display text-3xl text-white">{NUM(totalOrig)}</div>
            </div>
            <div className="p-5 space-y-5">
              {origem.map(([k, v], i) => (
                <div key={k}>
                  <div className="flex justify-between text-sm mb-2"><span className="text-neutral-200 font-medium">{k}</span><span className="text-neutral-400"><strong className="text-white">{v}</strong> ({PCT(totalOrig ? v / totalOrig * 100 : 0)})</span></div>
                  <div className="h-2.5 rounded-full bg-white/5"><div className={`h-full rounded-full ${cores[i % 3]}`} style={{ width: `${totalOrig ? v / totalOrig * 100 : 0}%` }} /></div>
                </div>
              ))}
            </div>
          </Card>

          <ListCard icon={Repeat} tone="green" title="Recompra prevista" sub="cliente já deveria ter voltado — chame agora"
            items={d.recompra} perPage={5} empty="Todo mundo voltou em menos de 30 dias."
            render={(c) => (
              <Row key={c.user_id} left={<Initials name={c.name} />} title={c.name}
                sub={`última visita ${dBR(c.last)} · há ${c.dias} dias`}
                right={<WaBtn href={waText(c.phone, msgRecompra(c.name))} title="Chamar no WhatsApp" />} />
            )} />
        </div>
      </section>

      <section>
        <Card>
          <div className="flex items-start gap-4 p-5 border-b border-white/[0.06]">
            <IconTile icon={Cake} tone="pink" />
            <div className="flex-1"><div className="font-semibold text-white">Aniversariantes da semana</div><div className="text-xs text-neutral-500 mt-0.5">bom motivo pra um contato e um mimo</div></div>
            <div className="font-display text-3xl text-white">{d.aniversariantes.length}</div>
          </div>
          {d.aniversariantes.length === 0 ? <Empty text="Nenhum aniversariante nesta semana." /> : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 px-3 py-2">
              {d.aniversariantes.map(a => (
                <Row key={a.user_id} left={<Initials name={a.name} />} title={a.name}
                  sub={<span>{dBR(a.dia).slice(0, 5)}{a.hoje && <span className="ml-2 text-pink-400 font-semibold">hoje</span>}</span>}
                  right={<WaBtn href={waText(a.phone, msgAniver(a.name))} title="Parabenizar no WhatsApp" />} />
              ))}
            </div>
          )}
        </Card>
      </section>

    </div>
  );
}
