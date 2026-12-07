import { useEffect, useState } from "react";
import { api, formatApiError } from "./api";
import { toast } from "sonner";

// A página da InfinitePay não abre dentro de molduras (ex.: a prévia do Emergent).
// Dentro de moldura abre em nova aba; no site normal abre na própria página.
export function openPayment(url) {
  let framed = false;
  try { framed = window.self !== window.top; } catch { framed = true; }
  if (framed) {
    const w = window.open(url, "_blank");
    if (w) { try { w.opener = null; } catch {} }
    else {
      toast.message("Toque para abrir o pagamento", { action: { label: "Abrir", onClick: () => window.open(url, "_blank", "noopener") }, duration: 15000 });
    }
    return;
  }
  window.location.href = url;
}

// Pagamento online pela InfinitePay (PIX ou cartão). Leva o cliente para a página segura da InfinitePay.
export async function payOnline(kind, id) {
  try {
    const { data } = await api.post("/infinitepay/link", { kind, id, origin: window.location.origin });
    openPayment(data.url);
    return true;
  } catch (err) {
    toast.error(formatApiError(err.response?.data?.detail) || "Não foi possível abrir o pagamento");
    return false;
  }
}

export function useOnlinePay(user) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (!user) { setEnabled(false); return; }
    api.get("/infinitepay/config").then(r => setEnabled(!!r.data.enabled)).catch(() => setEnabled(false));
  }, [user]);
  return enabled;
}

// Gera o link de pagamento sem sair da tela (para a recepção abrir/mostrar ao cliente)
export async function createOnlineLink(kind, id) {
  const { data } = await api.post("/infinitepay/link", { kind, id, origin: window.location.origin });
  return data.url;
}
