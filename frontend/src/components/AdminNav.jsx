import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Lock, Menu, X, ChevronDown } from "lucide-react";

// Menu lateral do painel: abas agrupadas por assunto.
// Computador: coluna fixa à esquerda, sempre inteira na tela (rola sozinha se a tela for baixa, sem mexer no conteúdo).
// Celular: botão "Menu" que abre a lista por cima da tela.
const GRUPOS = [
  { titulo: "GestorBarber", keys: ["gbmaster", "marca-site"] },
  { titulo: "Dia a dia", keys: ["dash", "atend", "appts", "queue", "comandas", "vendas", "desk"] },
  { titulo: "Financeiro", keys: ["finance", "closing", "commission", "adiantamentos"] },
  { titulo: "Clientes", keys: ["clients", "plans", "historico", "feedbacks"] },
  { titulo: "Equipe e metas", keys: ["metas", "minhas-metas", "barbers", "users"] },
  { titulo: "Configurações", keys: ["services", "inventory", "marca"] },
];
export const ADMIN_TAB_KEY = "admin_aba";
const TOPO = 96;   // altura do menu do site (fica acima do menu lateral)

function agrupar(tabs) {
  const usados = new Set();
  const out = [];
  for (const g of GRUPOS) {
    const itens = g.keys.map(k => tabs.find(t => t.key === k)).filter(Boolean);
    itens.forEach(t => usados.add(t.key));
    if (itens.length) out.push({ titulo: g.titulo, itens });
  }
  const resto = tabs.filter(t => !usados.has(t.key));
  if (resto.length) out.push({ titulo: "Outros", itens: resto });
  return out;
}

const ABERTOS_KEY = "admin_menu_abertos";
const lerAbertos = () => { try { return JSON.parse(localStorage.getItem(ABERTOS_KEY) || "null"); } catch { return null; } };

