import React, { useState } from "react";
import { Lock, CreditCard, MessageCircle, Hourglass, LogOut } from "lucide-react";
import { waLink } from "../contexts/TenantContext";
import { CheckoutModal } from "./TrialBar";

// Acesso barrado: teste encerrado, mensalidade não reconhecida ou conta suspensa.
// Não deixa seguir; só pagar (Mercado Pago), falar no WhatsApp ou sair.
export default function BlockScreen({ block, onExit, exitLabel = "Sair" }) {
  const [pay, setPay] = useState(false);
  if (!block) return null;
  const Icon = block.pendente ? Hourglass : Lock;
  const wa = waLink(block.suporte_whatsapp, `Olá! Sou ${block.nome || ""}${block.shop_name ? ` da ${block.shop_name}` : ""} e preciso liberar meu acesso ao GestorBarber.`);
  return (
    <div className="fixed inset-0 z-[70] bg-[#0d0e10] flex items-center justify-center p-6 overflow-y-auto" data-testid="gb-block-screen" role="alertdialog" aria-modal="true" aria-labelledby="gb-block-title">
      <div className="w-full max-w-md text-center space-y-6">
        <div className="mx-auto h-16 w-16 rounded-full border border-brand/50 flex items-center justify-center text-brand"><Icon size={26} /></div>
        <div>
          <div className="label-eyebrow mb-2">GestorBarber</div>
          <h1 id="gb-block-title" className="font-display text-3xl mb-3">{block.pendente ? "Pagamento em análise" : "Acesso bloqueado"}</h1>
          <p className="text-neutral-300 leading-relaxed">{block.mensagem}</p>
        </div>
        <div className="flex flex-col gap-3">
          {block.pode_pagar && (
            <button onClick={() => setPay(true)} className="btn-gold w-full py-3.5 rounded-full text-sm flex items-center justify-center gap-2" data-testid="gb-block-pay">
              <CreditCard size={14} /> Pagar agora
            </button>
          )}
          {wa && (
            <a href={wa} target="_blank" rel="noreferrer" className="btn-ghost-gold w-full py-3.5 rounded-full text-sm flex items-center justify-center gap-2">
              <MessageCircle size={14} /> Falar com o suporte
            </a>
          )}
          <button onClick={onExit} className="text-xs text-neutral-500 hover:text-neutral-300 flex items-center justify-center gap-1.5 py-2">
            <LogOut size={12} /> {exitLabel}
          </button>
        </div>
      </div>
      {pay && <CheckoutModal trial={{ plan: block.plan }} payToken={block.pay_token} email={block.email || ""} onClose={() => setPay(false)} />}
    </div>
  );
}
