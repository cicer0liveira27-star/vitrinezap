import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock } from "lucide-react";
import { api } from "../lib/api";

// Volta da página da InfinitePay: confere o pagamento e mostra o resultado.
export default function PaymentReturn() {
  const [sp] = useSearchParams();
  const [state, setState] = useState({ loading: true });

  useEffect(() => {
    const order_nsu = sp.get("order_nsu");
    if (!order_nsu) { setState({ loading: false, paid: false }); return; }
    let tries = 0;
    const check = async () => {
      try {
        const { data } = await api.get("/infinitepay/return", { params: {
          order_nsu, transaction_nsu: sp.get("transaction_nsu") || undefined, slug: sp.get("slug") || undefined } });
        if (data.paid || tries >= 4) { setState({ loading: false, ...data }); return; }
      } catch { if (tries >= 4) { setState({ loading: false, paid: false }); return; } }
      tries += 1; setTimeout(check, 2500);
    };
    check();
  }, [sp]);

  const receipt = sp.get("receipt_url");
  const back = state.kind === "subscription" ? "/planos" : "/meus-agendamentos";
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-6" data-testid="payment-return">
      <div className="border border-white/5 bg-[#1D1F23] p-10 max-w-md text-center">
        {state.loading ? <Clock className="mx-auto text-brand animate-pulse" /> :
          state.paid ? <CheckCircle2 className="mx-auto text-emerald-400" /> : <Clock className="mx-auto text-amber-300" />}
        <h1 className="font-display text-3xl mt-4">
          {state.loading ? "Confirmando pagamento…" : state.paid ? "Pagamento confirmado!" : "Pagamento em processamento"}
        </h1>
        {!state.loading && (
          <p className="text-sm text-neutral-400 mt-3">
            {state.paid ? (state.kind === "subscription" ? "Seu plano está em dia." : "Seu atendimento já consta como pago.")
              : "Assim que a InfinitePay confirmar, o pagamento aparece no site automaticamente. Não precisa pagar de novo."}
          </p>
        )}
        {receipt && <a href={receipt} target="_blank" rel="noopener noreferrer" className="block text-xs text-brand underline mt-4">Ver comprovante</a>}
        <Link to={back} className="btn-gold inline-block mt-8 px-6 py-3 rounded-full text-sm">Voltar</Link>
      </div>
    </div>
  );
}
