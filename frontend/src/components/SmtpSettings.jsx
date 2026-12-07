import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { Mail, Send, Save, Trash2, CheckCircle2, AlertTriangle } from "lucide-react";
import { api, formatApiError } from "../lib/api";

// E-mail que envia as mensagens automáticas (confirmação de agendamento, cobrança, senha, avisos).
const inp = "input-dark w-full px-3 py-2 rounded text-sm";

export default function SmtpSettings({ bloqueado = false }) {
  const [st, setSt] = useState(null);
  const [f, setF] = useState({ host: "smtp.gmail.com", port: 587, user: "", password: "", from_email: "", reply_to: "" });
  const [busy, setBusy] = useState("");

  const aplica = (d) => {
    setSt(d);
    if (d.source === "painel") setF({ host: d.host, port: d.port, user: d.user, password: "", from_email: d.from_email || "", reply_to: d.reply_to || "" });
  };
  useEffect(() => { if (!bloqueado) api.get("/admin/email/smtp").then(r => aplica(r.data)).catch(() => {}); }, [bloqueado]);

  const set = (k) => (e) => setF({ ...f, [k]: k === "port" ? Number(e.target.value) : e.target.value });

  const salvar = async (e) => {
    e.preventDefault();
    setBusy("salvar");
    try {
      const { data } = await api.put("/admin/email/smtp", f);
      aplica(data);
      toast.success("Conectado! Os e-mails automáticos vão sair por " + (data.from_email || data.user));
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setBusy(""); }
  };
  const testar = async () => {
    setBusy("teste");
    try {
      const { data } = await api.post("/admin/email/test", {});
      data.ok ? toast.success(`E-mail de teste enviado para ${data.to}`) : toast.error(`Falhou: ${data.error}`);
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setBusy(""); }
  };
  const remover = async () => {
    setBusy("remover");
    try { aplica((await api.delete("/admin/email/smtp")).data); setF({ host: "smtp.gmail.com", port: 587, user: "", password: "", from_email: "", reply_to: "" }); toast.success("Configuração removida"); }
    catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setBusy(""); }
  };

  return (
    <div className="border border-white/5 bg-[#1D1F23] p-5 space-y-4 lg:col-span-2" data-testid="smtp-settings">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 text-brand"><Mail size={15} /><span className="label-eyebrow">E-mail de envio (SMTP)</span></div>
        {st && (st.enabled
          ? <span className="text-[11px] text-emerald-300 flex items-center gap-1"><CheckCircle2 size={12} /> Enviando por {st.from_email || st.user || st.provider}{st.source === "servidor" ? " (configurado no servidor)" : ""}</span>
          : <span className="text-[11px] text-amber-300 flex items-center gap-1"><AlertTriangle size={12} /> Nenhum e-mail configurado: as mensagens automáticas não saem</span>)}
      </div>
      <p className="text-xs text-neutral-400 max-w-3xl">
        É por este e-mail que saem as mensagens automáticas: confirmação de agendamento, cobrança dos planos, recuperação de senha e avisos.
        No <b>Gmail</b>, use servidor <code>smtp.gmail.com</code>, porta 587 e uma <b>senha de app</b> (crie em myaccount.google.com/apppasswords, com a verificação em duas etapas ligada). A senha normal do Gmail não funciona.
      </p>
      {bloqueado ? (
        <div className="text-sm text-neutral-400 border border-white/10 p-4 rounded">No teste os e-mails saem pelo GestorBarber. Depois de contratar, você coloca o e-mail da sua barbearia aqui.</div>
      ) : (
        <form onSubmit={salvar} className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="text-xs text-neutral-400 block">Servidor SMTP<input required value={f.host} onChange={set("host")} className={`${inp} mt-1`} placeholder="smtp.gmail.com" data-testid="smtp-host" /></label>
          <label className="text-xs text-neutral-400 block">Porta
            <select value={f.port} onChange={set("port")} className={`${inp} mt-1`} data-testid="smtp-port">
              <option value={587}>587 (STARTTLS, recomendado)</option><option value={465}>465 (SSL)</option><option value={2525}>2525</option><option value={25}>25</option>
            </select>
          </label>
          <label className="text-xs text-neutral-400 block">Usuário <span className="text-neutral-600">(no Gmail, o próprio e-mail)</span><input required type="text" value={f.user} onChange={set("user")} className={`${inp} mt-1`} placeholder="contato@suabarbearia.com" autoComplete="off" spellCheck={false} data-testid="smtp-user" /></label>
          <label className="text-xs text-neutral-400 block">Senha {st?.has_password && st?.source === "painel" ? <span className="text-neutral-500">(deixe em branco para manter)</span> : null}
            <input type="password" value={f.password} onChange={set("password")} className={`${inp} mt-1`} autoComplete="new-password"
              placeholder={st?.has_password && st?.source === "painel" ? "••••••••  já salva" : "Senha de app"} data-testid="smtp-password" />
          </label>
          <label className="text-xs text-neutral-400 block">Nome/e-mail remetente <span className="text-neutral-500">(opcional)</span><input type="email" value={f.from_email} onChange={set("from_email")} className={`${inp} mt-1`} placeholder="igual ao usuário" /></label>
          <label className="text-xs text-neutral-400 block">Respostas vão para <span className="text-neutral-500">(opcional)</span><input type="email" value={f.reply_to} onChange={set("reply_to")} className={`${inp} mt-1`} placeholder="seu e-mail de atendimento" /></label>
          <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap gap-2 pt-1">
            <button disabled={!!busy} className="btn-gold px-5 py-2.5 rounded-full text-sm inline-flex items-center gap-2 disabled:opacity-60" data-testid="smtp-save">
              <Save size={13} /> {busy === "salvar" ? "Conectando…" : "Salvar e testar conexão"}
            </button>
            {st?.enabled && <button type="button" onClick={testar} disabled={!!busy} className="btn-ghost-gold px-5 py-2.5 rounded-full text-sm inline-flex items-center gap-2 disabled:opacity-60">
              <Send size={13} /> {busy === "teste" ? "Enviando…" : "Enviar e-mail de teste para mim"}
            </button>}
            {st?.source === "painel" && <button type="button" onClick={remover} disabled={!!busy} className="px-4 py-2.5 rounded-full text-xs inline-flex items-center gap-2 text-neutral-400 hover:text-red-300">
              <Trash2 size={13} /> Remover
            </button>}
          </div>
        </form>
      )}
    </div>
  );
}
