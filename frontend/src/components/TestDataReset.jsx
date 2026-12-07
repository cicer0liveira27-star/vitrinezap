import React, { useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Eraser, X, AlertTriangle, ShieldCheck } from "lucide-react";

/**
 * Início do site: apaga os lançamentos de teste (comandas, fila, agendamentos até hoje, caixa exceto planos,
 * vendas, estoque movimentado, feedbacks). Planos, assinaturas, vencimentos, clientes e pagamentos de planos ficam.
 */
export default function TestDataReset({ onBackup }) {
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState(null);
  const [confirm, setConfirm] = useState("");
  const [zeroStock, setZeroStock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  const show = async () => {
    setOpen(true); setDone(null); setConfirm("");
    try { const { data } = await api.get("/admin/test-data"); setInfo(data); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const run = async () => {
    setBusy(true);
    try {
      const { data } = await api.post("/admin/test-data/clear", { confirm, zero_stock: zeroStock });
      setDone(data.apagado); toast.success("Dados de teste apagados. Site pronto para começar!");
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(false); }
  };

  return (
    <>
      <button onClick={show} data-testid="test-reset"
        className="px-4 py-2 rounded-full text-xs inline-flex items-center gap-2 border border-red-500/40 text-red-300 hover:bg-red-500/10">
        <Eraser size={14} /> Zerar dados de teste
      </button>
      {open && (
        <div className="fixed inset-0 z-[80] bg-black/75 flex items-start justify-center p-4 overflow-y-auto" onClick={() => setOpen(false)}>
          <div onClick={e => e.stopPropagation()} className="w-full max-w-lg border border-white/10 bg-[#141518] p-6 space-y-4 my-10">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2 text-red-300"><Eraser size={18} /><span className="font-display text-2xl text-white">Zerar dados de teste</span></div>
              <button onClick={() => setOpen(false)} className="text-neutral-400 hover:text-white"><X /></button>
            </div>
            {!info && <div className="text-sm text-brand animate-pulse">Contando…</div>}
            {info && !done && (
              <>
                {info.ultima_limpeza && <div className="text-xs text-amber-300">Já foi feita uma limpeza em {new Date(info.ultima_limpeza).toLocaleString("pt-BR")}.</div>}
                <div className="text-xs text-neutral-400">Será apagado</div>
                <ul className="text-sm space-y-1">
                  {Object.entries(info.apagar).map(([k, v]) => <li key={k} className="flex justify-between"><span>{k}</span><span className="text-red-300">{v}</span></li>)}
                  <li className="flex justify-between"><span>numeração das comandas</span><span className="text-red-300">volta para #1</span></li>
                </ul>
                <div className="text-xs text-neutral-400 pt-2 flex items-center gap-1"><ShieldCheck size={13} className="text-emerald-400" /> Não é tocado</div>
                <ul className="text-sm space-y-1 text-emerald-300/90">
                  {Object.entries(info.manter).map(([k, v]) => <li key={k} className="flex justify-between"><span>{k}</span><span>{v}</span></li>)}
                  <li>planos, vencimentos e forma de cobrança</li>
                </ul>
                <label className="flex items-start gap-2 text-sm text-neutral-300 pt-2">
                  <input type="checkbox" checked={zeroStock} onChange={e => setZeroStock(e.target.checked)} className="mt-1" />
                  <span>Zerar também as quantidades do estoque (deixe desmarcado para manter a entrada de 10 unidades por barbearia).</span>
                </label>
                <div className="border border-amber-500/40 bg-amber-500/5 p-3 text-xs text-amber-200 flex gap-2">
                  <AlertTriangle size={16} className="shrink-0" />
                  <div>Não dá para desfazer. Baixe o <button onClick={onBackup} className="underline">backup completo</button> antes. Faça isso no site publicado (a prévia tem outro banco).</div>
                </div>
                <input value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="Digite ZERAR para confirmar"
                  data-testid="test-reset-confirm" className="input-dark w-full px-3 py-2.5 rounded" />
                <button disabled={busy || confirm.trim().toUpperCase() !== "ZERAR"} onClick={run} data-testid="test-reset-run"
                  className="w-full py-3 rounded-full text-xs bg-red-600 hover:bg-red-500 text-white disabled:opacity-40">
                  {busy ? "Apagando…" : "Apagar dados de teste"}
                </button>
              </>
            )}
            {done && (
              <div className="space-y-2">
                <div className="text-emerald-400 font-medium">Pronto! Dados de teste apagados.</div>
                <ul className="text-sm space-y-1">
                  {Object.entries(done).map(([k, v]) => <li key={k} className="flex justify-between"><span>{k}</span><span>{v}</span></li>)}
                </ul>
                <button onClick={() => setOpen(false)} className="btn-gold w-full py-2.5 rounded-full text-sm">Fechar</button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
