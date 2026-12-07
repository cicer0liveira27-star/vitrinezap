import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api, formatApiError } from "../lib/api";
import { CheckCircle2, Clock, MapPin, Scissors, User, CalendarX2 } from "lucide-react";

const dBR = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "");

// Página pública: o próprio cliente confirma a presença pelo link (e-mail automático ou WhatsApp)
export default function Presenca() {
  const { token } = useParams();
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => api.get(`/presenca/${token}`).then(r => { setInfo(r.data); setErr(""); })
    .catch(e => setErr(formatApiError(e.response?.data?.detail) || "Link inválido"));
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [token]);
  // enquanto está cedo, a página se atualiza sozinha e o botão aparece quando a confirmação abrir
  useEffect(() => {
    if (info?.estado !== "cedo") return undefined;
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
    // eslint-disable-next-line
  }, [info?.estado]);

  const confirmar = async () => {
    setBusy(true); setErr("");
    try { const { data } = await api.post(`/presenca/${token}`); setInfo(data); }
    catch (e) { setErr(formatApiError(e.response?.data?.detail) || "Não foi possível confirmar"); load(); }
    finally { setBusy(false); }
  };

  const e = info?.estado;
  return (
    <div className="min-h-[80vh] flex items-start justify-center px-5 py-12">
      <div data-testid="presenca-page" className="w-full max-w-md border border-white/5 bg-[#1D1F23] p-7 sm:p-9">
        <div className="label-eyebrow mb-3">Confirmação de presença</div>
        {err && !info && <div className="text-red-400">{err}</div>}
        {info && (
          <>
            <h1 className="font-display text-3xl mb-1">
              {e === "confirmada" || e === "em_atendimento" ? `Presença confirmada, ${info.nome}!` : `Olá, ${info.nome}!`}
            </h1>
            <div className="mt-5 space-y-2 text-sm text-neutral-300">
              <div className="flex items-center gap-2"><Clock size={15} className="text-brand" /> {dBR(info.data)} às <strong className="text-white">{info.horario}</strong></div>
              <div className="flex items-center gap-2"><Scissors size={15} className="text-brand" /> {info.servico}</div>
              {info.barbeiro && <div className="flex items-center gap-2"><User size={15} className="text-brand" /> {info.barbeiro}</div>}
              <div className="flex items-start gap-2"><MapPin size={15} className="text-brand mt-0.5" /><span>{info.unidade}{info.endereco ? <span className="block text-xs text-neutral-500">{info.endereco}</span> : null}</span></div>
            </div>

            <div className="mt-7">
              {e === "aberta" && (
                <>
                  <button onClick={confirmar} disabled={busy} data-testid="presenca-confirmar"
                    className="btn-gold w-full py-4 rounded-full text-sm disabled:opacity-50">
                    {busy ? "Confirmando…" : "Confirmar presença"}</button>
                  <p className="text-xs text-neutral-500 mt-3 text-center">Ao confirmar, você entra na fila com prioridade de agendamento. Confirme até {info.fecha_as}.</p>
                </>
              )}
              {e === "cedo" && (
                <div className="border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-amber-200">
                  A confirmação abre às <strong>{info.abre_as}</strong> ({info.abre_min} minutos antes do horário{info.data ? ` de ${dBR(info.data)}` : ""}).
                  Volte por este mesmo link quando estiver chegando.
                </div>
              )}
              {(e === "confirmada" || e === "em_atendimento") && (
                <div className="text-center py-2">
                  <CheckCircle2 size={44} className="mx-auto text-emerald-400" />
                  <p className="text-neutral-300 text-sm mt-3">{e === "em_atendimento" ? "Você já está em atendimento." : "Você já está na fila com a tag de agendamento. Aguarde ser chamado."}</p>
                </div>
              )}
              {(e === "passou" || e === "cancelada" || e === "concluida") && (
                <div className="text-center py-2 text-sm text-neutral-400">
                  <CalendarX2 size={40} className="mx-auto text-neutral-500 mb-3" />
                  {e === "concluida" ? "Este atendimento já foi concluído. Obrigado!"
                    : e === "passou" ? `Passou o prazo para confirmar (${info.tolerancia_min} minutos depois do horário). Você ainda pode ser atendido pela fila.`
                    : "Este agendamento foi cancelado ou remarcado. Confira seus horários em Meus agendamentos."}
                </div>
              )}
              {err && <div className="text-sm text-red-300 mt-3">{err}</div>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
