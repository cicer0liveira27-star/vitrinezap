import React, { useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Tv, X, Copy } from "lucide-react";

/** Master: acessos TV (chamador da fila). Uma TV por unidade, todas com a mesma senha. */
export default function TvAccess() {
  const [open, setOpen] = useState(false);
  const [pwd, setPwd] = useState("");
  const [busy, setBusy] = useState(false);
  const link = `${window.location.origin}/tv`;
  const trocar = async () => {
    if (pwd.length < 6) { toast.error("A senha precisa ter pelo menos 6 caracteres"); return; }
    if (!window.confirm("Trocar a senha dos acessos TV? As TVs já conectadas vão pedir a senha nova.")) return;
    setBusy(true);
    try { await api.post("/admin/tv/senha", { password: pwd }); toast.success("Senha dos acessos TV trocada"); setPwd(""); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(false); }
  };
  return (
    <>
      <button onClick={() => setOpen(true)} data-testid="tv-access"
        className="btn-ghost-gold px-4 py-2 rounded-full text-sm inline-flex items-center gap-2">
        <Tv size={14} /> Acessos TV
      </button>
      {open && (
        <div className="fixed inset-0 z-[80] bg-black/75 flex items-start justify-center p-4 overflow-y-auto" onClick={() => setOpen(false)}>
          <div onClick={e => e.stopPropagation()} className="w-full max-w-lg border border-white/10 bg-[#141518] p-6 space-y-4 my-10 text-left">
            <div className="flex items-start justify-between">
              <div className="font-display text-2xl">Acessos TV (chamador)</div>
              <button onClick={() => setOpen(false)} className="text-neutral-400 hover:text-white"><X /></button>
            </div>
            <ol className="text-sm text-neutral-300 space-y-2 list-decimal pl-5">
              <li>Na TV de cada unidade, abra o navegador no endereço abaixo.</li>
              <li>Escolha a unidade daquela TV e digite a senha dos acessos TV.</li>
              <li>Toque uma vez em "ativar o som" e deixe em tela cheia.</li>
            </ol>
            <div className="flex gap-2">
              <input readOnly value={link} className="input-dark flex-1 px-3 py-2 rounded" />
              <button onClick={() => { navigator.clipboard?.writeText(link); toast.success("Endereço copiado"); }}
                className="px-3 rounded border border-white/10 text-brand"><Copy size={14} /></button>
            </div>
            <div className="text-xs text-neutral-500">A TV mostra só o número do dia, o primeiro nome com a inicial do sobrenome e o barbeiro. Ela fica conectada por até 1 ano.</div>
            <div className="border-t border-white/5 pt-4 space-y-2">
              <div className="text-xs text-neutral-400">Trocar a senha dos acessos TV</div>
              <div className="flex gap-2">
                <input type="password" value={pwd} onChange={e => setPwd(e.target.value)} autoComplete="new-password" placeholder="Nova senha" className="input-dark flex-1 px-3 py-2 rounded" />
                <button onClick={trocar} disabled={busy} className="btn-gold px-4 rounded-full text-sm disabled:opacity-50">Trocar</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
