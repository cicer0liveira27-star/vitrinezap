import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api, formatApiError } from "../lib/api";
import { Star, CheckCircle2 } from "lucide-react";
import { tenantNow } from "../contexts/TenantContext";


const ITEMS = [
  ["atendimento", "Atendimento", "Como você foi recebido e atendido pela equipe?"],
  ["praticidade", "Praticidade", "Facilidade para agendar, entrar na fila e pagar."],
  ["ambiente", "Ambiente", "Limpeza, conforto e clima da barbearia."],
  ["qualidade", "Qualidade dos serviços", "Ficou satisfeito com o resultado?"],
];

// Formulário público da pesquisa (link enviado pelo WhatsApp)
export default function Survey() {
  const { token } = useParams();
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState("");
  const [notas, setNotas] = useState({});
  const [comentario, setComentario] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    api.get(`/pesquisa/${token}`).then(r => setInfo(r.data)).catch(e => setErr(formatApiError(e.response?.data?.detail) || "Pesquisa não encontrada"));
  }, [token]);

  const complete = ITEMS.every(([k]) => notas[k]);
  const send = async () => {
    setBusy(true); setErr("");
    try { await api.post(`/pesquisa/${token}`, { ...notas, comentario }); setSent(true); }
    catch (e) { setErr(formatApiError(e.response?.data?.detail) || "Erro ao enviar"); }
    finally { setBusy(false); }
  };

  return (
    <div className="min-h-[80vh] flex items-start justify-center px-5 py-12">
      <div data-testid="survey-page" className="w-full max-w-xl border border-white/5 bg-[#1D1F23] p-7 sm:p-10">
        <div className="label-eyebrow mb-3">Pesquisa de satisfação</div>
        {err && !info && <div className="text-red-400">{err}</div>}
        {info && (sent || info.answered) ? (
          <div className="text-center space-y-3 py-6">
            <CheckCircle2 size={44} className="mx-auto text-emerald-400" />
            <div className="font-display text-3xl">Obrigado{info.name ? `, ${info.name}` : ""}!</div>
            <p className="text-neutral-400 text-sm">Sua opinião ajuda a {tenantNow().name} a melhorar sempre. Até a próxima!</p>
          </div>
        ) : info && (
          <>
            <h1 className="font-display text-3xl mb-2">Como foi sua experiência{info.name ? `, ${info.name}` : ""}?</h1>
            <p className="text-sm text-neutral-400 mb-8">
              {[info.service, info.barber_name && `com ${info.barber_name}`, info.unit_name && `· ${info.unit_name}`].filter(Boolean).join(" ")}
            </p>
            <div className="space-y-6">
              {ITEMS.map(([k, label, hint]) => (
                <div key={k}>
                  <div className="font-medium">{label}</div>
                  <div className="text-xs text-neutral-500 mb-2">{hint}</div>
                  <div className="flex gap-2">
                    {[1, 2, 3, 4, 5].map(n => (
                      <button key={n} type="button" aria-label={`${label}: ${n}`} data-testid={`sv-${k}-${n}`}
                        onClick={() => setNotas({ ...notas, [k]: n })} className="p-1">
                        <Star size={32} className={(notas[k] || 0) >= n ? "text-brand fill-brand" : "text-neutral-600"} />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <label className="block">
                <div className="font-medium">Quer deixar um comentário? <span className="text-xs text-neutral-500">(opcional)</span></div>
                <textarea value={comentario} onChange={e => setComentario(e.target.value)} rows={3} maxLength={1000}
                  className="input-dark w-full mt-2 px-3 py-2 rounded" placeholder="Elogio, sugestão ou o que podemos melhorar" />
              </label>
              {err && <div className="text-sm text-red-400">{err}</div>}
              <button disabled={!complete || busy} onClick={send} data-testid="sv-send"
                className="btn-gold w-full py-3 rounded-full text-sm disabled:opacity-40">
                {busy ? "Enviando…" : complete ? "Enviar avaliação" : "Dê uma nota em cada item"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
