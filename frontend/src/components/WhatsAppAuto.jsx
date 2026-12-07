import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { MessageCircle, Send, CheckCircle2, AlertTriangle } from "lucide-react";
import { api, formatApiError } from "../lib/api";
import { fmtFone } from "../lib/fone";

// Mensagens automáticas no WhatsApp (API oficial da Meta). O número e o token ficam no servidor do GestorBarber;
// aqui a barbearia escolhe o que o cliente recebe.
const ITENS = [
  { k: "confirmacao", t: "Confirmação ao agendar", d: "Assim que o cliente marca (ou remarca): dia, hora, barbeiro e endereço." },
  { k: "lembrete", t: "Lembrete antes do horário", d: "Com o link para confirmar a presença e entrar na fila." },
  { k: "fila", t: "Aviso da fila", d: "Quando está chegando a vez e quando é chamado." },
  { k: "cobranca", t: "Cobrança do plano", d: "Lembrete da mensalidade antes e no dia do vencimento, com o link para pagar." },
];

function Chave({ on, onClick, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={onClick}
      className={`relative w-10 h-6 rounded-full transition shrink-0 ${on ? "bg-brand" : "bg-white/10"} ${disabled ? "opacity-40" : ""}`}>
      <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
    </button>
  );
}

export default function WhatsAppAuto() {
  const [d, setD] = useState(null);
  const [fone, setFone] = useState("");
  const [busy, setBusy] = useState("");

  useEffect(() => { api.get("/admin/whatsapp").then(r => setD(r.data)).catch(() => {}); }, []);
  if (!d) return null;
  const cfg = d.config;

  const salvar = async (mud) => {
    setBusy("salvar");
    try { const { data } = await api.put("/admin/whatsapp", mud); setD(data); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(""); }
  };
  const testar = async () => {
    setBusy("teste");
    try { await api.post("/admin/whatsapp/teste", { phone: fone }); toast.success("Mensagem de teste enviada. Confira o WhatsApp."); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(""); }
  };

  return (
    <div className="border border-white/5 bg-[#1D1F23] p-5 space-y-4" data-testid="whatsapp-auto">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 text-brand"><MessageCircle size={15} /><span className="label-eyebrow">WhatsApp automático</span></div>
        {d.configurado
          ? <span className="flex items-center gap-1 text-[11px] text-emerald-400"><CheckCircle2 size={12} />Conectado · {d.enviadas_mes} enviada(s) este mês</span>
          : <span className="flex items-center gap-1 text-[11px] text-amber-400"><AlertTriangle size={12} />Aguardando ativação pelo GestorBarber</span>}
      </div>

      <div className="space-y-3">
        {ITENS.map(i => (
          <div key={i.k} className="flex items-start justify-between gap-4 border-b border-white/5 pb-3 last:border-0 last:pb-0">
            <div className="min-w-0">
              <div className="text-sm">{i.t}</div>
              <div className="text-[11px] text-neutral-500">{i.d}</div>
              {i.k === "lembrete" && cfg.lembrete && (
                <label className="text-[11px] text-neutral-400 mt-2 flex items-center gap-2">Enviar
                  <select value={cfg.lembrete_horas} onChange={e => salvar({ lembrete_horas: Number(e.target.value) })} className="input-dark px-2 py-1 rounded text-xs">
                    {[1, 2, 3, 4, 6, 12, 24].map(h => <option key={h} value={h}>{h}h</option>)}
                  </select> antes do horário
                </label>
              )}
              {i.k === "fila" && cfg.fila && (
                <label className="text-[11px] text-neutral-400 mt-2 flex items-center gap-2">Avisar quando faltarem
                  <select value={cfg.fila_avisar} onChange={e => salvar({ fila_avisar: Number(e.target.value) })} className="input-dark px-2 py-1 rounded text-xs">
                    {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}
                  </select> pessoa(s)
                </label>
              )}
            </div>
            <Chave on={!!cfg[i.k]} disabled={busy === "salvar"} onClick={() => salvar({ [i.k]: !cfg[i.k] })} />
          </div>
        ))}
      </div>

      {d.configurado ? (
        <div className="flex items-end gap-2 flex-wrap">
          <label className="text-xs text-neutral-400 block flex-1 min-w-[12rem]">Testar no seu WhatsApp
            <input value={fone} onChange={e => setFone(fmtFone(e.target.value))} placeholder="(81) 99999-9999" className="input-dark w-full px-3 py-2 rounded text-sm mt-1" />
          </label>
          <button onClick={testar} disabled={busy === "teste" || fone.replace(/\D/g, "").length < 10} className="btn-ghost-gold px-4 py-2 text-sm flex items-center gap-2 disabled:opacity-40"><Send size={13} />Enviar teste</button>
        </div>
      ) : (
        <div className="text-[11px] text-neutral-500">Você já pode deixar escolhido o que quer enviar. As mensagens começam a sair assim que o WhatsApp do GestorBarber for ativado.</div>
      )}
      {d.ultimo_erro && <div className="text-[11px] text-red-300">Último erro: {d.ultimo_erro.erro}</div>}
      <div className="text-[11px] text-neutral-500">O cliente só recebe se tiver WhatsApp com DDD no cadastro.</div>
    </div>
  );
}