// Cada assunto é um título; ao clicar, abre (explode) ou fecha as abas dele. O assunto da aba aberta fica sempre aberto.
function Lista({ grupos, tab, onPick }) {
  const doAtual = grupos.find(g => g.itens.some(t => t.key === tab))?.titulo;
  const [abertos, setAbertos] = useState(() => {
    const salvos = lerAbertos();
    return new Set([...(Array.isArray(salvos) ? salvos : []), doAtual].filter(Boolean));
  });
  useEffect(() => { if (doAtual) setAbertos(a => (a.has(doAtual) ? a : new Set([...a, doAtual]))); }, [doAtual]);
  const alternar = (titulo) => setAbertos(a => {
    const n = new Set(a);
    if (n.has(titulo)) n.delete(titulo); else n.add(titulo);
    try { localStorage.setItem(ABERTOS_KEY, JSON.stringify([...n])); } catch { /* sem storage */ }
    return n;
  });
  return (
    <nav className="space-y-1" data-testid="admin-nav">
      {grupos.map(g => {
        const aberto = abertos.has(g.titulo);
        const temAtual = g.titulo === doAtual;
        return (
          <div key={g.titulo}>
            <button onClick={() => alternar(g.titulo)} aria-expanded={aberto} data-testid={`admin-grupo-${g.titulo}`}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors
                ${temAtual ? "text-brand" : "text-neutral-400 hover:text-white"}`}>
              <span>{g.titulo}</span>
              <span className="flex items-center gap-1.5">
                <span className="text-[10px] text-neutral-600 tracking-normal">{g.itens.length}</span>
                <ChevronDown size={14} className={`transition-transform ${aberto ? "rotate-180" : ""}`} />
              </span>
            </button>
            {aberto && (
              <div className="pb-2">
                {g.itens.map(t => {
                  const on = tab === t.key;
                  const Icon = t.locked ? Lock : t.icon;
                  return (
                    <button key={t.key} data-testid={`admin-tab-${t.key}`} onClick={() => onPick(t.key)}
                      title={t.locked ? `${t.label} · fora do seu plano: clique para solicitar` : t.label}
                      aria-current={on ? "page" : undefined}
                      className={`w-full flex items-center gap-2.5 pl-5 pr-3 py-1.5 text-[13px] text-left border-l-2 transition-colors
                        ${on ? "border-brand text-brand bg-brand/10 font-medium" : "border-transparent text-neutral-400 hover:text-white"}
                        ${t.locked ? "opacity-50" : ""}`}>
                      {Icon && <Icon size={15} className="shrink-0" />}
                      <span className="leading-snug">{t.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

export default function AdminNav({ tabs, tab, onChange }) {
  const [aberto, setAberto] = useState(false);
  const grupos = agrupar(tabs);
  const atual = tabs.find(t => t.key === tab);
  const lugar = useRef(null);
  const [pos, setPos] = useState(null);   // {left, top, width}: coluna fixa que acompanha a tela

  // Coluna fixa: começa logo abaixo do título do painel e, ao rolar, fica presa no topo da tela.
  useLayoutEffect(() => {
    const medir = () => {
      const el = lugar.current;
      if (!el || !el.offsetParent) { setPos(null); return; }
      const r = el.getBoundingClientRect();
      setPos({ left: r.left, width: r.width, top: Math.max(TOPO, r.top) });
    };
    medir();
    window.addEventListener("scroll", medir, { passive: true });
    window.addEventListener("resize", medir);
    // Avisos que carregam depois (ex.: presença da equipe) empurram o conteúdo: mede de novo quando a página muda de tamanho.
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => requestAnimationFrame(medir)) : null;
    if (ro) ro.observe(document.body);
    return () => { window.removeEventListener("scroll", medir); window.removeEventListener("resize", medir); if (ro) ro.disconnect(); };
  }, []);

  // Troca de aba: a tela fica onde está; se ela já estava rolada para baixo do começo do conteúdo,
  // sobe só até o início da aba clicada (nunca volta ao topo da página nem deixa a tela em branco).
  const pick = (k) => {
    onChange(k);
    setAberto(false);
    try { sessionStorage.setItem(ADMIN_TAB_KEY, k); } catch { /* sem storage: tudo bem */ }
    setTimeout(() => {
      const el = document.getElementById("admin-conteudo");
      if (!el) return;
      const topo = el.getBoundingClientRect().top;
      if (topo < TOPO) window.scrollTo({ top: Math.max(0, window.scrollY + topo - TOPO) });
    }, 30);
  };

  useEffect(() => {
    if (!aberto) return;
    const esc = (e) => e.key === "Escape" && setAberto(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [aberto]);

  return (
    <>
      {/* Celular e tablet: botão que abre o menu lateral */}
      <div className="lg:hidden mb-6">
        <button onClick={() => setAberto(true)} data-testid="admin-nav-open"
          className="w-full flex items-center justify-between gap-3 border border-white/10 bg-[#1D1F23] px-4 py-3 text-sm">
          <span className="flex items-center gap-2 min-w-0">
            {atual?.icon && <atual.icon size={15} className="text-brand shrink-0" />}
            <span className="truncate">{atual?.label || "Menu"}</span>
          </span>
          <span className="flex items-center gap-1.5 text-xs text-neutral-400"><Menu size={16} /> Menu</span>
        </button>
      </div>
      {aberto && (
        <div className="lg:hidden fixed inset-0 z-50 flex" onClick={() => setAberto(false)}>
          <div className="absolute inset-0 bg-black/70" />
          <div className="relative w-72 max-w-[85vw] h-full bg-[#141518] border-r border-white/10 p-4 overflow-y-auto overscroll-contain" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4 px-1">
              <span className="label-eyebrow text-brand">Menu</span>
              <button onClick={() => setAberto(false)} className="text-neutral-400 hover:text-white"><X size={18} /></button>
            </div>
            <Lista grupos={grupos} tab={tab} onPick={pick} />
          </div>
        </div>
      )}

      {/* Computador: o espaço da coluna fica reservado aqui; a lista em si fica fixa na tela */}
      <div ref={lugar} className="hidden lg:block w-60 shrink-0 self-stretch">
        <aside className="w-60 overflow-y-auto overscroll-contain scrollbar-hide z-30"
          style={pos ? { position: "fixed", left: pos.left, top: pos.top, width: pos.width, maxHeight: `calc(100vh - ${pos.top + 16}px)` } : undefined}>
          <Lista grupos={grupos} tab={tab} onPick={pick} />
        </aside>
      </div>
    </>
  );
}
