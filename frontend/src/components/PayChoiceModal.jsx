import React, { useState } from "react";
import { X } from "lucide-react";
import { BRL } from "./PixBox";

// Encerramento presencial: só maquininha ou dinheiro (sem QR/código PIX na tela)
const METHODS = [
  ["pix", "Pix maquininha"],
  ["credito", "Crédito maquininha"],
  ["debito", "Débito maquininha"],
  ["dinheiro", "Dinheiro"],
];

/**
 * Escolha de pagamento ao encerrar um atendimento (fila ou agenda) ou ao receber uma pendência.
 * allowLater: mostra "Cliente paga depois" (desligado por padrão).
 */
export default function PayChoiceModal({ title, subtitle, amount, included, allowLater = false, onClose, onConfirm }) {
  const free = Number(amount) <= 0;
  const [method, setMethod] = useState(free ? "later" : "pix");
  const [busy, setBusy] = useState(false);
  const label = METHODS.find(m => m[0] === method)?.[1];

  const submit = async () => {
    setBusy(true);
    try { await onConfirm(free ? "later" : method); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/70 flex items-start justify-center p-4 overflow-y-auto" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} data-testid="pay-choice"
        className="w-full max-w-md border border-white/10 bg-[#141518] p-6 space-y-5 my-10">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="font-display text-2xl">{title}</div>
            {subtitle && <div className="text-sm text-neutral-400 mt-1">{subtitle}</div>}
          </div>
          <button onClick={onClose} className="text-neutral-400 hover:text-white"><X /></button>
        </div>

        <div className="flex items-baseline justify-between border-y border-white/5 py-3">
          <span className="text-sm text-neutral-400">Valor</span>
          <span className="font-display text-3xl text-brand">{free ? (included ? "Sem custo (plano)" : BRL(0)) : BRL(amount)}</span>
        </div>

        {!free && (
          <div className="space-y-2">
            <div className="text-sm">Como o cliente pagou?</div>
            <div className="grid grid-cols-2 gap-2">
              {METHODS.map(([v, l]) => (
                <button key={v} type="button" onClick={() => setMethod(v)} data-testid={`pay-${v}`}
                  className={`py-3 rounded text-xs border ${method === v ? "border-brand text-brand bg-brand/10" : "border-white/10 text-neutral-300"}`}>
                  {l}
                </button>
              ))}
            </div>
            {allowLater && (
              <button type="button" onClick={() => setMethod("later")} data-testid="pay-later"
                className={`w-full py-2 rounded text-xs border ${method === "later" ? "border-amber-400 text-amber-300 bg-amber-500/10" : "border-white/10 text-neutral-300"}`}>
                Cliente paga depois
              </button>
            )}
            <div className="text-xs text-neutral-500 pt-1">
              {method === "dinheiro" ? `Receba ${BRL(amount)} em dinheiro e confira o troco.`
                : method === "later" ? "O valor fica como pendência no cadastro do cliente."
                : `Cobre ${BRL(amount)} na maquininha (${label}). Com o pagamento aprovado, confirme.`}
            </div>
          </div>
        )}

        <button onClick={submit} disabled={busy} data-testid="pay-confirm"
          className="btn-gold w-full py-3 rounded-full text-sm disabled:opacity-50">
          {busy ? "Salvando…" : free ? "Concluir" : method === "later" ? "Concluir e deixar pendente" : "Confirmar recebimento"}
        </button>
      </div>
    </div>
  );
}
