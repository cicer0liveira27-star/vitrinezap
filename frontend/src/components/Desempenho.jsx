import React, { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer, ComposedChart, LineChart, BarChart, Area, Line, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip,
} from "recharts";
import { ArrowUp, ArrowDown, Minus } from "lucide-react";
import { api } from "../lib/api";
import { dBR } from "../lib/dates";
import { Avatar } from "../pages/Dashboard";

// Paleta dos gráficos (validada para o fundo escuro do painel: contraste e daltonismo).
// Cor de dado é sempre a mesma para o mesmo significado, em todos os gráficos desta aba.
const C = {
  atual: "#3987e5",     // período atual
  anterior: "#80848c",  // período anterior (sempre em cinza, tracejado)
  entrada: "#3987e5",
  saida: "#d95926",
  grade: "rgba(255,255,255,0.06)",
  eixo: "#80848c",
  fundo: "#17181B",
};
const CAT = ["#3987e5", "#d95926", "#199e70", "#c98500"]; // formas de pagamento, nessa ordem fixa

const BRL = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const BRL0 = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const BRLc = (v) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 }).format(v || 0);
const NUM = (v) => Number(v || 0).toLocaleString("pt-BR");
const PCT = (v) => `${Number(v || 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const var_ = (a, b) => (b ? ((a - b) / b) * 100 : null);

const PERIODOS = [[7, "7 dias"], [30, "30 dias"], [90, "90 dias"], [365, "12 meses"]];
const DIAS_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

// ---------------- peças ----------------
function Painel({ titulo, sub, acao, children, className = "" }) {
  return (
    <section className={`rounded-2xl border border-white/[0.06] bg-[#17181B] p-5 sm:p-6 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div>
          <h3 className="text-base font-semibold text-white">{titulo}</h3>
          {sub && <p className="text-sm text-neutral-500 mt-0.5">{sub}</p>}
        </div>
        {acao}
      </div>
      {children}
    </section>
  );
}

// Variação contra o período anterior. "bom" diz se subir é bom (despesa: subir é ruim).
function Delta({ v, bom = true, pequeno = false }) {
  if (v == null) return <span className="text-xs text-neutral-500">sem base anterior</span>;
  const zero = Math.abs(v) < 0.05;
  const positivo = v > 0;
  const cor = zero ? "text-neutral-400" : (positivo === bom ? "text-emerald-400" : "text-red-400");
  const I = zero ? Minus : positivo ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex items-center gap-0.5 font-semibold tabular-nums ${cor} ${pequeno ? "text-xs" : "text-sm"}`}>
      <I size={pequeno ? 12 : 14} strokeWidth={2.5} />{PCT(Math.abs(v))}
    </span>
  );
}

function Mini({ data, chave }) {
  if (!data || data.length < 2) return null;
  return (
    <div className="h-10 -mx-1 mt-3" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 4, right: 4, bottom: 2, left: 4 }}>
          <Line type="monotone" dataKey={chave} stroke={C.atual} strokeWidth={2} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function Indicador({ rotulo, k, fmt, bom = true, serie, chave, destaque = false }) {
  return (
    <div className={`rounded-2xl border bg-[#17181B] p-5 flex flex-col ${destaque ? "border-[#3987e5]/30" : "border-white/[0.06]"}`}>
      <div className="text-sm text-neutral-400">{rotulo}</div>
      <div className={`font-semibold text-white tabular-nums tracking-tight mt-1.5 ${destaque ? "text-[2rem] leading-tight" : "text-2xl"}`}>{fmt(k.atual)}</div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1.5">
        <Delta v={k.variacao} bom={bom} />
        <span className="text-xs text-neutral-500 tabular-nums">antes {fmt(k.anterior)}</span>
      </div>
      {serie && <Mini data={serie} chave={chave} />}
    </div>
  );
}

function Dica({ active, payload, label, linhas }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-xl border border-white/10 bg-[#0f1012]/95 px-4 py-3 shadow-xl text-sm min-w-[190px]">
      <div className="text-neutral-400 text-xs mb-2">{label}</div>
      {linhas.map(([rot, campo, cor, fmt, tracejado]) => (
        <div key={campo} className="flex items-center justify-between gap-5 py-0.5">
          <span className="flex items-center gap-2 text-neutral-300">
            <span className="inline-block w-3" style={{ borderTop: `2px ${tracejado ? "dashed" : "solid"} ${cor}` }} />{rot}
          </span>
          <span className="text-white font-semibold tabular-nums">{fmt(p[campo])}</span>
        </div>
      ))}
    </div>
  );
}

