// Link wa.me com a mensagem de cobrança já escrita.
import { tenantNow } from "../contexts/TenantContext";
import { termos } from "./termos";

export function firstName(name) {
  const n = (name || "").trim().split(" ")[0] || "";
  return n ? n[0].toUpperCase() + n.slice(1).toLowerCase() : "";
}

export function waNumber(phone) {
  let d = (phone || "").replace(/\D/g, "");
  if (d.startsWith("55") && d.length >= 12) d = d.slice(2);
  if (d.length === 10 && /[6-9]/.test(d[2])) d = d.slice(0, 2) + "9" + d.slice(2); // celular sem o 9
  return d.length >= 10 ? "55" + d : "";
}

export function chargeMessage(name) {
  return termos(`Fala, ${firstName(name) || "tudo certo"}! Tudo bem?\n` +
    `Notamos que a sua assinatura do plano da ${tenantNow().name} está pendente.\n` +
    "Não fique sem o seu visual em dia! Regularize o seu plano agora mesmo e volte a curtir todos os seus " +
    "benefícios exclusivos (cortes ilimitados, descontos em serviços de barba e química, além de atendimento prioritário).");
}

export function waChargeLink(phone, name) {
  const n = waNumber(phone);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(chargeMessage(name))}` : "";
}
