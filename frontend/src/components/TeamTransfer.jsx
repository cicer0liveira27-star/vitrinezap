import React, { useState } from "react";
import { api, formatApiError, BACKEND_URL } from "../lib/api";
import { toast } from "sonner";
import { Download, Upload, X, AlertTriangle, CheckCircle2 } from "lucide-react";

// Exportar/importar a equipe (barbeiros com unidade, comissão e agenda + acessos de barbeiro/recepção)
// entre a prévia e o site publicado.
export default function TeamTransfer({ onDone }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const [substituir, setSubstituir] = useState(true);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const exportTeam = async () => {
    try {
      const token = localStorage.getItem("bdl_token");
      const res = await fetch(`${BACKEND_URL}/api/admin/team/export`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials: "include",
      });
      if (!res.ok) throw new Error();
      const name = (res.headers.get("Content-Disposition") || "").match(/filename="(.+)"/)?.[1] || "equipe-barbearia.json";
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
      toast.success("Equipe exportada. O arquivo tem os acessos da equipe: guarde com cuidado.");
    } catch { toast.error("Erro ao exportar a equipe"); }
  };

  const pick = async (file) => {
    setResult(null); setData(null);
    if (!file) return;
    try { setData(JSON.parse(await file.text())); }
    catch { toast.error("Arquivo inválido"); }
  };

  const send = async (simular) => {
    if (!data) { toast.error("Escolha o arquivo da equipe"); return; }
    if (!simular && !window.confirm(
      `Importar ${result?.barbeiros || 0} barbeiro(s)?` +
      (substituir && result?.barbeiros_removidos ? `\n\n${result.barbeiros_removidos} barbeiro(s) que não estão no arquivo serão REMOVIDOS: ${result.removidos_nomes.join(", ")}` : "")
    )) return;
    setBusy(true);
    try {
      const { data: r } = await api.post("/admin/team/import", { data, substituir, simular });
      setResult(r);
      if (!simular) { toast.success("Equipe importada"); onDone && onDone(); }
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail) || "Erro na importação"); }
    finally { setBusy(false); }
  };

  return (
    <>
      <div className="flex flex-wrap gap-3 justify-end mb-6">
        <button onClick={() => setOpen(true)} data-testid="team-import"
          className="btn-ghost-gold px-4 py-2 rounded-full text-sm inline-flex items-center gap-2">
          <Upload size={14} /> Importar equipe
        </button>
        <button onClick={exportTeam} data-testid="team-export"
          className="btn-gold px-4 py-2 rounded-full text-sm inline-flex items-center gap-2">
          <Download size={14} /> Exportar equipe
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-[70] bg-black/70 flex items-start justify-center p-4 overflow-y-auto" onClick={() => setOpen(false)}>
          <div onClick={e => e.stopPropagation()} className="w-full max-w-lg border border-white/10 bg-[#141518] p-6 space-y-5 my-10">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-display text-2xl">Importar equipe</div>
                <div className="text-sm text-neutral-400 mt-1">Use o arquivo do botão "Exportar equipe" do outro ambiente.</div>
              </div>
              <button onClick={() => setOpen(false)} className="text-neutral-400 hover:text-white"><X /></button>
            </div>

            <input type="file" accept=".json,application/json" onChange={e => pick(e.target.files[0])} className="block text-sm" data-testid="team-file" />

            <label className="flex items-start gap-2 text-sm text-neutral-300">
              <input type="checkbox" checked={substituir} onChange={e => { setSubstituir(e.target.checked); setResult(null); }} className="accent-brand mt-1" />
              <span>Substituir os barbeiros atuais
                <span className="block text-xs text-neutral-500">Barbeiros que não estão no arquivo saem da lista. Agendamentos antigos continuam no histórico.</span>
              </span>
            </label>

            {result && (
              <div className={`border p-4 text-sm space-y-2 ${result.simulacao ? "border-amber-500/40" : "border-emerald-500/40"}`}>
                <div className="flex items-center gap-2">
                  {result.simulacao ? <AlertTriangle size={15} className="text-amber-400" /> : <CheckCircle2 size={15} className="text-emerald-400" />}
                  <strong>{result.simulacao ? "Conferência (nada foi gravado ainda)" : "Importação concluída"}</strong>
                </div>
                <ul className="text-neutral-300 space-y-0.5">
                  {result.lista.map(b => <li key={b.nome}>{b.nome} · {b.unidade} · comissão {b.comissao}%</li>)}
                </ul>
                <div className="text-xs text-neutral-400">
                  {result.barbeiros_novos} novo(s) · {result.barbeiros_atualizados} atualizado(s) · {result.acessos_novos + result.acessos_atualizados} acesso(s) da equipe
                  {result.barbeiros_removidos > 0 && <span className="text-red-400"> · {result.barbeiros_removidos} {result.simulacao ? "serão removidos" : "removidos"}: {result.removidos_nomes.join(", ")}</span>}
                </div>
              </div>
            )}

            <div className="flex gap-3">
              <button onClick={() => send(true)} disabled={busy || !data} className="btn-ghost-gold flex-1 py-2 rounded-full text-sm disabled:opacity-40">
                {busy ? "Processando…" : "1. Conferir"}
              </button>
              <button onClick={() => send(false)} disabled={busy || !result || !result.simulacao} data-testid="team-run"
                className="btn-gold flex-1 py-2 rounded-full text-sm disabled:opacity-40">
                2. Importar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
