import React, { useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { FileUp, X, Download, CheckCircle2, AlertTriangle } from "lucide-react";

import { tenantNow } from "../contexts/TenantContext";

// Modelo com uma coluna de quantidade por unidade da barbearia
const modelo = () => {
  const us = (tenantNow().units || []).map(u => u.name);
  const cols = us.length ? us : ["Quantidade"], q = n => cols.map(() => n).join(";");
  return `Nome;Categoria;Descrição;Preço de venda;Custo;Comissão %;Estoque mínimo;${cols.join(";")}\n` +
    `Pomada Exemplo;Venda;Pomada modeladora efeito seco;45,00;22,00;20;3;${q(10)}\n` +
    `Toalha;Uso;Toalha de rosto (pacote);;60,00;;2;${q(5)}\n`;
};

/**
 * Importar produtos de uma planilha (.xlsx ou .csv). Primeiro mostra a prévia, depois grava.
 * Mesmo nome = atualiza o produto; nome novo = cadastra. Quantidades entram como entrada de estoque.
 */
export default function ImportProducts({ unit, unitName, isMaster, onDone }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [prev, setPrev] = useState(null);
  const [busy, setBusy] = useState(false);

  const send = async (simular) => {
    setBusy(true);
    try {
      const buf = await file.arrayBuffer();
      const { data } = await api.post("/inventory/import", buf, {
        params: { filename: file.name, simular, ...(isMaster && unit ? { unit_id: unit } : {}) },
        headers: { "Content-Type": "application/octet-stream" },
      });
      if (simular) setPrev(data);
      else { toast.success(`Importado: ${data.novos} novo(s), ${data.atualizados} atualizado(s)`); setOpen(false); onDone && onDone(); }
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail) || "Erro ao importar"); }
    finally { setBusy(false); }
  };

  const baixarModelo = () => {
    const blob = new Blob(["﻿" + modelo()], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "modelo-produtos.csv"; a.click();
  };

  return (
    <>
      <button onClick={() => { setOpen(true); setFile(null); setPrev(null); }} data-testid="inv-import"
        className="btn-ghost-gold px-5 py-2 rounded-full text-sm inline-flex items-center gap-2">
        <FileUp size={14} /> Importar produtos
      </button>
      {open && (
        <div className="fixed inset-0 z-[80] bg-black/75 flex items-start justify-center p-4 overflow-y-auto" onClick={() => !busy && setOpen(false)}>
          <div onClick={e => e.stopPropagation()} className="w-full max-w-2xl border border-white/10 bg-[#141518] p-6 space-y-4 my-10">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2 text-brand"><FileUp size={18} /><span className="font-display text-2xl text-white">Importar produtos</span></div>
              <button onClick={() => setOpen(false)} className="text-neutral-400 hover:text-white"><X /></button>
            </div>
            <div className="text-sm text-neutral-400 space-y-1">
              <p>Planilha <strong>.xlsx</strong> ou <strong>.csv</strong> com a coluna <strong>Nome</strong> e, se quiser: Categoria (Venda ou Uso), Descrição, Preço de venda, Custo, Comissão %, Estoque mínimo.</p>
              <p>Quantidades: uma coluna por unidade (com o nome da unidade) ou uma coluna <strong>Quantidade</strong>, que entra em <strong>{unitName || "na unidade selecionada"}</strong>.</p>
              <p className="text-xs text-neutral-500">Produto com o mesmo nome é atualizado (e a quantidade é somada ao estoque). Nome novo é cadastrado.</p>
            </div>
            <button onClick={baixarModelo} className="text-xs text-brand underline inline-flex items-center gap-1"><Download size={12} /> Baixar planilha modelo</button>
            <input type="file" accept=".xlsx,.csv,text/csv" onChange={e => { setFile(e.target.files?.[0] || null); setPrev(null); }} data-testid="inv-import-file"
              className="block w-full text-sm text-neutral-300 file:mr-3 file:px-4 file:py-2 file:rounded-full file:border-0 file:bg-brand file:text-black" />
            {!prev && (
              <button disabled={!file || busy} onClick={() => send(true)} className="btn-gold w-full py-3 rounded-full text-sm disabled:opacity-40">
                {busy ? "Lendo…" : "Ver prévia"}
              </button>
            )}
            {prev && (
              <>
                <div className="flex gap-4 text-sm">
                  <span className="text-emerald-400">{prev.novos} novo(s)</span>
                  <span className="text-sky-300">{prev.atualizados} atualizado(s)</span>
                  {prev.erros > 0 && <span className="text-red-400">{prev.erros} com erro</span>}
                </div>
                <div className="max-h-72 overflow-y-auto border border-white/5 divide-y divide-white/5 text-xs">
                  {prev.linhas.map(l => (
                    <div key={l.linha} className="flex items-center gap-2 px-3 py-2">
                      {l.resultado === "erro" ? <AlertTriangle size={13} className="text-red-400" /> : <CheckCircle2 size={13} className={l.resultado === "novo" ? "text-emerald-400" : "text-sky-300"} />}
                      <span className="text-neutral-500 w-10">L{l.linha}</span>
                      <span className="flex-1 text-white">{l.produto || "—"} <span className="text-neutral-500">· {l.resultado === "erro" ? l.motivo : `${l.resultado} · ${l.categoria === "uso" ? "Uso" : "Venda"}${l.preco ? ` · R$ ${Number(l.preco).toFixed(2).replace(".", ",")}` : ""}`}</span></span>
                      <span className="text-neutral-400">{Object.entries(l.entrada || {}).map(([u, q]) => `+${q} ${u}`).join(" · ")}</span>
                    </div>
                  ))}
                </div>
                <div className="flex gap-3">
                  <button onClick={() => setPrev(null)} className="btn-ghost-gold px-5 py-3 rounded-full text-sm">Voltar</button>
                  <button disabled={busy || !(prev.novos + prev.atualizados)} onClick={() => send(false)} data-testid="inv-import-run"
                    className="btn-gold flex-1 py-3 rounded-full text-sm disabled:opacity-40">{busy ? "Importando…" : "Confirmar importação"}</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
