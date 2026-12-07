import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Link2, Copy, MessageCircle, Mail, ExternalLink } from "lucide-react";

const semHttps = (u) => (u || "").replace(/^https?:\/\//, "");
const copiar = async (txt) => {
  try { await navigator.clipboard.writeText(txt); toast.success("Link copiado"); }
  catch { toast.message(txt); }
};
const whats = (link, nome) => `https://wa.me/?text=${encodeURIComponent(`Agende seu horário comigo${nome ? `, ${nome}` : ""}: ${link}`)}`;

function Acoes({ b, data, onEmail, busy }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => copiar(b.link)} className="px-3 py-1.5 rounded border border-white/10 text-xs text-neutral-200 hover:border-brand/50 inline-flex items-center gap-1">
        <Copy size={12} /> Copiar</button>
      <a href={whats(b.link, (b.name || "").split(" ")[0])} target="_blank" rel="noreferrer"
        className="px-3 py-1.5 rounded border border-emerald-500/30 text-xs text-emerald-300 hover:border-emerald-400 inline-flex items-center gap-1">
        <MessageCircle size={12} /> WhatsApp</a>
      <a href={b.link} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded border border-white/10 text-xs text-neutral-300 inline-flex items-center gap-1">
        <ExternalLink size={12} /> Abrir</a>
      {onEmail && (
        <button type="button" onClick={() => onEmail(b)} disabled={!data.email_ok || !b.email || busy === b.id}
          title={!data.email_ok ? "Configure o e-mail de envio (SMTP)" : !b.email ? "Barbeiro sem login com e-mail" : `Enviar para ${b.email}`}
          className="px-3 py-1.5 rounded border border-white/10 text-xs text-neutral-300 inline-flex items-center gap-1 disabled:opacity-40">
          <Mail size={12} /> {busy === b.id ? "Enviando…" : "Enviar por e-mail"}</button>
      )}
    </div>
  );
}

/** Link de agendamento de cada barbeiro (<site>/b/<nome>). Master: a equipe toda; barbeiro: só o dele. */
export default function BarberLinks({ proprio = false, onData }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState("");
  useEffect(() => {
    api.get("/barbers/links").then(r => { setData(r.data); if (onData) onData(r.data); }).catch(() => setData(null));
    /* eslint-disable-next-line */
  }, []);

  const enviar = async (b) => {
    setBusy(b.id);
    try { const { data: r } = await api.post(`/barbers/${b.id}/enviar-link`); toast.success(`Link enviado para ${r.to}`); }
    catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setBusy(""); }
  };

  if (!data || !data.barbeiros?.length) return null;

  if (proprio) {
    if (data.barbeiros.length !== 1) return null;
    const b = data.barbeiros[0];
    return (
      <div className="border border-brand/30 bg-brand/5 p-4" data-testid="meu-link">
        <div className="flex items-center gap-2 text-brand"><Link2 size={14} /><span className="label-eyebrow">Seu link de agendamento</span></div>
        <div className="font-mono text-sm text-white mt-2 break-all">{semHttps(b.link)}</div>
        <div className="text-[11px] text-neutral-400 mt-1 mb-3">Coloque na bio do Instagram e mande no WhatsApp: quem abrir já cai na sua agenda.</div>
        <Acoes b={b} data={data} />
      </div>
    );
  }

  return (
    <div className="border border-white/5 bg-[#1D1F23] p-5 mb-8" data-testid="links-equipe">
      <div className="flex items-center gap-2 text-brand"><Link2 size={14} /><span className="label-eyebrow">Links de agendamento da equipe</span></div>
      <p className="text-xs text-neutral-400 mt-2">Cada barbeiro posta o próprio link no Instagram e no WhatsApp; quem abrir já cai na agenda dele.</p>
      <div className="mt-4 divide-y divide-white/5">
        {data.barbeiros.map(b => (
          <div key={b.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium">{b.name}</div>
              <div className="font-mono text-xs text-brand break-all">{semHttps(b.link)}</div>
            </div>
            <Acoes b={b} data={data} onEmail={enviar} busy={busy} />
          </div>
        ))}
      </div>
    </div>
  );
}
