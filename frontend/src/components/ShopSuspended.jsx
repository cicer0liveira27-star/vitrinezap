import React from "react";
import { Lock } from "lucide-react";

// Barbearia com mensalidade vencida ou suspensa pelo GestorBarber: ninguém usa até regularizar.
export default function ShopSuspended({ info }) {
  if (!info) return null;
  return (
    <div className="fixed inset-0 z-[80] bg-[#0d0e10] flex items-center justify-center p-6" role="alertdialog" aria-modal="true" aria-labelledby="shop-susp-title" data-testid="shop-suspended">
      <div className="w-full max-w-md text-center space-y-6">
        <div className="mx-auto h-16 w-16 rounded-full border border-white/20 flex items-center justify-center text-neutral-300"><Lock size={26} /></div>
        <div>
          <div className="label-eyebrow mb-2">GestorBarber</div>
          <h1 id="shop-susp-title" className="font-display text-3xl mb-3">Sistema temporariamente indisponível</h1>
          <p className="text-neutral-300 leading-relaxed">{info.mensagem}</p>
        </div>
        {info.motivo === "vencido" && info.pagar_em && (
          <a href={info.pagar_em} className="btn-gold w-full py-3.5 rounded-full text-sm inline-flex items-center justify-center">
            Sou o responsável: regularizar
          </a>
        )}
      </div>
    </div>
  );
}
