import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";

export function PaymentSuccess() {
  const [sp] = useSearchParams();
  const sessionId = sp.get("session_id");
  const [status, setStatus] = useState("checking");
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!sessionId) { setStatus("fail"); return; }
    let tries = 0;
    const poll = async () => {
      tries++;
      try {
        const { data } = await api.get(`/payments/status/${sessionId}`);
        setData(data);
        if (data.payment_status === "paid") { setStatus("ok"); return; }
        if (data.payment_status === "expired" || data.status === "failed") { setStatus("fail"); return; }
      } catch { if (tries > 20) { setStatus("fail"); return; } }
      if (tries < 20) setTimeout(poll, 2000);
      else setStatus("timeout");
    };
    poll();
  }, [sessionId]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-6" data-testid="payment-success">
      <div className="w-full max-w-md border border-white/5 bg-[#1D1F23] p-10 text-center">
        {status === "checking" && (<>
          <Loader2 className="text-brand mx-auto animate-spin" size={48}/>
          <h1 className="font-display text-2xl mt-6">Confirmando pagamento...</h1>
          <p className="text-neutral-400 mt-2 text-sm">Aguarde alguns segundos.</p>
        </>)}
        {status === "ok" && (<>
          <CheckCircle2 className="text-emerald-400 mx-auto" size={48}/>
          <h1 className="font-display text-3xl mt-6">Pagamento confirmado</h1>
          <p className="text-neutral-400 mt-2 text-sm">
            Obrigado! {data?.mode === "subscription" ? "Sua assinatura está ativa." : "Seu pagamento foi registrado."}
          </p>
          <div className="mt-8 flex justify-center gap-3">
            <Link to="/meus-agendamentos" className="btn-gold px-6 py-3 rounded-full text-sm">Meus horários</Link>
            <Link to="/" className="btn-ghost-gold px-6 py-3 rounded-full text-sm">Início</Link>
          </div>
        </>)}
        {(status === "fail" || status === "timeout") && (<>
          <XCircle className="text-red-400 mx-auto" size={48}/>
          <h1 className="font-display text-2xl mt-6">Não foi possível confirmar</h1>
          <p className="text-neutral-400 mt-2 text-sm">Tente novamente ou volte mais tarde.</p>
          <Link to="/planos" className="inline-block mt-6 btn-ghost-gold px-6 py-3 rounded-full text-sm">Voltar</Link>
        </>)}
      </div>
    </div>
  );
}

export function PaymentCancel() {
  return (
    <div className="min-h-[70vh] flex items-center justify-center px-6" data-testid="payment-cancel">
      <div className="w-full max-w-md border border-white/5 bg-[#1D1F23] p-10 text-center">
        <XCircle className="text-neutral-500 mx-auto" size={48}/>
        <h1 className="font-display text-2xl mt-6">Pagamento cancelado</h1>
        <p className="text-neutral-400 mt-2 text-sm">Nenhum valor foi cobrado.</p>
        <Link to="/planos" className="inline-block mt-6 btn-ghost-gold px-6 py-3 rounded-full text-sm">Voltar aos planos</Link>
      </div>
    </div>
  );
}
