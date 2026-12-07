import React, { useCallback, useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Users, UserCheck, Coffee, X } from "lucide-react";

const adiadoKey = (d) => `presenca-equipe-depois-${d}`;
const iniciais = (n) => (n || "").split(" ").filter(Boolean).slice(0, 2).map(p => p[0]).join("").toUpperCase();

const CHIP = {
  presente: ["Presente", "border-emerald-500/40 text-emerald-300"],
  folga: ["De folga", "border-amber-500/40 text-amber-300"],
  pendente: ["A confirmar", "border-white/15 text-neutral-400"],
  folga_escala: ["Folga pela escala", "border-white/10 text-neutral-500"],
};

/** Presença da equipe no dia. A partir das 07:00 abre sozinho para a recepção, o dono ou o master confirmar
 *  cada barbeiro. Barbeiro de folga não recebe agendamento nem fila no dia. */
export default function PresencaEquipe() {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");

  const load = useCallback(async (auto) => {
    try {
      const { data: d } = await api.get("/equipe/presenca");
      setData(d);
      let adiado = false;
      try { adiado = sessionStorage.getItem(adiadoKey(d.date)) === "1"; } catch { /* sem storage */ }
      if (auto && d.pedir && !adiado) setOpen(true);
    } catch { setData(null); }
  }, []);
  useEffect(() => {
    load(true);
    const t = setInterval(() => load(true), 5 * 60 * 1000);   // quem abriu antes das 07:00 recebe o aviso na hora
    return () => clearInterval(t);
  }, [load]);

  if (!data || !data.barbeiros?.length) return null;
  const lista = data.barbeiros;
  const escalados = lista.filter(b => b.escala || b.status === "presente");
  const feitos = escalados.filter(b => b.status === "presente" || b.status === "folga").length;
  const pend = lista.filter(b => b.status === "pendente").length;

  const marcar = async (b, status) => {
    setBusy(b.barber_id + status);
    try {
      const { data: r } = await api.put("/equipe/presenca", { barber_id: b.barber_id, status, date: data.date });
      const nova = { ...data, barbeiros: lista.map(x => x.barber_id === b.barber_id ? { ...x, status } : x) };
      nova.pendentes = nova.barbeiros.filter(x => x.status === "pendente").length;
      setData(nova);
      const primeiro = (b.name || "").split(" ")[0];
      if (status === "folga" && r.agendamentos?.length) {
        const ag = r.agendamentos.slice(0, 4).map(a => `${a.time} ${(a.user_name || "").split(" ")[0]}`).join(", ");
        toast.warning(`${primeiro} tem ${r.agendamentos.length} agendamento(s) hoje: ${ag}${r.agendamentos.length > 4 ? "…" : ""}. Avise os clientes ou transfira para outro barbeiro.`, { duration: 10000 });
      } else {
        toast.success(status === "presente" ? `${primeiro}: presença confirmada` : `${primeiro} de folga hoje: agenda e fila fechadas para ele`);
      }
      if (!nova.pendentes) setTimeout(() => setOpen(false), 600);
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(""); }
  };
  const depois = () => { try { sessionStorage.setItem(adiadoKey(data.date), "1"); } catch { /* sem storage */ } setOpen(false); };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} data-testid="presenca-equipe-btn"
        className={`mb-6 inline-flex flex-wrap items-center gap-2 px-4 py-2 border text-xs 
          ${pend ? "border-amber-500/40 text-amber-200 bg-amber-500/5" : "border-emerald-500/30 text-emerald-300"}`}>
        <Users size={14} /> Presença da equipe hoje: {feitos}/{escalados.length}
        {pend ? <span className="normal-case tracking-normal">· {pend} a confirmar</span> : <span className="normal-case tracking-normal">· tudo confirmado</span>}
      </button>

      {open && (
        <div className="fixed inset-0 z-[80] bg-black/75 flex items-start sm:items-center justify-center p-4 overflow-y-auto" onClick={depois}>
          <div role="dialog" aria-modal="true" aria-labelledby="presenca-titulo" onClick={e => e.stopPropagation()}
            data-testid="presenca-equipe" className="w-full max-w-xl bg-[#1D1F23] border border-white/10 shadow-2xl my-8">
            <div className="flex items-start gap-3 px-6 pt-6 pb-4 border-b border-white/5">
              <Users size={20} className="text-brand mt-1 shrink-0" />
              <div className="flex-1">
                <div className="label-eyebrow mb-1">Bom dia! Começo do expediente</div>
                <h2 id="presenca-titulo" className="font-display text-2xl leading-snug">Quem está trabalhando hoje?</h2>
                <p className="text-xs text-neutral-400 mt-1">Confirme cada barbeiro. Quem estiver de folga sai da agenda e da fila de hoje.</p>
              </div>
              <button onClick={depois} aria-label="Fechar" className="text-neutral-500 hover:text-neutral-200"><X size={18} /></button>
            </div>
            <div className="divide-y divide-white/5 max-h-[60vh] overflow-y-auto">
              {lista.map(b => {
                const [lab, cls] = CHIP[b.status] || CHIP.pendente;
                return (
                  <div key={b.barber_id} className="px-6 py-3 flex flex-wrap items-center gap-3" data-testid={`presenca-${b.barber_id}`}>
                    <div className="w-11 h-11 rounded-full overflow-hidden bg-black/40 border border-white/10 flex items-center justify-center shrink-0">
                      {b.photo ? <img src={b.photo} alt="" className="w-full h-full object-cover" />
                        : <span className="text-sm text-brand font-medium">{iniciais(b.name)}</span>}
                    </div>
                    <div className="flex-1 min-w-[140px]">
                      <div className="text-sm font-medium">{b.name}</div>
                      <div className="text-[11px] text-neutral-500">
                        {b.unit_name ? `Unidade ${b.unit_name}` : ""}{b.agendamentos ? ` · ${b.agendamentos} agendamento(s) hoje` : ""}
                      </div>
                    </div>
                    <span className={`text-xs px-2 py-1 border ${cls}`}>{lab}</span>
                    <div className="flex gap-2">
                      <button onClick={() => marcar(b, "presente")} disabled={!!busy || b.status === "presente"} data-testid={`presenca-ok-${b.barber_id}`}
                        className="px-3 py-1.5 rounded border border-emerald-500/40 text-emerald-300 text-xs inline-flex items-center gap-1 disabled:opacity-40">
                        <UserCheck size={13} /> {b.status === "folga_escala" ? "Veio hoje" : "Presente"}</button>
                      {b.status !== "folga_escala" && (
                        <button onClick={() => marcar(b, "folga")} disabled={!!busy || b.status === "folga"} data-testid={`presenca-folga-${b.barber_id}`}
                          className="px-3 py-1.5 rounded border border-amber-500/40 text-amber-300 text-xs inline-flex items-center gap-1 disabled:opacity-40">
                          <Coffee size={13} /> Folga</button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="px-6 py-4 border-t border-white/5 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-neutral-500">{pend ? `${pend} barbeiro(s) a confirmar` : "Equipe de hoje confirmada."}</span>
              <button onClick={depois} className="btn-ghost-gold px-5 py-2 rounded-full text-sm">
                {pend ? "Confirmar depois" : "Fechar"}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
