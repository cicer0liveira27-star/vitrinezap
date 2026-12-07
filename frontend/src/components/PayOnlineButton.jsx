import React, { useState } from "react";
import { CreditCard } from "lucide-react";
import { payOnline } from "../lib/infinitepay";

export default function PayOnlineButton({ kind, id, label = "Pagar online (PIX ou cartão)", className = "" }) {
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" data-testid={`pay-online-${kind}-${id || "plano"}`} disabled={busy}
      onClick={async () => { setBusy(true); if (!(await payOnline(kind, id))) setBusy(false); }}
      className={`btn-gold px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5 disabled:opacity-50 ${className}`}>
      <CreditCard size={13} /> {busy ? "Abrindo pagamento…" : label}
    </button>
  );
}