function Legenda({ itens }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-neutral-400">
      {itens.map(([rot, cor, tracejado, barra]) => (
        <span key={rot} className="flex items-center gap-2">
          {barra
            ? <span className="w-2.5 h-2.5 rounded-sm" style={{ background: cor }} />
            : <span className="inline-block w-4" style={{ borderTop: `2px ${tracejado ? "dashed" : "solid"} ${cor}` }} />}
          {rot}
        </span>
      ))}
    </div>
  );
}

const eixo = { stroke: C.eixo, fontSize: 11, tickLine: false, axisLine: false };

// ---------------- aba ----------------
function DesempenhoAba({ unit }) {
  const [dias, setDias] = useState(30);
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    setErr(""); setCarregando(true);
    api.get("/dashboard/analytics", { params: { dias, ...(unit ? { unit_id: unit } : {}) } })
      .then(r => setD(r.data))
      .catch(() => setErr("Não foi possível carregar os números deste período."))
      .finally(() => setCarregando(false));
  }, [dias, unit]);

  const serie = useMemo(() => (d?.serie || []).map(s => ({ ...s, lucro: s.receita - s.despesa })), [d]);

  const seletor = (
    <div role="radiogroup" aria-label="Período" className="inline-flex p-1 rounded-xl bg-[#17181B] border border-white/[0.06] gap-1">
      {PERIODOS.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={dias === v} onClick={() => setDias(v)} data-testid={`periodo-${v}`}
          className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${dias === v ? "bg-white text-black" : "text-neutral-400 hover:text-white"}`}>
          {l}
        </button>
      ))}
    </div>
  );

  return (
    <div className="space-y-6" data-testid="dash-desempenho">
      <div className="flex flex-wrap items-center justify-between gap-4">
        {seletor}
        {d && (
          <p className="text-sm text-neutral-500">
            {dBR(d.periodo.inicio)} a {dBR(d.periodo.fim)}, comparado com {dBR(d.periodo.ant_inicio)} a {dBR(d.periodo.ant_fim)}
          </p>
        )}
      </div>

      {err && <div className="text-red-400 text-sm">{err}</div>}
      {!d && !err && <div className="py-16 text-center text-neutral-500">Carregando números…</div>}
      {d && (
        <div className={`space-y-6 transition-opacity ${carregando ? "opacity-50" : ""}`}>
          <Indicadores d={d} serie={serie} />
          <Receita d={d} serie={serie} />
          <div className="grid xl:grid-cols-2 gap-6">
            <EntradasSaidas d={d} serie={serie} />
            <Atendimentos d={d} serie={serie} />
          </div>
          <Equipe d={d} />
          <div className="grid xl:grid-cols-2 gap-6">
            <Servicos d={d} />
            <Pagamentos d={d} />
          </div>
          <Horarios d={d} />
          {d.unidades.length > 1 && <Unidades d={d} />}
        </div>
      )}
    </div>
  );
}

function Indicadores({ d, serie }) {
  const k = d.kpis;
  return (
    <>
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Indicador destaque rotulo="Receita" k={k.receita} fmt={BRL} serie={serie} chave="receita" />
        <Indicador rotulo="Lucro (receita menos despesas)" k={k.lucro} fmt={BRL} serie={serie} chave="lucro" />
        <Indicador rotulo="Atendimentos" k={k.atendimentos} fmt={NUM} serie={serie} chave="atendimentos" />
        <Indicador rotulo="Ticket médio" k={k.ticket} fmt={BRL} />
      </div>
      <div className="grid sm:grid-cols-3 rounded-2xl border border-white/[0.06] bg-[#17181B] divide-y sm:divide-y-0 sm:divide-x divide-white/[0.06]">
        {[["Despesas", k.despesa, BRL, false], ["Clientes atendidos", k.clientes, NUM, true], ["Clientes novos cadastrados", k.novos, NUM, true]].map(([r, v, f, bom]) => (
          <div key={r} className="px-5 py-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-sm text-neutral-400">{r}</div>
              <div className="text-lg font-semibold text-white tabular-nums">{f(v.atual)}</div>
            </div>
            <div className="text-right">
              <Delta v={v.variacao} bom={bom} pequeno />
              <div className="text-xs text-neutral-500 tabular-nums">antes {f(v.anterior)}</div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function Receita({ d, serie }) {
  const k = d.kpis.receita;
  const dif = k.atual - k.anterior;
  return (
    <Painel titulo="Receita no período"
      sub={dif === 0 ? "Igual ao período anterior." : `${BRL(Math.abs(dif))} ${dif > 0 ? "a mais" : "a menos"} que no período anterior.`}
      acao={<Legenda itens={[["Período atual", C.atual], ["Período anterior", C.anterior, true]]} />}>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={serie} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="gReceita" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={C.atual} stopOpacity={0.28} />
                <stop offset="100%" stopColor={C.atual} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={C.grade} vertical={false} />
            <XAxis dataKey="label" {...eixo} minTickGap={18} />
            <YAxis {...eixo} width={64} tickFormatter={BRLc} />
            <Tooltip cursor={{ stroke: "rgba(255,255,255,0.25)", strokeWidth: 1 }}
              content={<Dica linhas={[["Atual", "receita", C.atual, BRL], ["Anterior", "receita_ant", C.anterior, BRL, true]]} />} />
            <Line type="monotone" dataKey="receita_ant" stroke={C.anterior} strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 4, fill: C.anterior, stroke: C.fundo, strokeWidth: 2 }} />
            <Area type="monotone" dataKey="receita" stroke={C.atual} strokeWidth={2} fill="url(#gReceita)" dot={false} activeDot={{ r: 5, fill: C.atual, stroke: C.fundo, strokeWidth: 2 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Painel>
  );
}

function EntradasSaidas({ d, serie }) {
  const k = d.kpis;
  return (
    <Painel titulo="Entradas e saídas" sub={`Sobrou ${BRL(k.lucro.atual)} no período.`}
      acao={<Legenda itens={[["Entradas", C.entrada, false, true], ["Saídas", C.saida, false, true]]} />}>
      <div className="h-60">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={serie} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="22%">
            <CartesianGrid stroke={C.grade} vertical={false} />
            <XAxis dataKey="label" {...eixo} minTickGap={18} />
            <YAxis {...eixo} width={64} tickFormatter={BRLc} />
            <Tooltip cursor={{ fill: "rgba(255,255,255,0.04)" }}
              content={<Dica linhas={[["Entradas", "receita", C.entrada, BRL], ["Saídas", "despesa", C.saida, BRL], ["Saldo", "lucro", "#ffffff", BRL]]} />} />
            <Bar dataKey="receita" fill={C.entrada} radius={[4, 4, 0, 0]} maxBarSize={16} />
            <Bar dataKey="despesa" fill={C.saida} radius={[4, 4, 0, 0]} maxBarSize={16} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Painel>
  );
}

function Atendimentos({ d, serie }) {
  const k = d.kpis.atendimentos;
  return (
    <Painel titulo="Atendimentos" sub={`${NUM(k.atual)} no período, contra ${NUM(k.anterior)} antes.`}
      acao={<Legenda itens={[["Atual", C.atual], ["Anterior", C.anterior, true]]} />}>
      <div className="h-60">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={serie} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={C.grade} vertical={false} />
            <XAxis dataKey="label" {...eixo} minTickGap={18} />
            <YAxis {...eixo} width={40} allowDecimals={false} />
            <Tooltip cursor={{ stroke: "rgba(255,255,255,0.25)", strokeWidth: 1 }}
              content={<Dica linhas={[["Atual", "atendimentos", C.atual, NUM], ["Anterior", "atendimentos_ant", C.anterior, NUM, true]]} />} />
            <Line type="monotone" dataKey="atendimentos_ant" stroke={C.anterior} strokeWidth={2} strokeDasharray="5 4" dot={false} />
            <Line type="monotone" dataKey="atendimentos" stroke={C.atual} strokeWidth={2} dot={false} activeDot={{ r: 5, fill: C.atual, stroke: C.fundo, strokeWidth: 2 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Painel>
  );
}

// Barra de comparação: a barra é o período atual, o traço vertical marca onde estava o período anterior.
function BarraComparada({ atual, anterior, max }) {
  const w = max ? (atual / max) * 100 : 0;
  const a = max ? (anterior / max) * 100 : 0;
  return (
    <div className="relative h-2.5 rounded-full bg-white/[0.05]">
      <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(w, atual > 0 ? 1.5 : 0)}%`, background: C.atual }} />
      {anterior > 0 && <div className="absolute -top-1 -bottom-1 w-0.5 rounded bg-neutral-300" style={{ left: `calc(${Math.min(a, 100)}% - 1px)` }} title={`Período anterior: ${anterior}`} />}
    </div>
  );
}

