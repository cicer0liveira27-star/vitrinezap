import React, { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronRight } from "lucide-react";
import "./painel-cards.css";

const calmo = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// O cartão acompanha o dedo ou o mouse com uma inclinação leve, como a logo da entrada.
function useInclina() {
  return {
    onPointerMove: (e) => {
      if (e.pointerType === "touch" || calmo()) return;
      const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      const s = e.currentTarget.style;
      s.setProperty("--ry", `${(x - 0.5) * 7}deg`); s.setProperty("--rx", `${(0.5 - y) * 7}deg`); s.setProperty("--lx", `${x * 100}%`); s.setProperty("--ly", `${y * 100}%`);
    },
    onPointerLeave: (e) => { ["--rx", "--ry"].forEach(v => e.currentTarget.style.removeProperty(v)); },
  };
}

// Conta do zero até o valor. O leitor de tela recebe só o valor final.
function Conta({ num, fmt }) {
  const [v, setV] = useState(() => (calmo() ? num : 0)), de = useRef(0);
  useEffect(() => {
    if (calmo()) { setV(num); return undefined; }
    const ini = de.current, t0 = performance.now(); let id;
    const passo = (t) => { const k = Math.min(Math.max((t - t0) / 900, 0), 1), e = 1 - (1 - k) ** 4; de.current = ini + (num - ini) * e; setV(k < 1 ? de.current : num); if (k < 1) id = requestAnimationFrame(passo); };
    id = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(id);
  }, [num]);
  return <><span aria-hidden="true">{fmt(Number.isInteger(num) ? Math.round(v) : v)}</span><span className="sr-only">{fmt(num)}</span></>;
}

const Selo = ({ up, children }) => <span className={`pc-selo ${up ? "sobe" : "cai"}`}>{up ? <ArrowUp size={12} aria-label="subiu" /> : <ArrowDown size={12} aria-label="caiu" />}{children}</span>;

// Números do painel. O primeiro é o principal: maior, na cor da marca e com a comparação em barras.
// { icon, label, num, fmt, chips, bar: {pct, meta}, compara: [[nome, valor]], foot: [[nome, texto]], link: {text, go} }
export function KpiCards({ kpis }) {
  const inclina = useInclina();
  return (
    <div className="pc-grade">
      {kpis.map((k, i) => {
        const I = k.icon, max = Math.max(1, ...(k.compara || []).map(c => c[1] || 0));
        return (
          <div key={k.label} className={`pc-card ${i === 0 ? "pc-principal" : ""}`} style={{ "--i": i }} {...inclina}>
            <div className="pc-topo"><span className="pc-rotulo">{k.label}</span><span className="pc-icone" aria-hidden="true"><I size={i === 0 ? 22 : 18} /></span></div>
            <div className="pc-valor"><Conta num={Number(k.num) || 0} fmt={k.fmt} /></div>
            {k.chips && <div className="pc-selos">{k.chips.map((c, n) => <Selo key={n} up={c.up}>{c.text}</Selo>)}</div>}
            {k.bar && (
              <div className="pc-barra" role="img" aria-label={`${Math.round(k.bar.pct)}%, meta ${k.bar.meta}%`}>
                <i style={{ width: `${Math.min(100, k.bar.pct)}%` }} /><em style={{ left: `${Math.min(100, k.bar.meta)}%` }} />
              </div>
            )}
            {k.compara && (
              <div className="pc-compara">
                {k.compara.map(([n, v], j) => <div key={n}><span>{n}</span><b>{k.fmt(v)}</b><i className={j === 0 ? "agora" : ""} style={{ width: `${Math.max(1, (v || 0) / max * 100)}%` }} /></div>)}
              </div>
            )}
            <div className="pc-pe">
              {(k.foot || []).map(([a, b]) => <div key={a}><span>{a}</span><b>{b}</b></div>)}
              {k.link && <button type="button" onClick={k.link.go}>{k.link.text} <ChevronRight size={15} aria-hidden="true" /></button>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Equipe do dia: a ocupação vira um anel em volta da foto.
export function EquipeCards({ equipe, Avatar, pct }) {
  const inclina = useInclina();
  return (
    <ul className="pc-equipe">
      {equipe.map((b, i) => (
        <li key={b.id} className={`pc-card pc-pessoa ${b.trabalha_hoje ? "" : "folga"}`} style={{ "--i": Math.min(i, 8) }} {...inclina}>
          <div className="pc-anel" style={{ "--p": b.trabalha_hoje ? Math.min(100, b.ocupacao || 0) : 0 }}><Avatar name={b.name} photo={b.photo} size={72} live={!!b.atendendo} /></div>
          <div className="pc-nome">{b.name.split(" ").slice(0, 2).join(" ")}</div>
          <div className="pc-sub">{b.unit_name || "Sem unidade"}</div>
          <span className={`pc-estado ${b.atendendo ? "ativo" : ""}`}>{b.atendendo ? `Atendendo ${b.atendendo.split(" ")[0]}` : b.trabalha_hoje ? "Livre" : "Folga"}</span>
          <dl><div><dt>Atendidos</dt><dd>{b.atendimentos_hoje}</dd></div><div><dt>Agenda</dt><dd>{b.agendados_hoje}</dd></div><div><dt>Ocupação</dt><dd>{b.trabalha_hoje ? pct(b.ocupacao) : "0%"}</dd></div></dl>
        </li>
      ))}
    </ul>
  );
}
