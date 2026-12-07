import React, { useMemo, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { X, Mail, MessageCircle, CheckCircle2, Send } from "lucide-react";
import { waChargeLink } from "../lib/whatsapp";
import { dBR } from "../lib/dates";

const BRL = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const isToday = (iso) => iso && new Date(iso).toDateString() === new Date().toDateString();

/**
 * Cobrar todos que devem:
 *  - E-mail: o sistema envia para todos de uma vez (pula quem já recebeu nas últimas 24h).
 *  - WhatsApp: o navegador só abre uma conversa por clique, então é em sequência: "Abrir próximo" vai de um em um.
 */
export default function ChargeAllModal({ list, onClose }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [sentWa, setSentWa] = useState(() => new Set(list.filter(c => isToday(c.last_wa)).map(c => c.user_id)));
  const total = useMemo(() => list.reduce((t, c) => t + Number(c.price || 0), 0), [list]);
  const withPhone = list.filter(c => waChargeLink(c.phone, c.name));
  const pending = withPhone.filter(c => !sentWa.has(c.user_id));

  const sendEmails = async (force = false) => {
    if (!force && !window.confirm(`Enviar o e-mail de cobrança para ${list.length} cliente(s)?`)) return;
    setBusy(true);
    try {
      const { data } = await api.post("/billing/charge-all", { force });
      setResult(data);
      if (data.sent) toast.success(`${data.sent} e-mail(s) de cobrança enviado(s)`);
      if (data.error_note) toast.error(data.error_note);
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail) || "Erro ao enviar"); }
    finally { setBusy(false); }
  };

  const openWa = (c) => {
    const url = waChargeLink(c.phone, c.name);
    if (!url) return;
    window.open(url, "_blank");
    setSentWa(s => new Set(s).add(c.user_id));
    api.post("/billing/mark-whatsapp", { user_id: c.user_id }).catch(() => {});
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/75 flex items-start justify-center p-4 overflow-y-auto" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} data-testid="charge-all" className="w-full max-w-2xl rounded-2xl border border-white/10 bg-[#141518] p-6 space-y-5 my-10">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-2xl font-semibold text-white">Cobrar todos que devem</div>
            <div className="text-sm text-neutral-400 mt-1">{list.length} cliente(s) com mensalidade vencida · {BRL(total)} em aberto</div>
          </div>
          <button onClick={onClose} className="text-neutral-400 hover:text-white"><X /></button>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="rounded-xl border border-white/10 p-4 space-y-3">
            <div className="flex items-center gap-2 font-semibold text-white"><Mail size={16} className="text-sky-400" /> Por e-mail</div>
            <div className="text-xs text-neutral-400">O sistema envia para todos de uma vez. Quem já recebeu nas últimas 24h é pulado.</div>
            <button disabled={busy || !list.length} onClick={() => sendEmails(false)} data-testid="charge-email-all"
              className="btn-gold w-full py-2.5 rounded-full text-sm inline-flex items-center justify-center gap-2 disabled:opacity-40">
              <Send size={13} /> {busy ? "Enviando…" : `Enviar e-mail para todos (${list.length})`}
            </button>
            {result && (
              <div className="text-xs space-y-0.5 text-neutral-300">
                <div className="text-emerald-400">Enviados: {result.sent}</div>
                {result.skipped_recent > 0 && <div>Já cobrados nas últimas 24h: {result.skipped_recent} <button onClick={() => sendEmails(true)} className="underline text-brand ml-1">reenviar mesmo assim</button></div>}
                {result.no_email > 0 && <div>Sem e-mail no cadastro: {result.no_email}</div>}
                {result.errors > 0 && <div className="text-red-400">Falhas: {result.errors}{result.error_note ? ` · ${result.error_note}` : ""}</div>}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-white/10 p-4 space-y-3">
            <div className="flex items-center gap-2 font-semibold text-white"><MessageCircle size={16} className="text-emerald-400" /> Por WhatsApp</div>
            <div className="text-xs text-neutral-400">Cada clique abre a conversa do próximo cliente com a mensagem pronta; é só apertar enviar no WhatsApp.</div>
            <button disabled={!pending.length} onClick={() => openWa(pending[0])} data-testid="charge-wa-next"
              className="w-full py-2.5 rounded-full text-xs inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-40">
              <MessageCircle size={13} /> {pending.length ? `Abrir próximo · ${pending[0].name.split(" ")[0]} (${withPhone.length - pending.length + 1}/${withPhone.length})` : "Todos cobrados hoje"}
            </button>
            <div className="h-1.5 rounded-full bg-white/5"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${withPhone.length ? (withPhone.length - pending.length) / withPhone.length * 100 : 0}%` }} /></div>
            {list.length - withPhone.length > 0 && <div className="text-[11px] text-neutral-500">{list.length - withPhone.length} sem telefone válido</div>}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.06] divide-y divide-white/[0.05] max-h-[40vh] overflow-y-auto">
          {list.map(c => {
            const done = sentWa.has(c.user_id);
            return (
              <div key={c.user_id} className="flex items-center gap-3 px-4 py-2.5">
                <div className="flex-1 min-w-0">
                  <div className="text-sm text-white truncate">{c.name}</div>
                  <div className="text-[11px] text-neutral-500 truncate">
                    Plano {c.plan_name} · venceu {dBR(c.due_date)} · {BRL(c.price)}
                    {c.last_email && <> · e-mail {dBR(c.last_email.slice(0, 10))}</>}
                  </div>
                </div>
                {done && <CheckCircle2 size={16} className="text-emerald-400 shrink-0" title="Cobrado no WhatsApp hoje" />}
                {waChargeLink(c.phone, c.name)
                  ? <button onClick={() => openWa(c)} title="Cobrar no WhatsApp"
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-white shrink-0 ${done ? "bg-emerald-900" : "bg-emerald-600 hover:bg-emerald-500"}`}><MessageCircle size={14} /></button>
                  : <span className="text-[10px] text-neutral-600">sem telefone</span>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