function Equipe({ d }) {
  const lista = d.barbeiros;
  const max = Math.max(1, ...lista.map(b => Math.max(b.receita, b.receita_ant)));
  return (
    <Painel titulo="Equipe" sub="Receita gerada em atendimentos por barbeiro."
      acao={<Legenda itens={[["Período atual", C.atual, false, true], ["Período anterior", "#d4d4d4"]]} />}>
      {lista.length === 0 ? <p className="text-sm text-neutral-500 py-6 text-center">Nenhum atendimento no período.</p> : (
        <div className="overflow-x-auto -mx-2">
          <table className="w-full text-sm min-w-[640px]">
            <thead>
              <tr className="text-left text-xs text-neutral-500">
                <th className="font-medium px-2 pb-3">Barbeiro</th>
                <th className="font-medium px-2 pb-3 w-[38%]">Receita</th>
                <th className="font-medium px-2 pb-3 text-right">Variação</th>
                <th className="font-medium px-2 pb-3 text-right">Atendimentos</th>
                <th className="font-medium px-2 pb-3 text-right">Ticket</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {lista.map(b => (
                <tr key={b.id}>
                  <td className="px-2 py-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={b.name} photo={b.photo} size={34} />
                      <span className="text-white font-medium truncate">{b.name}</span>
                    </div>
                  </td>
                  <td className="px-2 py-3">
                    <div className="flex items-center gap-3">
                      <div className="flex-1"><BarraComparada atual={b.receita} anterior={b.receita_ant} max={max} /></div>
                      <span className="text-white font-semibold tabular-nums w-24 text-right">{BRL0(b.receita)}</span>
                    </div>
                  </td>
                  <td className="px-2 py-3 text-right"><Delta v={var_(b.receita, b.receita_ant)} pequeno /></td>
                  <td className="px-2 py-3 text-right tabular-nums text-neutral-200">
                    {NUM(b.atendimentos)} <span className="text-neutral-500 text-xs">/ {NUM(b.atendimentos_ant)}</span>
                  </td>
                  <td className="px-2 py-3 text-right tabular-nums text-neutral-200">{BRL(b.atendimentos ? b.receita / b.atendimentos : 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Painel>
  );
}

function Servicos({ d }) {
  const lista = d.servicos;
  const max = Math.max(1, ...lista.map(s => Math.max(s.qtd, s.qtd_ant)));
  return (
    <Painel titulo="Serviços mais feitos" sub="Quantidade no período. O traço marca o período anterior.">
      {lista.length === 0 ? <p className="text-sm text-neutral-500 py-6 text-center">Nenhum serviço no período.</p> : (
        <ul className="space-y-4">
          {lista.map(s => (
            <li key={s.name}>
              <div className="flex items-baseline justify-between gap-3 mb-1.5 text-sm">
                <span className="text-neutral-200 truncate">{s.name}</span>
                <span className="flex items-baseline gap-2 shrink-0">
                  <span className="text-white font-semibold tabular-nums">{NUM(s.qtd)}</span>
                  <Delta v={var_(s.qtd, s.qtd_ant)} pequeno />
                </span>
              </div>
              <BarraComparada atual={s.qtd} anterior={s.qtd_ant} max={max} />
            </li>
          ))}
        </ul>
      )}
    </Painel>
  );
}

function Pagamentos({ d }) {
  const lista = d.pagamentos;
  const total = lista.reduce((t, p) => t + p.valor, 0);
  // Até 4 cores fixas; o resto vira "Outros" para não repetir cor
  const fatias = lista.length > 4
    ? [...lista.slice(0, 3), { metodo: "resto", label: "Outros", valor: lista.slice(3).reduce((t, p) => t + p.valor, 0) }]
    : lista;
  return (
    <Painel titulo="Formas de pagamento" sub={`Como entraram os ${BRL0(total)} do período.`}>
      {total === 0 ? <p className="text-sm text-neutral-500 py-6 text-center">Nenhuma entrada no período.</p> : (
        <>
          <div className="flex h-7 gap-0.5 rounded-md overflow-hidden" role="img"
            aria-label={fatias.map(f => `${f.label} ${PCT((f.valor / total) * 100)}`).join(", ")}>
            {fatias.map((f, i) => {
              const p = (f.valor / total) * 100;
              return (
                <div key={f.metodo} className="h-full flex items-center px-2 text-xs font-semibold text-white overflow-hidden"
                  style={{ width: `${p}%`, background: CAT[i] }} title={`${f.label}: ${BRL(f.valor)}`}>
                  {p >= 12 && `${Math.round(p)}%`}
                </div>
              );
            })}
          </div>
          <ul className="mt-5 divide-y divide-white/[0.05]">
            {fatias.map((f, i) => (
              <li key={f.metodo} className="flex items-center justify-between py-2.5 text-sm">
                <span className="flex items-center gap-2.5 text-neutral-200"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: CAT[i] }} />{f.label}</span>
                <span className="tabular-nums"><span className="text-white font-semibold">{BRL(f.valor)}</span> <span className="text-neutral-500 ml-2">{PCT((f.valor / total) * 100)}</span></span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Painel>
  );
}

function Horarios({ d }) {
  const { horas, dias } = d.calor;
  const [foco, setFoco] = useState(null);
  const max = Math.max(1, ...dias.flatMap(l => horas.map(h => l[h])));
  const pico = useMemo(() => {
    let m = { v: 0 };
    dias.forEach((l, di) => horas.forEach(h => { if (l[h] > m.v) m = { v: l[h], di, h }; }));
    return m;
  }, [dias, horas]);
  if (!horas.length) return (
    <Painel titulo="Horários de pico"><p className="text-sm text-neutral-500 py-6 text-center">Ainda não há atendimentos suficientes no período.</p></Painel>
  );
  const info = foco || (pico.v ? pico : null);
  return (
    <Painel titulo="Horários de pico" sub="Atendimentos abertos em cada dia da semana e hora. Mais escuro, menos movimento."
      acao={info && <p className="text-sm text-neutral-300" aria-live="polite">
        {foco ? "" : "Pico: "}<strong className="text-white">{DIAS_SEMANA[info.di]}, {info.h}h</strong> com {NUM(dias[info.di][info.h])} atendimento{dias[info.di][info.h] === 1 ? "" : "s"}
      </p>}>
      <div className="overflow-x-auto">
        <div className="inline-grid gap-[3px] min-w-full" style={{ gridTemplateColumns: `2.5rem repeat(${horas.length}, minmax(1.75rem, 1fr))` }}
          onMouseLeave={() => setFoco(null)}>
          <span />
          {horas.map(h => <span key={h} className="text-[11px] text-neutral-500 text-center pb-1 tabular-nums">{h}h</span>)}
          {dias.map((l, di) => (
            <React.Fragment key={di}>
              <span className="text-xs text-neutral-400 flex items-center">{DIAS_SEMANA[di]}</span>
              {horas.map(h => {
                const v = l[h];
                const ativo = foco && foco.di === di && foco.h === h;
                return (
                  <button key={h} type="button" onMouseEnter={() => setFoco({ di, h })} onFocus={() => setFoco({ di, h })}
                    aria-label={`${DIAS_SEMANA[di]}, ${h}h: ${v} atendimentos`}
                    className={`h-8 rounded-[4px] ${ativo ? "ring-2 ring-white" : ""}`}
                    style={{ background: v ? `rgba(57,135,229,${0.15 + 0.85 * (v / max)})` : "rgba(255,255,255,0.03)" }} />
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
    </Painel>
  );
}

function Unidades({ d }) {
  const lista = d.unidades;
  const max = Math.max(1, ...lista.map(u => Math.max(u.receita, u.receita_ant)));
  return (
    <Painel titulo="Unidades" sub="Receita por unidade. O traço marca o período anterior.">
      <ul className="space-y-5">
        {lista.map(u => (
          <li key={u.name}>
            <div className="flex items-baseline justify-between gap-3 mb-1.5 text-sm">
              <span className="text-neutral-200">{u.name}</span>
              <span className="flex items-baseline gap-2">
                <span className="text-white font-semibold tabular-nums">{BRL0(u.receita)}</span>
                <Delta v={var_(u.receita, u.receita_ant)} pequeno />
              </span>
            </div>
            <BarraComparada atual={u.receita} anterior={u.receita_ant} max={max} />
          </li>
        ))}
      </ul>
    </Painel>
  );
}

// Se algum gráfico falhar, só esta aba mostra o aviso; o resto do painel continua funcionando.
class Protecao extends React.Component {
  constructor(p) { super(p); this.state = { erro: false }; }
  static getDerivedStateFromError() { return { erro: true }; }
  componentDidCatch(e) { console.error("Desempenho:", e); }
  render() {
    if (this.state.erro) return <div className="rounded-2xl border border-white/[0.06] bg-[#17181B] p-8 text-center text-sm text-neutral-400">Não foi possível mostrar os gráficos agora. Recarregue a página; se continuar, avise o suporte.</div>;
    return this.props.children;
  }
}

export default function Desempenho(props) {
  return <Protecao><DesempenhoAba {...props} /></Protecao>;
}
