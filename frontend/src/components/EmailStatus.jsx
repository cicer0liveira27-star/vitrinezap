import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";
import { toast } from "sonner";
import { Mail, CheckCircle2, AlertTriangle, Send } from "lucide-react";

const PROV = { smtp: "Gmail / SMTP", resend: "Resend", emergent: "Emergent", nenhum: "Nenhum configurado" };
const KIND = { cobranca: "Cobrança", senha: "Senha", teste: "Teste", geral: "Agendamento" };

// Painel: mostra se os e-mails estão saindo, com teste e histórico dos últimos envios.
export default function EmailStatus() {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  const emTeste = !!user?.trial;   // contas em teste não veem os e-mails do GestorBarber: só o Master
  const load = () => api.get("/admin/email/status").then(r => setSt(r.data)).catch(() => {});
  useEffect(() => { if (!emTeste) load(); }, [emTeste]);
  const test = async () => {
    setBusy(true);
    try {
      const { data } = await api.post("/admin/email/test", {});
      data.ok ? toast.success(`E-mail de teste enviado para ${data.to}. Confira a caixa de entrada (e o spam).`)
              : toast.error(`Falhou: ${data.error}`);
      load();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(false); }
  };
  if (emTeste || !st) return null;
  const ok = st.enabled && st.errors_30d === 0;
  return (
    <div className="border border-white/5 bg-[#1D1F23] p-5" data-testid="email-status">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Mail size={15} className="text-brand" />
          <span className="label-eyebrow">E-mails de cobrança e senha</span>
          {st.enabled ? (ok ? <CheckCircle2 size={15} className="text-emerald-400" /> : <AlertTriangle size={15} className="text-amber-300" />)
            : <AlertTriangle size={15} className="text-red-400" />}
        </div>
        <div className="flex gap-3">
          <button onClick={() => setOpen(!open)} className="text-xs text-neutral-400 hover:text-white">{open ? "Esconder histórico" : "Ver histórico"}</button>
          <button onClick={test} disabled={busy} className="btn-ghost-gold px-4 py-2 rounded-full text-sm inline-flex items-center gap-2">
            <Send size={13} /> {busy ? "Enviando…" : "Enviar e-mail de teste"}
          </button>
        </div>
      </div>
      <div className="text-sm text-neutral-400 mt-2">
        Provedor: <strong className="text-neutral-200">{PROV[st.provider] || st.provider}</strong>
        {st.from && <> · remetente {st.from}</>} · últimos 30 dias: <span className="text-emerald-400">{st.sent_30d} enviados</span>
        {st.errors_30d > 0 && <> · <span className="text-red-400">{st.errors_30d} com erro</span></>}
      </div>
      {!st.enabled && <div className="text-xs text-red-300 mt-2">Nenhum e-mail está saindo. Configure o Gmail (SMTP) nos Segredos do Emergent e republique.</div>}
      {open && (
        <div className="mt-4 max-h-72 overflow-y-auto text-xs">
          {st.log.length === 0 ? <div className="text-neutral-500">Nenhum envio registrado ainda.</div> : st.log.map(l => (
            <div key={l.id} className="flex flex-wrap gap-x-3 border-t border-white/5 py-1.5">
              <span className="text-neutral-500">{new Date(l.created_at).toLocaleString("pt-BR")}</span>
              <span>{KIND[l.kind] || l.kind}</span>
              <span className="text-neutral-300">{l.to}</span>
              {l.status === "enviado" ? <span className="text-emerald-400">enviado</span> : <span className="text-red-400" title={l.error}>erro: {(l.error || "").slice(0, 120)}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
