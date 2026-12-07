import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { X, MessageCircle, Copy, Star } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { isRecep } from "../lib/units";

/**
 * Pesquisa de satisfação no fim do atendimento: abre o WhatsApp do cliente (wa.me) com a mensagem e o link da pesquisa.
 * source: "comanda" | "queue" | "appointment"
 */
// A mensagem da pesquisa (ao finalizar o atendimento) só aparece para master e recepção — nunca para o barbeiro.
export default function SurveyModal(props) {
  const { user } = useAuth();
  const canSee = isRecep(user) || user?.role === "master" || user?.role === "admin";
  if (!canSee) return null;
  return <SurveyModalInner {...props} />;
}

function SurveyModalInner({ source, refId, onClose }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.post("/feedback/request", { source, ref_id: refId, origin: window.location.origin })
      .then(r => setData(r.data))
      .catch(e => setErr(formatApiError(e.response?.data?.detail) || "Não foi possível gerar a pesquisa"));
  }, [source, refId]);

  return (
    <div className="fixed inset-0 z-[80] bg-black/75 flex items-start justify-center p-4 overflow-y-auto" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} data-testid="survey-modal" className="w-full max-w-md border border-white/10 bg-[#141518] p-6 space-y-4 my-10">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-brand"><Star size={16} /><span className="font-display text-2xl text-white">Pesquisa de satisfação</span></div>
            {data && <div className="text-sm text-neutral-400 mt-1">{data.user_name}{data.phone ? ` · ${data.phone}` : ""}</div>}
          </div>
          <button onClick={onClose} className="text-neutral-400 hover:text-white"><X /></button>
        </div>
        {!data && !err && <div className="text-sm text-brand animate-pulse">Gerando link…</div>}
        {err && <div className="text-sm text-red-400">{err}</div>}
        {data && (
          <>
            {data.answered && <div className="text-xs text-emerald-400">Este cliente já respondeu a pesquisa deste atendimento.</div>}
            {!data.answered && data.sent_before > 0 && <div className="text-xs text-amber-300">A pesquisa deste atendimento já foi enviada antes. Pode reenviar se precisar.</div>}
            <pre className="whitespace-pre-wrap text-xs text-neutral-300 bg-black/30 border border-white/5 p-3 max-h-56 overflow-y-auto font-sans">{data.message}</pre>
            {data.wa_url ? (
              <a href={data.wa_url} target="_blank" rel="noreferrer" onClick={() => setTimeout(onClose, 300)} data-testid="survey-wa"
                className="btn-gold w-full py-3 rounded-full text-sm inline-flex items-center justify-center gap-2">
                <MessageCircle size={15} /> Enviar no WhatsApp do cliente
              </a>
            ) : (
              <div className="text-xs text-amber-300">Cliente sem telefone válido no cadastro. Copie a mensagem e envie por outro meio.</div>
            )}
            <div className="flex gap-3">
              <button onClick={() => { navigator.clipboard?.writeText(data.message); toast.success("Mensagem copiada"); }}
                className="btn-ghost-gold flex-1 py-2 rounded-full text-sm inline-flex items-center justify-center gap-2"><Copy size={13} /> Copiar</button>
              <button onClick={onClose} className="flex-1 py-2 rounded-full text-xs border border-white/10 text-neutral-400">Agora não</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
