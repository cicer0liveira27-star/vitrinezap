import React, { useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Upload, X, AlertTriangle } from "lucide-react";

/** Mudança de servidor: carrega o "Backup completo" (JSON) neste banco. */
export default function RestoreBackup() {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  const run = async () => {
    setBusy(true);
    try {
      const text = await file.text();
      const { data } = await api.post("/admin/restore", text, {
        params: { confirm }, headers: { "Content-Type": "application/json" }, timeout: 600000,
      });
      setDone(data);
      toast.success(`Backup restaurado: ${data.total} registros`);
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail) || "Erro ao restaurar"); }
    finally { setBusy(false); }
  };

  const logout = () => { try { localStorage.removeItem("bdl_token"); } catch {} window.location.href = "/login"; };

  return (
    <>
      <button onClick={() => { setOpen(true); setDone(null); setFile(null); setConfirm(""); }} data-testid="restore-open"
        className="btn-ghost-gold px-4 py-2 rounded-full text-sm inline-flex items-center gap-2">
        <Upload size={14} /> Restaurar backup
      </button>
      {open && (
        <div className="fixed inset-0 z-[80] bg-black/75 flex items-start justify-center p-4 overflow-y-auto" onClick={() => !busy && setOpen(false)}>
          <div onClick={e => e.stopPropagation()} className="w-full max-w-lg border border-white/10 bg-[#141518] p-6 space-y-4 my-10">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2 text-brand"><Upload size={18} /><span className="font-display text-2xl text-white">Restaurar backup</span></div>
              {!busy && <button onClick={() => setOpen(false)} className="text-neutral-400 hover:text-white"><X /></button>}
            </div>
            {!done ? (
              <>
                <p className="text-sm text-neutral-400">Use na mudança de servidor: escolha o arquivo baixado em <strong>Backup completo</strong> no site antigo.</p>
                <input type="file" accept=".json,application/json" onChange={e => setFile(e.target.files?.[0] || null)} data-testid="restore-file"
                  className="block w-full text-sm text-neutral-300 file:mr-3 file:px-4 file:py-2 file:rounded-full file:border-0 file:bg-brand file:text-black" />
                {file && <div className="text-xs text-neutral-500">{file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB</div>}
                <div className="border border-amber-500/40 bg-amber-500/5 p-3 text-xs text-amber-200 flex gap-2">
                  <AlertTriangle size={16} className="shrink-0" />
                  <div>Tudo o que está neste banco é substituído pelo conteúdo do backup (clientes, planos, caixa, equipe e senhas). Depois você entra de novo com a sua senha de sempre.</div>
                </div>
                <input value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="Digite RESTAURAR para confirmar"
                  className="input-dark w-full px-3 py-2.5 rounded" data-testid="restore-confirm" />
                <button disabled={!file || busy || confirm.trim().toUpperCase() !== "RESTAURAR"} onClick={run} data-testid="restore-run"
                  className="btn-gold w-full py-3 rounded-full text-sm disabled:opacity-40">
                  {busy ? "Restaurando… não feche a página" : "Restaurar"}
                </button>
              </>
            ) : (
              <div className="space-y-3">
                <div className="text-emerald-400 font-medium">Pronto! {done.total} registros restaurados{done.exportado_em ? ` (backup de ${new Date(done.exportado_em).toLocaleString("pt-BR")})` : ""}.</div>
                <ul className="text-xs text-neutral-400 grid grid-cols-2 gap-x-4 max-h-48 overflow-y-auto">
                  {Object.entries(done.colecoes).map(([k, v]) => <li key={k} className="flex justify-between"><span>{k}</span><span>{v}</span></li>)}
                </ul>
                <button onClick={logout} className="btn-gold w-full py-3 rounded-full text-sm">Entrar de novo</button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
