import React, { useEffect, useRef, useState } from "react";

// Botão flutuante do WhatsApp (só na página inicial)
// options: [{ label, sub, href, principal }] — com mais de um número, o botão abre a escolha da unidade
export default function WhatsAppFloat({ href, options = [], label = "Fale com a gente no WhatsApp" }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e) => { if (ref.current && !ref.current.contains(e.target)) setAberto(false); };
    const esc = (e) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  if (options.length > 1) {
    return (
      <div ref={ref} className="fixed z-40 flex flex-col items-end gap-3"
        style={{ right: "calc(20px + env(safe-area-inset-right, 0px))", bottom: "calc(20px + env(safe-area-inset-bottom, 0px))" }}>
        {aberto && (
          <div className="w-72 max-w-[calc(100vw-40px)] rounded-2xl bg-[#1D1F23] border border-white/10 shadow-2xl overflow-hidden" role="menu" data-testid="whatsapp-options">
            <div className="px-4 py-3 text-xs text-neutral-400 border-b border-white/5">Com qual unidade você quer falar?</div>
            {options.map(o => (
              <a key={o.href} href={o.href} target="_blank" rel="noopener noreferrer" role="menuitem" onClick={() => setAberto(false)}
                className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-white/5 border-b border-white/5 last:border-0">
                <span className="min-w-0">
                  <span className="block text-sm text-neutral-100 truncate">{o.label}</span>
                  <span className="block text-[11px] text-neutral-500 truncate">{o.sub}</span>
                </span>
                {o.principal && <span className="text-xs text-[#25D366] shrink-0">Dúvidas</span>}
              </a>
            ))}
          </div>
        )}
        <button type="button" onClick={() => setAberto(a => !a)} aria-label={label} aria-expanded={aberto} title={label} data-testid="whatsapp-float"
          className="h-14 w-14 rounded-full flex items-center justify-center shadow-[0_10px_30px_-6px_rgba(0,0,0,0.6)] transition-transform hover:scale-105" style={{ background: "#25D366" }}>
          {aberto
            ? <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            : <Icone />}
        </button>
      </div>
    );
  }
  const link = href || options[0]?.href;
  if (!link) return null;
  return (
    <a href={link} target="_blank" rel="noopener noreferrer" aria-label={label} title={label} data-testid="whatsapp-float"
      className="group fixed z-40 flex items-center gap-2 rounded-full shadow-[0_10px_30px_-6px_rgba(0,0,0,0.6)] transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
      style={{ right: "calc(20px + env(safe-area-inset-right, 0px))", bottom: "calc(20px + env(safe-area-inset-bottom, 0px))", background: "#25D366" }}>
      <span className="hidden sm:group-hover:inline pl-5 text-sm font-semibold text-white whitespace-nowrap">WhatsApp</span>
      <span className="h-14 w-14 flex items-center justify-center">
        <Icone />
      </span>
    </a>
  );
}

function Icone() {
  return (
    <svg viewBox="0 0 24 24" width="30" height="30" fill="#fff" aria-hidden="true">
          <path d="M19.05 4.91A9.82 9.82 0 0 0 12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.91-7.01Zm-7.01 15.24h-.01a8.23 8.23 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24 2.2 0 4.27.86 5.83 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.24 8.23Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.17.24-.64.8-.78.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.13-.15.17-.25.25-.42.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48a.92.92 0 0 0-.66.31c-.23.25-.87.85-.87 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.11-.22-.17-.47-.29Z"/>
        </svg>
  );
}
