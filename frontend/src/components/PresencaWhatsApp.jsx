import React, { useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { MessageCircle } from "lucide-react";

const hm = (iso) => { try { return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };

/** Equipe: envia ao cliente, pelo WhatsApp, a mensagem com o link para ele mesmo confirmar a presença. */
export default function PresencaWhatsApp({ a, className = "" }) {
  const [busy, setBusy] = useState(false);
  const enviar = async () => {
    // abre a aba já no clique (o navegador bloqueia janelas abertas depois de esperar a resposta)
    const w = window.open("", "_blank");
    setBusy(true);
    try {
      const { data } = await api.get(`/appointments/${a.id}/presenca-link`, { params: { origin: window.location.origin } });
      if (data.wa_url && w) { w.location.href = data.wa_url; }
      else {
        if (w) w.close();
        try { await navigator.clipboard.writeText(data.message); } catch {}
        toast.message(data.wa_url ? "Mensagem copiada: cole no WhatsApp do cliente." : "Cliente sem celular cadastrado: a mensagem com o link foi copiada.");
      }
    } catch (e) {
      if (w) w.close();
      toast.error(formatApiError(e.response?.data?.detail));
    } finally { setBusy(false); }
  };
  return (
    <span className={`inline-flex flex-col items-end ${className}`}>
      <button onClick={enviar} disabled={busy} data-testid={`presenca-wa-${a.id}`} title="Enviar ao cliente o link para ele confirmar a presença"
        className="text-xs text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1 disabled:opacity-50">
        <MessageCircle size={14} /> {busy ? "Abrindo…" : "WhatsApp: pedir confirmação"}
      </button>
      {(a.presenca_email_at || a.presenca_wa_at) && (
        <span className="text-[10px] text-neutral-500">
          {a.presenca_email_at ? `e-mail enviado ${hm(a.presenca_email_at)}` : ""}
          {a.presenca_email_at && a.presenca_wa_at ? " · " : ""}
          {a.presenca_wa_at ? `WhatsApp ${hm(a.presenca_wa_at)}` : ""}
        </span>
      )}
    </span>
  );
}
