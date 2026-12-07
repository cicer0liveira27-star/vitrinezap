import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Upload, AlertTriangle, CheckCircle2 } from "lucide-react";

// Importação da planilha de clientes (modelo clientes_completo.csv, o mesmo do "Exportar clientes").
// Cliente novo entra com a senha padrão; quem já existe tem dados e plano atualizados e mantém a senha.
export default function ImportClients({ onDone, onClose }) {
  const [lastAt, setLastAt] = useState(null);
  const [file, setFile] = useState(null);
  const [senha, setSenha] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [substituir, setSubstituir] = useState(false);

  useEffect(() => {
    api.get("/admin/import-status").then(r => setLastAt(r.data.last_at || null)).catch(() => {});
  }, []);

  const send = async (simular) => {
    if (!file) { toast.error("Escolha a planilha"); return; }
    if (senha.length < 8) { toast.error("A senha padrão precisa ter pelo menos 8 caracteres"); return; }
    if (!simular && !window.confirm(
      "Importar a planilha? Clientes novos serão cadastrados e quem já existe terá os dados e o plano atualizados (a senha dele não muda)."
      + (substituir ? `\n\nSUBSTITUIR está marcado: ${result?.removidos || 0} cliente(s) da importação anterior que não estão nesta planilha serão APAGADOS.` : "")
    )) return;
    setBusy(true);
    try {
      const { data } = await api.post("/admin/import-clients", { contratos_csv: [await file.text()], senha, simular, substituir });
      setResult(data);
      if (!simular) { toast.success(`${data.cadastrados} clientes cadastrados`); onDone && onDone(); }
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail) || "Erro na importação"); }
    finally { setBusy(false); }
  };

  return (
    <div className="border border-white/5 bg-[#1D1F23] p-5" data-testid="import-clients">
      <div className="flex items-center gap-2 text-brand">
        <Upload size={14} /><span className="label-eyebrow">Importar clientes</span>
        {onClose && <button onClick={onClose} className="ml-auto text-xs text-neutral-500 hover:text-white">Fechar</button>}
      </div>
      <div className="text-xs text-neutral-500 mt-2">
        Use a planilha no mesmo modelo do botão "Exportar clientes". Novos clientes entram com a senha padrão e trocam no 1º acesso;
        quem já tem cadastro só tem os dados e o plano atualizados.
        {lastAt && <> Última importação: {new Date(lastAt).toLocaleString("pt-BR")}.</>}
      </div>

      {(<>
        <div className="mt-5 grid md:grid-cols-2 gap-4">
          <label className="text-xs text-neutral-400">Planilha de clientes (.csv)
            <input type="file" accept=".csv,text/csv" onChange={e => { setFile(e.target.files[0] || null); setResult(null); }}
              className="block mt-1 text-sm" data-testid="imp-file" />
          </label>
          <label className="text-xs text-neutral-400">Senha padrão (o cliente troca no 1º acesso)
            <input type="text" value={senha} onChange={e => { setSenha(e.target.value); setResult(null); }}
              className="input-dark w-full px-3 py-2 rounded mt-1" data-testid="imp-senha" />
          </label>
        </div>
        <label className="flex items-start gap-2 mt-4 text-sm text-neutral-300">
          <input type="checkbox" checked={substituir} onChange={e => { setSubstituir(e.target.checked); setResult(null); }}
            className="accent-brand mt-1" data-testid="imp-substituir" />
          <span>Substituir a importação anterior
            <span className="block text-xs text-neutral-500">Quem entrou por importação e não está nesta planilha é removido da base. Clientes cadastrados pelo painel ou pelo site não são afetados.</span>
          </span>
        </label>
        <div className="flex flex-wrap gap-3 mt-5">
          <button onClick={() => send(true)} disabled={busy} className="btn-ghost-gold px-5 py-2 rounded-full text-sm">
            {busy ? "Processando…" : "1. Conferir"}
          </button>
          <button onClick={() => send(false)} disabled={busy || !result || !result.simulacao} data-testid="imp-run"
            className="btn-gold px-5 py-2 rounded-full text-sm disabled:opacity-40">
            2. Importar
          </button>
        </div>
      </>)}

      {result && (
        <div className={`mt-6 border p-4 text-sm ${result.simulacao ? "border-amber-500/40" : "border-emerald-500/40"}`}>
          <div className="flex items-center gap-2 mb-3">
            {result.simulacao ? <AlertTriangle size={15} className="text-amber-400" /> : <CheckCircle2 size={15} className="text-emerald-400" />}
            <strong>{result.simulacao ? "Conferência (nada foi gravado ainda)" : "Importação concluída"}</strong>
          </div>
          <div className="text-neutral-300">
            {result.contratos} clientes na planilha · <strong>{result.cadastrados + result.equipe_vinculada}</strong> {result.simulacao ? "serão cadastrados" : "cadastrados"} ·{" "}
            <span className="text-emerald-400">{result.regulares} regulares</span> ·{" "}
            <span className="text-red-400">{result.atrasados} atrasados</span>
            {result.nao_cadastrados > 0 && <> · {result.nao_cadastrados} com problema</>}
            {result.removidos > 0 && <> · <span className="text-red-400">{result.removidos} {result.simulacao ? "serão removidos" : "removidos"}</span></>}
          </div>
        </div>
      )}
    </div>
  );
}
