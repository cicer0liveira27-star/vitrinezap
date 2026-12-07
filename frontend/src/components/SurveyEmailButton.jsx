import React, { useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Mail } from "lucide-react";

/** Envia a pesquisa de satisfação por e-mail a todos os atendidos no período (filtros da tela de Feedbacks)
 *  que têm e-mail cadastrado. Quem já respondeu ou já recebeu por e-mail fica de fora. */
export default function SurveyEmailButton({ filters = {} }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    const params = {
      date_from: filters.date_from || null, date_to: filters.date_to || null,
      unit_id: filters.unit_id || null, barber_id: filters.barber_id || null,
      origin: window.location.origin,
    };
    setBusy(true);
    try {
      const { data: prev } = await api.post("/feedback/email-all", { ...params, simular: true });
      const fora = `${prev.sem_email} sem e-mail cadastrado, ${prev.ja_respondeu} já responderam e ${prev.ja_enviado} já receberam por e-mail`;
      if (!prev.a_enviar) {
        toast.message(`Nenhuma pesquisa para enviar no período (${prev.atendimentos} atendimento(s): ${fora}).`);
        return;
      }
      if (!window.confirm(`Enviar a pesquisa de satisfação por e-mail para ${prev.a_enviar} cliente(s)?\n\nFicam de fora: ${fora}.`)) return;
      const { data } = await api.post("/feedback/email-all", params);
      if (data.enviados) toast.success(`${data.enviados} pesquisa(s) enviada(s) por e-mail`);
      if (data.erros) toast.error(`${data.erros} e-mail(s) não saíram. Veja o histórico de e-mails.`);
      if (data.error_note) toast.error(data.error_note);
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(false); }
  };
  return (
    <button onClick={run} disabled={busy} data-testid="survey-email-all"
      className="px-4 py-2 rounded-full text-sm inline-flex items-center gap-2 btn-gold disabled:opacity-50">
      <Mail size={14} /> {busy ? "Enviando…" : "Enviar pesquisa por e-mail"}
    </button>
  );
}
